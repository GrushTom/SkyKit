import * as THREE from "three";

import {
  SKY_BACKGROUND_MODES,
  SKY_FACE_BASIS,
  SKY_FACE_LABELS,
  SKY_FACE_ORDER,
  SKY_PREVIEW_DEFAULT_OPTIONS,
  type SkyBackground,
  type SkyCubemapUrls,
  type SkyDebugSample,
  type SkyFaceBasis,
  type SkyFaceName,
  type SkyPreviewCallbacks,
  type SkyPreviewOptions,
  type SkyPreviewState,
} from "./sky-preview-meta";

export {
  SKY_BACKGROUND_MODES,
  SKY_FACE_BASIS,
  SKY_FACE_LABELS,
  SKY_FACE_ORDER,
  SKY_PREVIEW_DEFAULT_OPTIONS,
};
export type {
  SkyBackground,
  SkyCubemapUrls,
  SkyDebugSample,
  SkyFaceBasis,
  SkyFaceName,
  SkyPreviewCallbacks,
  SkyPreviewOptions,
  SkyPreviewState,
};

const DEG = Math.PI / 180;
const PLACEHOLDER_COLOR = 0x2b3440;
/** 标签到原点的距离（立方体边长 2，面在距离 1 处，标签必须在其内部）。 */
const LABEL_RADIUS = 0.86;
const MAX_DEVICE_PIXEL_RATIO = 2;

/** 四边形的四个角：P00(-1,-1) UV(0,0)、P10(+1,-1) UV(1,0)、P11(+1,+1) UV(1,1)、P01(-1,+1) UV(0,1)。 */
const CORNERS: ReadonlyArray<{ sr: number; sd: number; u: number; v: number }> = [
  { sr: -1, sd: -1, u: 0, v: 0 },
  { sr: 1, sd: -1, u: 1, v: 0 },
  { sr: 1, sd: 1, u: 1, v: 1 },
  { sr: -1, sd: 1, u: 0, v: 1 },
];

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function num(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** 收敛浮点误差，避免 debugSample 返回 0.49999999999999994 这类数值。 */
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** 归一化到 (-180, 180]。 */
function normDeg(deg: number): number {
  let d = (((deg + 180) % 360) + 360) % 360 - 180;
  if (d === -180) {
    d = 180;
  }
  return d;
}

/** 由 yaw/pitch（度）算视线方向：yaw=0 朝北(-Z)，yaw=90 朝东(+X)，pitch 正向上。 */
function forwardVector(yawDeg: number, pitchDeg: number): THREE.Vector3 {
  const yaw = yawDeg * DEG;
  const pitch = pitchDeg * DEG;
  const cp = Math.cos(pitch);
  return new THREE.Vector3(Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

function urlOf(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * SkyPreviewRenderer —— 拥有 WebGL 资源的命令式渲染器。
 *
 * 由 React 组件在 mount 时创建、unmount 时 dispose；组件之间不共享实例。
 */
export class SkyPreviewRenderer {
  private readonly container: HTMLElement;
  private readonly callbacks: SkyPreviewCallbacks;
  private readonly canvas: HTMLCanvasElement | null = null;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private timer: THREE.Timer | null = null;
  private skyGroup: THREE.Group | null = null;
  private facesGroup: THREE.Group | null = null;
  private seamsGroup: THREE.Group | null = null;
  private labelsGroup: THREE.Group | null = null;
  private zAxis: THREE.Vector3 | null = null;

  private readonly faceMeshes: THREE.Mesh[] = [];
  private options: SkyPreviewOptions = { ...SKY_PREVIEW_DEFAULT_OPTIONS };
  private state: SkyPreviewState = {
    ready: false,
    cubemapReady: false,
    faceCount: 0,
    webglOk: false,
  };

  private yaw = 0;
  private pitch = 0;
  private loadToken = 0;
  private rafId = 0;
  private disposed = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private readonly cleanup: Array<() => void> = [];

  constructor(container: HTMLElement, options?: Partial<SkyPreviewOptions>, callbacks: SkyPreviewCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.options = { ...SKY_PREVIEW_DEFAULT_OPTIONS, ...options };

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        premultipliedAlpha: false,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO));
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;

      const canvas = this.renderer.domElement;
      canvas.className = "sky-preview-canvas";
      this.container.appendChild(canvas);
      this.canvas = canvas;
      this.state.webglOk = true;
    } catch (error) {
      this.renderer = null;
      this.canvas = null;
      this.state.webglOk = false;
      const detail = error instanceof Error ? error.message : String(error);
      this.callbacks.onError?.(
        `无法创建 WebGL 渲染上下文，3D 预览不可用。\n请更新显卡驱动，或改用支持 WebGL 的设备/软件渲染模式。\n（${detail}）`,
      );
    }

    if (this.renderer) {
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(this.options.fov, 1, 0.01, 100);
      this.camera.position.set(0, 0, 0);

      this.skyGroup = new THREE.Group();
      this.skyGroup.name = "sky";
      this.scene.add(this.skyGroup);

      this.facesGroup = new THREE.Group();
      this.facesGroup.name = "faces";
      this.skyGroup.add(this.facesGroup);

      this.seamsGroup = new THREE.Group();
      this.seamsGroup.name = "seams";
      this.skyGroup.add(this.seamsGroup);

      this.labelsGroup = new THREE.Group();
      this.labelsGroup.name = "labels";
      this.skyGroup.add(this.labelsGroup);

      this.timer = new THREE.Timer();
      this.wireInput();
      this.resize();
      this.applyOptions();
      this.updateCamera();

      const onWindowResize = (): void => {
        this.resize();
      };
      window.addEventListener("resize", onWindowResize);
      this.cleanup.push(() => {
        window.removeEventListener("resize", onWindowResize);
      });

      if (typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(() => {
          this.resize();
        });
        observer.observe(this.container);
        this.cleanup.push(() => {
          observer.disconnect();
        });
      }

      this.applyBackground(this.options.background);
      this.rafId = window.requestAnimationFrame(this.tick);
    }

    this.state.ready = true;
    this.emitState();
  }

  get canvasElement(): HTMLCanvasElement | null {
    return this.canvas;
  }

  getState(): SkyPreviewState {
    return { ...this.state };
  }

  setOptions(patch: Partial<SkyPreviewOptions>): void {
    const next = { ...this.options };
    if (patch.brightness !== undefined) {
      next.brightness = clamp(num(patch.brightness, next.brightness), 0.2, 3);
    }
    if (patch.background !== undefined) {
      if (SKY_BACKGROUND_MODES.includes(patch.background)) {
        next.background = patch.background;
      }
    }
    if (patch.showSeams !== undefined) {
      next.showSeams = patch.showSeams;
    }
    if (patch.showLabels !== undefined) {
      next.showLabels = patch.showLabels;
    }
    if (patch.autoRotate !== undefined) {
      next.autoRotate = patch.autoRotate;
    }
    if (patch.autoRotateSpeed !== undefined) {
      next.autoRotateSpeed = clamp(num(patch.autoRotateSpeed, next.autoRotateSpeed), -360, 360);
    }
    if (patch.fov !== undefined) {
      next.fov = clamp(num(patch.fov, next.fov), 30, 100);
    }
    if (patch.skyRotation !== undefined) {
      next.skyRotation = normDeg(num(patch.skyRotation, next.skyRotation));
    }
    this.options = next;
    this.applyOptions();
  }

  setView(yawDeg: number, pitchDeg: number): void {
    this.yaw = normDeg(num(yawDeg, this.yaw));
    this.pitch = clamp(num(pitchDeg, this.pitch), -89, 89);
    this.updateCamera();
  }

  resetView(): void {
    this.yaw = 0;
    this.pitch = 0;
    this.options = { ...this.options, fov: 80 };
    this.applyOptions();
    this.updateCamera();
  }

  setSkyRotation(deg: number): void {
    this.setOptions({ skyRotation: deg });
  }

  setCubemap(urls: SkyCubemapUrls | null): void {
    if (!this.renderer || !this.facesGroup) {
      this.state.cubemapReady = false;
      this.state.faceCount = 0;
      this.emitState();
      return;
    }

    const gen = ++this.loadToken;
    this.disposeFaces();
    this.state.cubemapReady = false;

    let pending = SKY_FACE_ORDER.length;
    const mark = (): void => {
      if (gen !== this.loadToken) {
        return;
      }
      pending -= 1;
      if (pending <= 0) {
        this.state.cubemapReady = true;
        this.emitState();
      }
    };

    for (const name of SKY_FACE_ORDER) {
      const base = SKY_FACE_BASIS[name];
      const geometry = this.buildFaceGeometry(base);
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        depthWrite: false,
        transparent: false,
        toneMapped: false,
      });
      material.color.setScalar(this.options.brightness);

      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `sky-${name}`;
      mesh.userData.face = name;
      mesh.userData.placeholder = false;
      mesh.renderOrder = 1;
      this.facesGroup.add(mesh);
      this.faceMeshes.push(mesh);

      const url = urlOf(urls?.[name]);
      if (!url) {
        mesh.userData.placeholder = true;
        material.color.setHex(PLACEHOLDER_COLOR);
        mark();
        continue;
      }

      new THREE.TextureLoader().load(
        url,
        (texture: THREE.Texture) => {
          if (gen !== this.loadToken) {
            texture.dispose();
            return;
          }
          this.prepareTexture(texture);
          material.map = texture;
          material.color.setScalar(this.options.brightness);
          material.needsUpdate = true;
          mesh.userData.placeholder = false;
          mark();
        },
        undefined,
        () => {
          if (gen !== this.loadToken) {
            return;
          }
          mark();
        },
      );
    }

    this.state.faceCount = this.faceMeshes.length;
    this.buildSeams();
    this.buildLabels();
    this.applyOptions();
    this.updateCamera();
    this.emitState();
  }

  /** 纯 CPU 采样：给定视角（度）返回视线落在哪个面及其面内 uv，用于自动化验证。 */
  debugSample(yawDeg: number, pitchDeg: number): SkyDebugSample {
    const direction = forwardVector(num(yawDeg, 0), num(pitchDeg, 0));
    let faceName: SkyFaceName = "north";
    let bestDot = Number.NEGATIVE_INFINITY;
    for (const name of SKY_FACE_ORDER) {
      const out = SKY_FACE_BASIS[name].out;
      const dot = direction.x * out[0] + direction.y * out[1] + direction.z * out[2];
      if (dot > bestDot) {
        bestDot = dot;
        faceName = name;
      }
    }

    const scale = bestDot === 0 ? 1e-9 : bestDot;
    const px = direction.x / scale;
    const py = direction.y / scale;
    const pz = direction.z / scale;
    const { right, down } = SKY_FACE_BASIS[faceName];
    const u = (px * right[0] + py * right[1] + pz * right[2] + 1) / 2;
    const v = (px * down[0] + py * down[1] + pz * down[2] + 1) / 2;
    return {
      face: faceName,
      u: round6(clamp(u, 0, 1)),
      v: round6(clamp(v, 0, 1)),
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.loadToken += 1;
    window.cancelAnimationFrame(this.rafId);
    for (const fn of this.cleanup) {
      fn();
    }
    this.cleanup.length = 0;
    this.disposeFaces();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.timer = null;
    this.skyGroup = null;
    this.facesGroup = null;
    this.seamsGroup = null;
    this.labelsGroup = null;
    this.state = { ready: false, cubemapReady: false, faceCount: 0, webglOk: false };
  }

  private emitState(): void {
    this.callbacks.onStateChange?.({ ...this.state });
  }

  private tick = (): void => {
    if (!this.renderer || !this.state.webglOk) {
      return;
    }
    this.rafId = window.requestAnimationFrame(this.tick);
    this.timer?.update();
    const dt = Math.min(this.timer?.getDelta() ?? 0, 0.1);
    if (this.options.autoRotate) {
      this.options.skyRotation = normDeg(this.options.skyRotation + this.options.autoRotateSpeed * dt);
      this.updateSkyRotation();
    }
    this.updateCamera();
    this.renderer.render(this.scene as THREE.Scene, this.camera as THREE.PerspectiveCamera);
  };

  private resize(): void {
    if (!this.renderer || !this.camera) {
      return;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO));
    const width = Math.max(1, Math.round(this.container.clientWidth || 1));
    const height = Math.max(1, Math.round(this.container.clientHeight || 1));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private updateCamera(): void {
    if (!this.camera) {
      return;
    }
    const forward = forwardVector(this.yaw, this.pitch);
    this.camera.lookAt(forward);
    if (this.camera.fov !== this.options.fov) {
      this.camera.fov = this.options.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateSkyRotation(): void {
    if (!this.skyGroup) {
      return;
    }
    if (!this.zAxis) {
      this.zAxis = new THREE.Vector3(0, 0, 1);
    }
    this.skyGroup.quaternion.setFromAxisAngle(this.zAxis, this.options.skyRotation * DEG);
  }

  private applyBackground(mode: SkyBackground): void {
    const target = SKY_BACKGROUND_MODES.includes(mode) ? mode : "checker";
    for (const candidate of SKY_BACKGROUND_MODES) {
      this.container.classList.toggle(`sky-bg-${candidate}`, candidate === target);
    }
  }

  private applyOptions(): void {
    const options = this.options;
    if (this.camera && this.camera.fov !== options.fov) {
      this.camera.fov = options.fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.labelsGroup) {
      this.labelsGroup.visible = options.showLabels;
    }
    if (this.seamsGroup) {
      this.seamsGroup.visible = options.showSeams;
    }
    this.applyBackground(options.background);
    this.applyBrightness();
    this.updateSkyRotation();
  }

  private applyBrightness(): void {
    for (const mesh of this.faceMeshes) {
      if (mesh.userData.placeholder === true) {
        continue;
      }
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.color.setScalar(this.options.brightness);
    }
  }

  private buildFaceGeometry(base: SkyFaceBasis): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(12);
    const uvs = new Float32Array(8);
    CORNERS.forEach((corner, index) => {
      const offset = index * 3;
      positions[offset] = base.out[0] + corner.sr * base.right[0] + corner.sd * base.down[0];
      positions[offset + 1] = base.out[1] + corner.sr * base.right[1] + corner.sd * base.down[1];
      positions[offset + 2] = base.out[2] + corner.sr * base.right[2] + corner.sd * base.down[2];
      uvs[index * 2] = corner.u;
      uvs[index * 2 + 1] = corner.v;
    });
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return geometry;
  }

  private prepareTexture(texture: THREE.Texture): void {
    texture.flipY = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }

  private clearGroup(group: THREE.Group | null): void {
    if (!group) {
      return;
    }
    const children = [...group.children];
    for (const child of children) {
      group.remove(child);
      // Sprite 的 geometry 由 three.js 内部共享，只能释放材质与贴图。
      if (child instanceof THREE.Sprite) {
        const map = child.material.map;
        map?.dispose();
        child.material.dispose();
        continue;
      }
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        const geometry = (child as THREE.Mesh).geometry;
        geometry.dispose();
        const material = (child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material;
        const map = (material as THREE.Material & { map?: THREE.Texture | null }).map;
        map?.dispose();
        material.dispose();
      }
    }
  }

  private disposeFaces(): void {
    this.clearGroup(this.facesGroup);
    this.clearGroup(this.seamsGroup);
    this.clearGroup(this.labelsGroup);
    this.faceMeshes.length = 0;
  }

  private buildSeams(): void {
    if (!this.seamsGroup) {
      return;
    }
    const vertices: number[] = [];
    const inset = 0.994;
    for (const name of SKY_FACE_ORDER) {
      const basis = SKY_FACE_BASIS[name];
      const points: Array<[number, number, number]> = CORNERS.map((corner) => {
        const x = basis.out[0] + corner.sr * basis.right[0] + corner.sd * basis.down[0];
        const y = basis.out[1] + corner.sr * basis.right[1] + corner.sd * basis.down[1];
        const z = basis.out[2] + corner.sr * basis.right[2] + corner.sd * basis.down[2];
        return [x * inset, y * inset, z * inset];
      });
      for (let index = 0; index < points.length; index += 1) {
        const current = points[index];
        const next = points[(index + 1) % points.length];
        if (!current || !next) {
          continue;
        }
        vertices.push(current[0], current[1], current[2], next[0], next[1], next[2]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertices), 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      depthTest: true,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.name = "seams";
    lines.renderOrder = 2;
    this.seamsGroup.add(lines);
  }

  private buildLabels(): void {
    if (!this.labelsGroup) {
      return;
    }
    for (const name of SKY_FACE_ORDER) {
      const basis = SKY_FACE_BASIS[name];
      const texture = this.makeLabelTexture(SKY_FACE_LABELS[name]);
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: true,
      });
      const sprite = new THREE.Sprite(material);
      sprite.name = `label-${name}`;
      sprite.position.set(
        basis.out[0] * LABEL_RADIUS,
        basis.out[1] * LABEL_RADIUS,
        basis.out[2] * LABEL_RADIUS,
      );
      sprite.scale.set(0.42, 0.21, 1);
      sprite.renderOrder = 10;
      this.labelsGroup.add(sprite);
    }
  }

  private makeLabelTexture(text: string): THREE.CanvasTexture {
    const width = 256;
    const height = 128;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context) {
      const radius = Math.min(22, (width - 16) / 2, (height - 40) / 2);
      const x = 8;
      const y = 20;
      const w = width - 16;
      const h = height - 40;
      context.beginPath();
      context.moveTo(x + radius, y);
      context.lineTo(x + w - radius, y);
      context.arcTo(x + w, y, x + w, y + radius, radius);
      context.lineTo(x + w, y + h - radius);
      context.arcTo(x + w, y + h, x + w - radius, y + h, radius);
      context.lineTo(x + radius, y + h);
      context.arcTo(x, y + h, x, y + h - radius, radius);
      context.lineTo(x, y + radius);
      context.arcTo(x, y, x + radius, y, radius);
      context.closePath();
      context.fillStyle = "rgba(10, 14, 20, 0.62)";
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = "rgba(235, 244, 255, 0.45)";
      context.stroke();

      context.font = 'bold 50px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
      context.fillStyle = "#f3f8ff";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, width / 2, height / 2 + 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  private wireInput(): void {
    const canvas = this.canvas;
    if (!canvas) {
      return;
    }

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) {
        return;
      }
      this.dragging = true;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* 忽略不支持 pointer capture 的环境 */
      }
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (!this.dragging) {
        return;
      }
      const dx = event.clientX - this.lastX;
      const dy = event.clientY - this.lastY;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      // “抓住天空拖动”的手感：向右拖 = 视角左转，向下拖 = 视角上抬。
      this.setView(this.yaw - dx * 0.25, this.pitch + dy * 0.25);
    };

    const endDrag = (): void => {
      this.dragging = false;
    };

    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
      this.setOptions({ fov: this.options.fov + event.deltaY * unit * 0.05 });
    };

    const onDoubleClick = (event: MouseEvent): void => {
      event.preventDefault();
      this.resetView();
    };

    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault();
    };

    const onContextLost = (event: Event): void => {
      event.preventDefault();
      this.state.webglOk = false;
      this.emitState();
      this.callbacks.onError?.("WebGL 上下文丢失，3D 预览已停止。请重新打开预览或更新显卡驱动。");
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("pointerleave", endDrag);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDoubleClick);
    canvas.addEventListener("contextmenu", onContextMenu);
    canvas.addEventListener("webglcontextlost", onContextLost);

    this.cleanup.push(() => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endDrag);
      canvas.removeEventListener("pointercancel", endDrag);
      canvas.removeEventListener("pointerleave", endDrag);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDoubleClick);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("webglcontextlost", onContextLost);
    });
  }
}
