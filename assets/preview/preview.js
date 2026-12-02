/*!
 * MC 天空 3D 预览 —— 运行时逻辑（OptiFine Custom Sky）
 *
 * 世界坐标：+X = 东，+Y = 上，+Z = 南（与 Minecraft 一致）。
 * 相机固定在原点，初始朝 -Z（北）看；六个面组成一个从内部观看的天空立方体（边长 2）。
 *
 * 对外接口（window.SkyPreview）：
 *   init()                       初始化（幂等），就绪后 ready = true
 *   setCubemap(obj)              设置六面贴图 URL，加载完成后 cubemapReady = true
 *   setOptions(obj)              修改显示选项（缺省键保持不变）
 *   setView(yaw, pitch)          设置视角（度）
 *   resetView()                  复位视角（yaw=0、pitch=0、fov=80）
 *   setSkyRotation(deg)          设置天空整组绕 (0,0,1) 的旋转角
 *   debugSample(yaw, pitch)      纯 CPU 计算该视线落在哪个面及其面内 uv
 *   getState()                   {ready, cubemapReady, faceCount, webglOk}
 *
 * 本文件不使用 ES Module，便于通过 file:// 直接加载（无 CORS 限制）。
 */
(function () {
  'use strict';

  const VERSION = '1.0.0';
  const DEG = Math.PI / 180;

  /* 面顺序：与 Python 端 faces 字典的键一致 */
  const FACE_ORDER = ['bottom', 'top', 'east', 'south', 'west', 'north'];

  /* 六个面的正交基（来自 OptiFine 源码推导）：
   *   out   = 该面朝向（面中心方向）
   *   right = 面图向右对应的世界方向
   *   down  = 面图向下对应的世界方向
   */
  const FACES = {
    bottom: { out: [0, -1, 0], right: [0, 0, -1], down: [1, 0, 0] },
    top:    { out: [0, 1, 0],  right: [0, 0, -1], down: [-1, 0, 0] },
    east:   { out: [1, 0, 0],  right: [0, 0, 1],  down: [0, -1, 0] },
    south:  { out: [0, 0, 1],  right: [-1, 0, 0], down: [0, -1, 0] },
    west:   { out: [-1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
    north:  { out: [0, 0, -1], right: [1, 0, 0],  down: [0, -1, 0] }
  };

  /* 四边形的四个角：P00(-1,-1) UV(0,0)、P10(+1,-1) UV(1,0)、P11(+1,+1) UV(1,1)、P01(-1,+1) UV(0,1) */
  const CORNERS = [
    { sr: -1, sd: -1, u: 0, v: 0 },
    { sr: 1,  sd: -1, u: 1, v: 0 },
    { sr: 1,  sd: 1,  u: 1, v: 1 },
    { sr: -1, sd: 1,  u: 0, v: 1 }
  ];

  /* 方向标签文字（中文 + 字母，保证清晰可读） */
  const FACE_LABELS = {
    bottom: '下 DOWN',
    top: '上 UP',
    east: '东 E',
    south: '南 S',
    west: '西 W',
    north: '北 N'
  };

  const BG_MODES = ['checker', 'black', 'gradient'];

  const DEFAULTS = {
    brightness: 1,
    background: 'checker',
    showSeams: false,
    showLabels: true,
    autoRotate: false,
    autoRotateSpeed: 2,
    fov: 80,
    skyRotation: 0
  };

  /* 占位色：某个面缺失或加载失败时使用 */
  const PLACEHOLDER_COLOR = 0x2b3440;

  /* 标签到原点的距离（立方体边长 2，面在距离 1 处，标签必须在其内部） */
  const LABEL_RADIUS = 0.86;

  const state = {
    ready: false,
    cubemapReady: false,
    faceCount: 0,
    webglOk: false,
    initialized: false,
    yaw: 0,
    pitch: 0,
    loadToken: 0,
    options: Object.assign({}, DEFAULTS)
  };

  let stage = null;
  let errorEl = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let clock = null;
  let skyGroup = null;
  let facesGroup = null;
  let seamsGroup = null;
  let labelsGroup = null;
  let zAxis = null;

  const faceMeshes = [];

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let rafId = 0;

  /* ------------------------------------------------------------ 工具函数 */

  function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
  }

  function num(value, fallback) {
    const n = typeof value === 'number' ? value : parseFloat(value);
    return isFinite(n) ? n : fallback;
  }

  /* 收敛浮点误差，避免 debugSample 返回 0.49999999999999994 这类数值 */
  function round6(value) {
    return Math.round(value * 1e6) / 1e6;
  }

  /* 归一化到 (-180, 180] */
  function normDeg(deg) {
    let d = ((deg + 180) % 360 + 360) % 360 - 180;
    if (d === -180) {
      d = 180;
    }
    return d;
  }

  /* 由 yaw/pitch（度）算视线方向：yaw=0 朝北(-Z)，yaw=90 朝东(+X)，pitch 正向上 */
  function forwardVector(yawDeg, pitchDeg) {
    const yaw = yawDeg * DEG;
    const pitch = pitchDeg * DEG;
    const cp = Math.cos(pitch);
    return {
      x: Math.sin(yaw) * cp,
      y: Math.sin(pitch),
      z: -Math.cos(yaw) * cp
    };
  }

  function urlOf(value) {
    if (typeof value === 'string') {
      const s = value.trim();
      return s ? s : null;
    }
    return null;
  }

  /* ------------------------------------------------------------ 初始化 */

  function init() {
    if (state.initialized) {
      state.ready = true;
      return true;
    }
    state.initialized = true;

    stage = document.getElementById('stage') || document.body;
    errorEl = document.getElementById('error');

    if (!window.THREE) {
      state.webglOk = false;
      console.error('three.js 未能加载：找不到全局 THREE（assets/preview/three.min.js 缺失？）');
      showError('3D 预览初始化失败：three.js 未能加载，请检查 assets/preview/three.min.js 是否存在。');
      state.ready = true;
      return 'no-three';
    }

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        premultipliedAlpha: false,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.id = 'sky-canvas';
      stage.appendChild(renderer.domElement);

      /* r150 使用 outputEncoding，r152+ 使用 outputColorSpace */
      if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
      } else if ('outputEncoding' in renderer && THREE.sRGBEncoding !== undefined) {
        renderer.outputEncoding = THREE.sRGBEncoding;
      }
      state.webglOk = true;
    } catch (err) {
      renderer = null;
      state.webglOk = false;
      const detail = err && err.message ? err.message : String(err);
      console.error('WebGL 初始化失败：' + detail);
      showError('无法创建 WebGL 渲染上下文，3D 预览不可用。\n请更新显卡驱动，或改用支持 WebGL 的设备/软件渲染模式。');
      document.documentElement.setAttribute('data-webgl', 'fail');
      state.ready = true;
      return 'no-webgl';
    }

    document.documentElement.setAttribute('data-webgl', 'ok');

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(state.options.fov, 1, 0.01, 100);
    camera.position.set(0, 0, 0);

    skyGroup = new THREE.Group();
    skyGroup.name = 'sky';
    scene.add(skyGroup);

    facesGroup = new THREE.Group();
    facesGroup.name = 'faces';
    skyGroup.add(facesGroup);

    seamsGroup = new THREE.Group();
    seamsGroup.name = 'seams';
    skyGroup.add(seamsGroup);

    labelsGroup = new THREE.Group();
    labelsGroup.name = 'labels';
    skyGroup.add(labelsGroup);

    clock = new THREE.Clock();

    wireInput();
    resize();
    applyOptions();
    updateCamera();

    window.addEventListener('resize', resize);
    if (window.ResizeObserver) {
      try {
        new ResizeObserver(resize).observe(stage);
      } catch (e) {
        /* 忽略：window.resize 已覆盖 */
      }
    }

    state.ready = true;
    rafId = requestAnimationFrame(tick);
    return true;
  }

  /* ------------------------------------------------------------ 渲染循环与尺寸 */

  function resize() {
    if (!renderer || !camera) {
      return;
    }
    const w = Math.max(1, stage.clientWidth || window.innerWidth || 1);
    const h = Math.max(1, stage.clientHeight || window.innerHeight || 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function updateCamera() {
    if (!camera) {
      return;
    }
    const f = forwardVector(state.yaw, state.pitch);
    camera.lookAt(f.x, f.y, f.z);
    if (camera.fov !== state.options.fov) {
      camera.fov = state.options.fov;
      camera.updateProjectionMatrix();
    }
  }

  function updateSkyRotation() {
    if (!skyGroup) {
      return;
    }
    if (!zAxis) {
      zAxis = new THREE.Vector3(0, 0, 1);
    }
    /* 天空整组绕世界 +Z（南）轴旋转 */
    skyGroup.quaternion.setFromAxisAngle(zAxis, state.options.skyRotation * DEG);
  }

  function tick() {
    if (!renderer || !state.webglOk) {
      return;
    }
    rafId = requestAnimationFrame(tick);

    const dt = Math.min(clock.getDelta(), 0.1);
    if (state.options.autoRotate) {
      state.options.skyRotation = normDeg(
        state.options.skyRotation + state.options.autoRotateSpeed * dt
      );
      updateSkyRotation();
    }
    updateCamera();
    renderer.render(scene, camera);
  }

  /* ------------------------------------------------------------ 选项应用 */

  function applyBackground(mode) {
    const body = document.body;
    const target = BG_MODES.indexOf(mode) >= 0 ? mode : 'checker';
    BG_MODES.forEach(function (m) {
      body.classList.remove('bg-' + m);
    });
    body.classList.add('bg-' + target);
  }

  function applyBrightness() {
    const b = state.options.brightness;
    faceMeshes.forEach(function (mesh) {
      if (!mesh || !mesh.material) {
        return;
      }
      if (mesh.userData.placeholder) {
        /* 占位面固定颜色，不受亮度影响 */
        return;
      }
      if (mesh.material.color) {
        mesh.material.color.setScalar(b);
      }
    });
  }

  function applyOptions() {
    const o = state.options;

    if (camera && camera.fov !== o.fov) {
      camera.fov = o.fov;
      camera.updateProjectionMatrix();
    }
    if (labelsGroup) {
      labelsGroup.visible = !!o.showLabels;
    }
    if (seamsGroup) {
      seamsGroup.visible = !!o.showSeams;
    }
    applyBackground(o.background);
    applyBrightness();
    updateSkyRotation();
  }

  function setOptions(opts) {
    if (!opts || typeof opts !== 'object') {
      return;
    }
    const o = state.options;

    if (Object.prototype.hasOwnProperty.call(opts, 'brightness')) {
      o.brightness = clamp(num(opts.brightness, o.brightness), 0.2, 3);
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'background')) {
      if (typeof opts.background === 'string' && BG_MODES.indexOf(opts.background) >= 0) {
        o.background = opts.background;
      } else if (opts.background !== undefined && opts.background !== null) {
        console.warn('忽略未知的预览背景：' + String(opts.background));
      }
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'showSeams')) {
      o.showSeams = !!opts.showSeams;
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'showLabels')) {
      o.showLabels = !!opts.showLabels;
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'autoRotate')) {
      o.autoRotate = !!opts.autoRotate;
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'autoRotateSpeed')) {
      o.autoRotateSpeed = clamp(num(opts.autoRotateSpeed, o.autoRotateSpeed), -360, 360);
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'fov')) {
      o.fov = clamp(num(opts.fov, o.fov), 30, 100);
    }
    if (Object.prototype.hasOwnProperty.call(opts, 'skyRotation')) {
      o.skyRotation = normDeg(num(opts.skyRotation, o.skyRotation));
    }

    applyOptions();
  }

  /* ------------------------------------------------------------ 视角 */

  function setView(yawDeg, pitchDeg) {
    state.yaw = normDeg(num(yawDeg, state.yaw));
    state.pitch = clamp(num(pitchDeg, state.pitch), -89, 89);
    updateCamera();
  }

  function resetView() {
    state.yaw = 0;
    state.pitch = 0;
    state.options.fov = 80;
    applyOptions();
    updateCamera();
  }

  function setSkyRotation(deg) {
    setOptions({ skyRotation: deg });
  }

  /* ------------------------------------------------------------ 六面贴图 */

  function buildFaceGeometry(base) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(12);
    const uv = new Float32Array(8);

    for (let i = 0; i < 4; i++) {
      const c = CORNERS[i];
      pos[i * 3] = base.out[0] + c.sr * base.right[0] + c.sd * base.down[0];
      pos[i * 3 + 1] = base.out[1] + c.sr * base.right[1] + c.sd * base.down[1];
      pos[i * 3 + 2] = base.out[2] + c.sr * base.right[2] + c.sd * base.down[2];
      uv[i * 2] = c.u;
      uv[i * 2 + 1] = c.v;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    return geo;
  }

  function prepareTexture(tex) {
    if (!tex) {
      return;
    }
    /* 与 PIL 图像方向一致：图片第 1 行对应 UV v = 0 */
    tex.flipY = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    if (THREE.SRGBColorSpace && 'colorSpace' in tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding !== undefined && 'encoding' in tex) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
  }

  function clearGroup(group) {
    if (!group) {
      return;
    }
    for (let i = group.children.length - 1; i >= 0; i--) {
      const obj = group.children[i];
      group.remove(obj);
      /* 注意：Sprite 的 geometry 是 three.js 内部共享的，不能 dispose */
      if (obj.isMesh && obj.geometry) {
        obj.geometry.dispose();
      }
      if (obj.isLineSegments && obj.geometry) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        if (obj.material.map && obj.material.map.dispose) {
          obj.material.map.dispose();
        }
        obj.material.dispose();
      }
    }
  }

  function disposeFaces() {
    clearGroup(facesGroup);
    clearGroup(seamsGroup);
    clearGroup(labelsGroup);
    faceMeshes.length = 0;
  }

  /* 接缝线：6 个四边形的白色半透明边框，向相机方向收 0.6% 避免与面片共面产生 z-fighting */
  function buildSeams() {
    if (!seamsGroup) {
      return;
    }
    const verts = [];
    const inset = 0.994;

    FACE_ORDER.forEach(function (name) {
      const b = FACES[name];
      const pts = CORNERS.map(function (c) {
        const p = [
          b.out[0] + c.sr * b.right[0] + c.sd * b.down[0],
          b.out[1] + c.sr * b.right[1] + c.sd * b.down[1],
          b.out[2] + c.sr * b.right[2] + c.sd * b.down[2]
        ];
        return [p[0] * inset, p[1] * inset, p[2] * inset];
      });
      for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const n = pts[(i + 1) % 4];
        verts.push(a[0], a[1], a[2], n[0], n[1], n[2]);
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      depthTest: true
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.name = 'seams';
    lines.renderOrder = 2;
    seamsGroup.add(lines);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }

  function makeLabelTexture(text) {
    const W = 256;
    const H = 128;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');

    roundRect(ctx, 8, 20, W - 16, H - 40, 22);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.62)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(235, 244, 255, 0.45)';
    ctx.stroke();

    ctx.font = 'bold 50px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillStyle = '#f3f8ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2 + 2);

    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    if (THREE.SRGBColorSpace && 'colorSpace' in tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding !== undefined && 'encoding' in tex) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /* 方向标签：放在各面中心内侧（半径 0.86，位于立方体内部），始终面向相机 */
  function buildLabels() {
    if (!labelsGroup) {
      return;
    }
    FACE_ORDER.forEach(function (name) {
      const b = FACES[name];
      const tex = makeLabelTexture(FACE_LABELS[name]);
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: true
      });
      const sprite = new THREE.Sprite(mat);
      sprite.name = 'label-' + name;
      sprite.position.set(
        b.out[0] * LABEL_RADIUS,
        b.out[1] * LABEL_RADIUS,
        b.out[2] * LABEL_RADIUS
      );
      sprite.scale.set(0.42, 0.21, 1);
      sprite.renderOrder = 10;
      labelsGroup.add(sprite);
    });
  }

  function setCubemap(obj) {
    if (!state.initialized) {
      init();
    }
    if (!renderer) {
      state.cubemapReady = false;
      state.faceCount = 0;
      return;
    }

    const urls = (obj && typeof obj === 'object') ? obj : {};
    const gen = ++state.loadToken;

    disposeFaces();
    state.cubemapReady = false;

    let pending = FACE_ORDER.length;
    const mark = function () {
      if (gen !== state.loadToken) {
        return;
      }
      pending -= 1;
      if (pending <= 0) {
        state.cubemapReady = true;
      }
    };

    FACE_ORDER.forEach(function (name) {
      const base = FACES[name];
      const geo = buildFaceGeometry(base);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        depthWrite: false,
        transparent: false,
        toneMapped: false
      });
      mat.color.setScalar(state.options.brightness);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'sky-' + name;
      mesh.userData.face = name;
      mesh.userData.placeholder = false;
      mesh.renderOrder = 1;
      facesGroup.add(mesh);
      faceMeshes.push(mesh);

      const url = urlOf(urls[name]);
      if (!url) {
        /* 该面缺失：用纯色占位，保证立方体结构完整 */
        mesh.userData.placeholder = true;
        mat.color.setHex(PLACEHOLDER_COLOR);
        console.warn('天空面「' + name + '」缺少贴图，使用占位色。');
        mark();
        return;
      }

      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        function (tex) {
          if (gen !== state.loadToken) {
            /* 已被更新的一次 setCubemap 取代 */
            if (tex && tex.dispose) {
              tex.dispose();
            }
            return;
          }
          prepareTexture(tex);
          mat.map = tex;
          mat.color.setScalar(state.options.brightness);
          mat.needsUpdate = true;
          mesh.userData.placeholder = false;
          mark();
        },
        undefined,
        function () {
          if (gen !== state.loadToken) {
            return;
          }
          console.warn('天空面「' + name + '」贴图加载失败，使用占位色。');
          mark();
        }
      );
    });

    state.faceCount = faceMeshes.length;

    buildSeams();
    buildLabels();
    applyOptions();
    updateCamera();
  }

  /* ------------------------------------------------------------ 纯 CPU 采样（自动化测试用） */

  function debugSample(yawDeg, pitchDeg) {
    const d = forwardVector(num(yawDeg, 0), num(pitchDeg, 0));

    let faceName = null;
    let bestDot = -Infinity;
    let bestOut = null;

    for (let i = 0; i < FACE_ORDER.length; i++) {
      const name = FACE_ORDER[i];
      const o = FACES[name].out;
      const dot = d.x * o[0] + d.y * o[1] + d.z * o[2];
      if (dot > bestDot) {
        bestDot = dot;
        faceName = name;
        bestOut = o;
      }
    }

    if (!faceName) {
      return { face: 'north', u: 0.5, v: 0.5 };
    }

    /* 视线与平面 dot(p, out) = 1 的交点 */
    const s = bestDot === 0 ? 1e-9 : bestDot;
    const px = d.x / s;
    const py = d.y / s;
    const pz = d.z / s;

    const right = FACES[faceName].right;
    const down = FACES[faceName].down;

    const u = (px * right[0] + py * right[1] + pz * right[2] + 1) / 2;
    const v = (px * down[0] + py * down[1] + pz * down[2] + 1) / 2;

    return {
      face: faceName,
      u: round6(clamp(u, 0, 1)),
      v: round6(clamp(v, 0, 1))
    };
  }

  /* ------------------------------------------------------------ 状态 */

  function getState() {
    return {
      ready: state.ready,
      cubemapReady: state.cubemapReady,
      faceCount: state.faceCount,
      webglOk: state.webglOk
    };
  }

  /* ------------------------------------------------------------ 输入事件 */

  function wireInput() {
    const el = renderer.domElement;

    el.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) {
        return;
      }
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (el.setPointerCapture && e.pointerId !== undefined) {
        try {
          el.setPointerCapture(e.pointerId);
        } catch (err) {
          /* 忽略 */
        }
      }
      document.body.classList.add('dragging');
    });

    el.addEventListener('pointermove', function (e) {
      if (!dragging) {
        return;
      }
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      /* “抓住天空拖动”的手感：向右拖 = 视角左转，向下拖 = 视角上抬 */
      setView(state.yaw - dx * 0.25, state.pitch + dy * 0.25);
    });

    function endDrag() {
      if (!dragging) {
        return;
      }
      dragging = false;
      document.body.classList.remove('dragging');
    }

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('pointerleave', endDrag);

    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 100 : 1);
      setOptions({ fov: state.options.fov + e.deltaY * unit * 0.05 });
    }, { passive: false });

    el.addEventListener('dblclick', function (e) {
      e.preventDefault();
      resetView();
    });

    el.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });

    el.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      state.webglOk = false;
      console.error('WebGL 上下文丢失，3D 预览已停止。');
      showError('WebGL 上下文丢失，3D 预览已停止。请尝试重新打开预览或更新显卡驱动。');
    });
  }

  /* ------------------------------------------------------------ 错误提示 */

  function showError(message) {
    if (!errorEl) {
      errorEl = document.getElementById('error');
    }
    if (!errorEl) {
      return;
    }
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  /* ------------------------------------------------------------ 对外 API */

  const SkyPreview = {
    version: VERSION,
    init: init,
    setCubemap: setCubemap,
    setOptions: setOptions,
    setView: setView,
    resetView: resetView,
    setSkyRotation: setSkyRotation,
    debugSample: debugSample,
    getState: getState
  };

  ['ready', 'cubemapReady', 'faceCount', 'webglOk'].forEach(function (key) {
    Object.defineProperty(SkyPreview, key, {
      enumerable: true,
      get: function () {
        return state[key];
      }
    });
  });

  window.SkyPreview = SkyPreview;

  /* 未捕获的脚本错误也显示在左下角，便于定位 */
  window.addEventListener('error', function (ev) {
    if (ev && ev.message) {
      showError('预览脚本运行出错：' + ev.message);
    }
  });

  /* 直接在浏览器中打开本页面时自动初始化；Python 端随后调用 init() 是幂等的 */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      init();
    });
  } else {
    init();
  }
})();
