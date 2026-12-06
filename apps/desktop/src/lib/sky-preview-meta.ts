/**
 * 3D 预览的轻量元数据（不依赖 three.js）。
 *
 * 抽出来的原因：React 页面只读默认值/枚举，不应把 three.js 拖进首屏 bundle；
 * 渲染器模块 `sky-preview.ts` 再从这里导入同一份定义，保证运行时只有一个真源。
 */

export const SKY_FACE_ORDER = ["bottom", "top", "east", "south", "west", "north"] as const;

export type SkyFaceName = (typeof SKY_FACE_ORDER)[number];

export type SkyBackground = "checker" | "black" | "gradient";

export const SKY_BACKGROUND_MODES: readonly SkyBackground[] = ["checker", "black", "gradient"];

export interface SkyPreviewOptions {
  brightness: number;
  background: SkyBackground;
  showSeams: boolean;
  showLabels: boolean;
  autoRotate: boolean;
  autoRotateSpeed: number;
  fov: number;
  skyRotation: number;
}

export type SkyCubemapUrls = Partial<Record<SkyFaceName, string | null | undefined>>;

export interface SkyPreviewState {
  ready: boolean;
  cubemapReady: boolean;
  faceCount: number;
  webglOk: boolean;
}

export interface SkyPreviewCallbacks {
  /** 渲染器不可用、上下文丢失或纹理加载警告时调用。 */
  onError?: (message: string) => void;
  onStateChange?: (state: SkyPreviewState) => void;
}

export const SKY_PREVIEW_DEFAULT_OPTIONS: SkyPreviewOptions = {
  brightness: 1,
  background: "checker",
  showSeams: false,
  showLabels: true,
  autoRotate: false,
  autoRotateSpeed: 2,
  fov: 80,
  skyRotation: 0,
};

export interface SkyDebugSample {
  face: SkyFaceName;
  u: number;
  v: number;
}

export interface SkyFaceBasis {
  out: readonly [number, number, number];
  right: readonly [number, number, number];
  down: readonly [number, number, number];
}

/** 六个面的正交基（来自 OptiFine 源码推导：out = 面中心方向，right/down = 面图方向）。 */
export const SKY_FACE_BASIS: Record<SkyFaceName, SkyFaceBasis> = {
  bottom: { out: [0, -1, 0], right: [0, 0, -1], down: [1, 0, 0] },
  top: { out: [0, 1, 0], right: [0, 0, -1], down: [-1, 0, 0] },
  east: { out: [1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  south: { out: [0, 0, 1], right: [-1, 0, 0], down: [0, -1, 0] },
  west: { out: [-1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  north: { out: [0, 0, -1], right: [1, 0, 0], down: [0, -1, 0] },
};

export const SKY_FACE_LABELS: Record<SkyFaceName, string> = {
  bottom: "下 DOWN",
  top: "上 UP",
  east: "东 E",
  south: "南 S",
  west: "西 W",
  north: "北 N",
};
