/**
 * 工作台领域类型与常量。
 *
 * 这些数值与 Python Core 的契约一一对应，是 UI 侧的镜像（不是第二份业务逻辑）：
 * - 图片类型 / 单面分辨率 / MC 版本 / 混合模式 均来自 `python-backend/src/sky_backend/models/settings.py`。
 * - 结果结构对应 `python-backend/src/sky_backend/services/results.py`。
 * 改动任一侧时必须同步另一侧（协议契约由 Task 03 的 `backend_request` 承载）。
 */

export type ImageKindValue = "auto" | "equirectangular" | "cubemap" | "plain";

export interface KindOption {
  value: ImageKindValue;
  label: string;
}

export const IMAGE_KINDS: readonly KindOption[] = [
  { value: "auto", label: "自动检测" },
  { value: "equirectangular", label: "360° 全景图 (2:1)" },
  { value: "cubemap", label: "立方体贴图 (3:2)" },
  { value: "plain", label: "普通图片 (3×2 六等分)" },
];

export const FACE_SIZES = [256, 512, 1024, 2048] as const;
export type FaceSize = (typeof FACE_SIZES)[number];

export interface McVersionOption {
  version: string;
  packFormat: number;
  /** 资源包格式次版本（Minecraft 1.21.9+ 起才有，例如 26.3 = 97.1） */
  packFormatMinor?: number;
}

/** 镜像 Python `MC_VERSIONS`（1.8.9 使用 mcpatcher 旧布局，pack_format=1）。 */
export const MC_VERSIONS: readonly McVersionOption[] = [
  { version: "26.3", packFormat: 97, packFormatMinor: 1 },
  { version: "26.2", packFormat: 88 },
  { version: "26.1.2", packFormat: 84 },
  { version: "26.1.1", packFormat: 84 },
  { version: "26.1", packFormat: 84 },
  { version: "1.21.11", packFormat: 75 },
  { version: "1.21.10", packFormat: 69 },
  { version: "1.21.9", packFormat: 69 },
  { version: "1.21.8", packFormat: 64 },
  { version: "1.21.7", packFormat: 64 },
  { version: "1.21.6", packFormat: 63 },
  { version: "1.21.5", packFormat: 55 },
  { version: "1.21.4", packFormat: 46 },
  { version: "1.21.3", packFormat: 42 },
  { version: "1.21.1", packFormat: 34 },
  { version: "1.20.6", packFormat: 32 },
  { version: "1.20.4", packFormat: 22 },
  { version: "1.20.2", packFormat: 18 },
  { version: "1.20.1", packFormat: 15 },
  { version: "1.19.4", packFormat: 13 },
  { version: "1.19.2", packFormat: 9 },
  { version: "1.18.2", packFormat: 8 },
  { version: "1.17.1", packFormat: 7 },
  { version: "1.16.5", packFormat: 6 },
  { version: "1.15.2", packFormat: 5 },
  { version: "1.14.4", packFormat: 4 },
  { version: "1.8.9", packFormat: 1 },
];

export const BLEND_MODES: readonly { value: string; label: string }[] = [
  { value: "add", label: "add（叠加，推荐）" },
  { value: "subtract", label: "subtract（减淡）" },
  { value: "multiply", label: "multiply（正片叠底）" },
  { value: "dodge", label: "dodge（颜色减淡）" },
  { value: "burn", label: "burn（颜色加深）" },
  { value: "screen", label: "screen（滤色）" },
  { value: "replace", label: "replace（替换原版天空）" },
  { value: "overlay", label: "overlay（叠加）" },
  { value: "alpha", label: "alpha（透明混合）" },
];

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"] as const;

export interface InspectInfo {
  path: string;
  format: string;
  width: number;
  height: number;
  aspect_ratio: number;
  kind: string;
  kind_label: string;
  confidence: number;
  needs_user_choice: boolean;
  suggested_face_size: number;
  is_custom_sky: boolean;
  notes: string[];
  reasons: string[];
}

export interface SeamInfo {
  face_a: string;
  edge_a: string;
  face_b: string;
  edge_b: string;
  mean_diff: number;
  max_diff: number;
}

export interface ConvertInfo {
  source: string;
  output_dir: string;
  kind: string;
  kind_label: string;
  face_size: number;
  texture_width: number;
  texture_height: number;
  face_paths: Record<string, string>;
  sky_path: string | null;
  seam_score: number;
  seams: SeamInfo[];
  supersample: number;
  notes: string[];
}

export interface PackPlanInfo {
  pack_dir: string;
  zip_path: string;
  pack_format: number;
  /** 资源包格式次版本（1.21.9+ 才有） */
  pack_format_minor?: number;
  /** 后端给出的可读格式文本，例如 "15" 或 "97.1" */
  pack_format_text?: string;
  face_size: number;
  texture_width: number;
  texture_height: number;
  estimated_zip_size: number;
  layout: string;
  layout_label: string;
  zip_only: boolean;
  entries: string[];
}

export interface PackBuildInfo {
  pack_dir: string;
  zip_path: string;
  pack_format: number;
  /** 资源包格式次版本（1.21.9+ 才有） */
  pack_format_minor?: number;
  /** 后端给出的可读格式文本，例如 "15" 或 "97.1" */
  pack_format_text?: string;
  face_size: number;
  layout: string;
  layout_label: string;
  files: string[];
  zip_size: number;
  warnings: string[];
  zip_only: boolean;
}

export interface SkySettings {
  blend: string;
  rotate: boolean;
  speed: number;
  useFade: boolean;
  startFadeIn: string;
  endFadeIn: string;
  startFadeOut: string;
  endFadeOut: string;
}

export interface PackSettingsState {
  name: string;
  mcVersion: string;
  outputDir: string;
  zipOnly: boolean;
  exportFaces: boolean;
  exportSkyPng: boolean;
}

export const DEFAULT_SKY: SkySettings = {
  blend: "add",
  rotate: true,
  speed: 1,
  useFade: true,
  startFadeIn: "06:00",
  endFadeIn: "07:00",
  startFadeOut: "18:00",
  endFadeOut: "19:00",
};

export const DEFAULT_PACK: PackSettingsState = {
  name: "MySkyPack",
  mcVersion: "1.20.1",
  outputDir: "",
  zipOnly: true,
  exportFaces: true,
  exportSkyPng: true,
};

export type TaskKind = "convert" | "build" | "adjust" | "export" | "recolor" | "layers";
export type TaskStatus = "idle" | "running" | "success" | "error";

export interface TaskState {
  status: TaskStatus;
  kind: TaskKind | null;
  taskId: string | null;
  stage: string;
  progress: number;
  message: string;
  error: string | null;
}

export const IDLE_TASK: TaskState = {
  status: "idle",
  kind: null,
  taskId: null,
  stage: "",
  progress: 0,
  message: "",
  error: null,
};

export interface LayoutState {
  left: number;
  center: number;
  right: number;
}

export interface PanelVisibility {
  left: boolean;
  center: boolean;
  right: boolean;
}

export const DEFAULT_LAYOUT: LayoutState = { left: 24, center: 48, right: 28 };
export const DEFAULT_VISIBILITY: PanelVisibility = {
  left: true,
  center: true,
  right: true,
};

export function packFormatFor(version: string): number {
  return (
    MC_VERSIONS.find((item) => item.version === version)?.packFormat ?? 15
  );
}

/** 按版本取可读格式文本（``15`` / ``97.1``），镜像 Python `pack_format_label`。 */
export function packFormatLabelFor(version: string): string {
  const option = MC_VERSIONS.find((item) => item.version === version);
  if (!option) return "15";
  return option.packFormatMinor
    ? `${String(option.packFormat)}.${String(option.packFormatMinor)}`
    : String(option.packFormat);
}

export function isSupportedImagePath(path: string): boolean {
  const lower = path.toLowerCase();
  return IMAGE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  return `${(kib / 1024).toFixed(2)} MiB`;
}

export function formatPercent(value: number): string {
  return `${value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

export function faceLabel(face: string): string {
  const labels: Record<string, string> = {
    bottom: "底面",
    top: "顶面",
    east: "东面",
    south: "南面",
    west: "西面",
    north: "北面",
  };
  return labels[face] ?? face;
}

export const FACE_ORDER = [
  "bottom",
  "top",
  "east",
  "south",
  "west",
  "north",
] as const;

export function createTaskId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "发生未知错误";
}

export interface CtsFaceFile {
  name: string;
  path: string;
}

export interface CtsExportInfo {
  source: string;
  output_dir: string;
  source_stem: string;
  faces: CtsFaceFile[];
}

export interface AdjustInfo {
  source: string;
  output: string;
  width: number;
  height: number;
  mode: string;
}

/** 随机图源：镜像 Python `services/random_image.py` 的 `SOURCES`（两处必须一致）。 */
export interface RandomSourceOption {
  id: string;
  label: string;
  url: string;
}

/** 随机出图的图片类型：镜像 Python `random_image.CATEGORIES`。 */
export interface RandomCategoryOption {
  id: string;
  label: string;
  hint: string;
}

export const RANDOM_CATEGORIES: readonly RandomCategoryOption[] = [
  { id: "landscape", label: "风景", hint: "横向风景与自然照片，最适合做天空" },
  { id: "pc", label: "电脑横图", hint: "桌面横版壁纸" },
  { id: "anime", label: "动漫", hint: "二次元插画" },
  { id: "ai", label: "AI 绘画", hint: "AI 生成插画（仅 uapis 提供）" },
  { id: "mobile", label: "竖图", hint: "手机竖版，需要手动裁切" },
  { id: "white", label: "白底素材", hint: "白底插图（仅 t.alcy.cc 提供）" },
  { id: "random", label: "不限", hint: "各图源默认池混抽" },
];

/** 默认类型：做天空最常用的是风景图。 */
export const DEFAULT_RANDOM_CATEGORY = "landscape";

export const RANDOM_SOURCES: readonly RandomSourceOption[] = [
  { id: "alcy", label: "t.alcy.cc · 栗次元", url: "https://t.alcy.cc/pc" },
  {
    id: "uapis",
    label: "uapis.cn · 图库",
    url: "https://uapis.cn/api/v1/random/image?category=acg&type=pc",
  },
  {
    id: "zhuqiy",
    label: "rimg.zhuqiy.top · 壁纸",
    url: "https://rimg.zhuqiy.top/api/random",
  },
  {
    id: "paugram",
    label: "api.paugram.com · 动漫壁纸",
    url: "https://api.paugram.com/wallpaper/",
  },
];

/** 镜像 Python `RandomImageResult`。 */
export interface RandomImageInfo {
  path: string;
  source_id: string;
  source_label: string;
  source_url: string;
  category: string;
  category_label: string;
  format: string;
  original_format: string;
  width: number;
  height: number;
  bytes: number;
  content_type: string;
  converted: boolean;
}

/** 换色模式（与 Python `services.recolor.MODES` 对齐）。 */
export type RecolorModeValue = "auto" | "hue" | "mono" | "duo" | "tri";

/** 换色模式选项，顺序与后端一致。 */
export const RECOLOR_MODES: readonly { id: RecolorModeValue; label: string; hint: string }[] = [
  { id: "auto", label: "智能", hint: "按图片自身的色相分布自动选模式" },
  { id: "hue", label: "换色相", hint: "只换色相，云的明暗层次完全保留" },
  { id: "mono", label: "单色化", hint: "先单色化再上色，适合照片与多色素材" },
  { id: "duo", label: "双色渐变", hint: "暗部与亮部各一个色标，做黄昏感" },
  { id: "tri", label: "三色渐变", hint: "暗部 / 中间调 / 亮部三段，层次更丰富" },
];

export const DEFAULT_RECOLOR_MODE: RecolorModeValue = "auto";

/** 一键换色的预设（点一下即可看到效果）。 */
export const RECOLOR_PRESETS: readonly { id: string; label: string; color: string }[] = [
  { id: "dusk", label: "黄昏", color: "#FF8A3C" },
  { id: "dawn", label: "黎明", color: "#F4A9B8" },
  { id: "aurora", label: "极光", color: "#7BE0C0" },
  { id: "sakura", label: "樱花", color: "#F7B8CD" },
  { id: "night", label: "夜色", color: "#7488FF" },
  { id: "sand", label: "沙尘", color: "#D8B25A" },
  { id: "wine", label: "酒红", color: "#C2334C" },
  { id: "frost", label: "冰蓝", color: "#8FD3FF" },
];

/** 镜像 Python `RecolorResult`。 */
export interface RecolorInfo {
  path: string;
  source: string;
  color: string;
  mode: string;
  width: number;
  height: number;
  bytes: number;
  changed: boolean;
}

/* -------------------------------------------------------------------------- */
/* 图层（Layer）                                                               */
/* -------------------------------------------------------------------------- */

/** 图层编辑底图空间：2:1 等距柱状全景，或生成后的 3:2 六面图整图。 */
export type LayerSpaceValue = "panorama" | "sheet";

/** 图层混合模式：镜像 Python `core.layers.BLEND_MODES`。 */
export type LayerBlendValue = "normal" | "multiply" | "screen" | "overlay";

export const LAYER_BLEND_MODES: readonly { value: LayerBlendValue; label: string }[] = [
  { value: "normal", label: "正常" },
  { value: "multiply", label: "正片叠底" },
  { value: "screen", label: "滤色" },
  { value: "overlay", label: "叠加" },
];

/** 单个底图最多图层数：镜像 Python `core.layers.MAX_LAYERS`。 */
export const MAX_LAYERS = 12;

/** 图层边缘处理参数：镜像 Python `core.layers.LayerEdge`。 */
export interface LayerEdgeSettings {
  /** 内描边宽度（0–16 px）。 */
  strokePx: number;
  /** 内描边颜色（#RRGGBB）。 */
  strokeColor: string;
  /** 内缩（0–8 px）。 */
  erodePx: number;
  /** 高斯羽化半径（0–12 px）。 */
  blurPx: number;
  /** 去白边（半透明边缘颜色向内扩散）。 */
  decontaminate: boolean;
  /** 边缘加深强度（0–1）。 */
  darken: number;
}

export const DEFAULT_LAYER_EDGE: LayerEdgeSettings = {
  strokePx: 0,
  strokeColor: "#000000",
  erodePx: 0,
  blurPx: 0,
  decontaminate: true,
  darken: 0,
};

/** 图层类型：图片图层或纯文字图层。 */
export type LayerKind = "image" | "text";

/** 文字图层描边特效。 */
export interface TextStrokeSettings {
  enabled: boolean;
  color: string;
  width: number;
  opacity: number;
}

/** 文字图层投影特效。 */
export interface TextShadowSettings {
  enabled: boolean;
  color: string;
  opacity: number;
  angle: number;
  distance: number;
  size: number;
  spread: number;
}

/** 文字图层外发光特效。 */
export interface TextGlowSettings {
  enabled: boolean;
  color: string;
  opacity: number;
  size: number;
  spread: number;
}

/** 文字图层内阴影特效。 */
export interface TextInnerShadowSettings {
  enabled: boolean;
  color: string;
  opacity: number;
  angle: number;
  distance: number;
  size: number;
}

/** 文字图层内发光特效。 */
export interface TextInnerGlowSettings {
  enabled: boolean;
  color: string;
  opacity: number;
  size: number;
}

/** 文字图层斜面和浮雕特效。 */
export interface TextBevelSettings {
  enabled: boolean;
  depth: number;
  size: number;
  angle: number;
  highlightColor: string;
  shadowColor: string;
  opacity: number;
}

/** 文字图层渐变叠加特效。 */
export interface TextGradientSettings {
  enabled: boolean;
  color1: string;
  color2: string;
  angle: number;
  opacity: number;
}

/** 文字图层完整参数：字体、排版与 PS 风格文字特效（镜像 Python `core.text_layers.LayerText`）。 */
export interface LayerTextSettings {
  content: string;
  fontPath: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  letterSpacing: number;
  lineHeight: number;
  align: "left" | "center" | "right";
  stroke: TextStrokeSettings;
  shadow: TextShadowSettings;
  outerGlow: TextGlowSettings;
  innerShadow: TextInnerShadowSettings;
  innerGlow: TextInnerGlowSettings;
  bevel: TextBevelSettings;
  gradient: TextGradientSettings;
}

export const DEFAULT_LAYER_TEXT: LayerTextSettings = {
  content: "SkyKit",
  fontPath: "",
  fontFamily: "",
  fontSize: 72,
  color: "#FFFFFF",
  bold: false,
  italic: false,
  letterSpacing: 0,
  lineHeight: 1.2,
  align: "center",
  stroke: { enabled: false, color: "#000000", width: 4, opacity: 1 },
  shadow: { enabled: false, color: "#000000", opacity: 0.75, angle: 120, distance: 8, size: 8, spread: 0 },
  outerGlow: { enabled: false, color: "#FFFFFF", opacity: 0.75, size: 10, spread: 0 },
  innerShadow: { enabled: false, color: "#000000", opacity: 0.6, angle: 120, distance: 4, size: 4 },
  innerGlow: { enabled: false, color: "#FFFFFF", opacity: 0.6, size: 6 },
  bevel: { enabled: false, depth: 50, size: 4, angle: 120, highlightColor: "#FFFFFF", shadowColor: "#000000", opacity: 0.65 },
  gradient: { enabled: false, color1: "#FFFFFF", color2: "#3B82F6", angle: 90, opacity: 1 },
};

/** 深拷贝文字图层参数（含全部嵌套特效对象）。 */
export function cloneLayerText(text: LayerTextSettings | undefined): LayerTextSettings {
  const source = text ?? DEFAULT_LAYER_TEXT;
  return {
    ...source,
    stroke: { ...source.stroke },
    shadow: { ...source.shadow },
    outerGlow: { ...source.outerGlow },
    innerShadow: { ...source.innerShadow },
    innerGlow: { ...source.innerGlow },
    bevel: { ...source.bevel },
    gradient: { ...source.gradient },
  };
}

/** 前端图层草稿（含仅用于画布渲染的字段，发送后端前会剥离）。 */
export interface LayerSpec {
  id: string;
  name: string;
  kind: LayerKind;
  /** 文字图层参数；图片图层为 undefined。 */
  text?: LayerTextSettings;
  path: string;
  /** Tauri asset URL，用于画布 DOM 叠层显示。 */
  imageUrl: string;
  /** 原图宽高比（宽 / 高）。 */
  aspect: number;
  visible: boolean;
  /** 0–1。 */
  opacity: number;
  blend: LayerBlendValue;
  /** 经度 0–360°。 */
  lon: number;
  /** 纬度 −90–90°。 */
  lat: number;
  /** 角宽度 1–360°。 */
  widthDeg: number;
  /** 屏幕顺时针旋转角（−180–180）。 */
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  edge: LayerEdgeSettings;
}

/** 协议 payload 里的文字图层参数（snake_case）。 */
export interface TextLayerPayload {
  content: string;
  font_path: string;
  font_family: string;
  font_size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  letter_spacing: number;
  line_height: number;
  align: "left" | "center" | "right";
  stroke: { enabled: boolean; color: string; width: number; opacity: number };
  shadow: {
    enabled: boolean;
    color: string;
    opacity: number;
    angle: number;
    distance: number;
    size: number;
    spread: number;
  };
  outer_glow: { enabled: boolean; color: string; opacity: number; size: number; spread: number };
  inner_shadow: {
    enabled: boolean;
    color: string;
    opacity: number;
    angle: number;
    distance: number;
    size: number;
  };
  inner_glow: { enabled: boolean; color: string; opacity: number; size: number };
  bevel: {
    enabled: boolean;
    depth: number;
    size: number;
    angle: number;
    highlight_color: string;
    shadow_color: string;
    opacity: number;
  };
  gradient: {
    enabled: boolean;
    color1: string;
    color2: string;
    angle: number;
    opacity: number;
  };
}

/** 协议方法 layers_compose 请求里的单个图层对象。 */
export interface LayerPayload {
  path: string;
  kind: LayerKind;
  text?: TextLayerPayload;
  name: string;
  visible: boolean;
  opacity: number;
  blend: LayerBlendValue;
  lon: number;
  lat: number;
  width_deg: number;
  rotation: number;
  flip_h: boolean;
  flip_v: boolean;
  edge: {
    stroke_px: number;
    stroke_color: string;
    erode_px: number;
    blur_px: number;
    decontaminate: boolean;
    darken: number;
  };
}

/** 镜像 Python `ComposeLayersResult`。 */
export interface ComposeLayersInfo {
  path: string;
  base: string;
  width: number;
  height: number;
  layer_count: number;
  bytes: number;
}

/** 图层编辑会话中的一条历史快照（类似 Photoshop / paint.net 的历史记录）。 */
export interface LayerHistoryEntry {
  id: string;
  label: string;
  /** 毫秒时间戳。 */
  time: number;
  layers: LayerSpec[];
  selectedId: string | null;
  /** 该快照是否为「已确定生成」的状态。 */
  applied: boolean;
}

/**
 * 保存到本地项目（project.json → state）的工作区快照。
 * 只包含可复原当前编辑画面的语义状态；预览贴图、任务进度等派生状态不落盘。
 */
export interface WorkspaceSnapshot {
  version: 1;
  imagePath: string | null;
  originalPath: string | null;
  layerBasePath: string | null;
  sheetBasePath: string | null;
  layers: LayerSpec[];
  appliedLayers: LayerSpec[];
  selectedLayerId: string | null;
  layerHistory: LayerHistoryEntry[];
  historyIndex: number;
  layerSpace: LayerSpaceValue;
  kind: ImageKindValue;
  faceSize: FaceSize;
  sky: SkySettings;
  pack: PackSettingsState;
  adjusted: boolean;
  lastAction: string | null;
}

/** 保存 / 读取项目时的集合辅助：深拷贝图层数组。 */
export function cloneLayerList(layers: readonly LayerSpec[]): LayerSpec[] {
  return layers.map((layer) => ({
    ...layer,
    edge: { ...layer.edge },
    ...(layer.text ? { text: cloneLayerText(layer.text) } : {}),
  }));
}

function toTextPayload(text: LayerTextSettings): TextLayerPayload {
  return {
    content: text.content,
    font_path: text.fontPath,
    font_family: text.fontFamily,
    font_size: text.fontSize,
    color: text.color,
    bold: text.bold,
    italic: text.italic,
    letter_spacing: text.letterSpacing,
    line_height: text.lineHeight,
    align: text.align,
    stroke: { ...text.stroke },
    shadow: { ...text.shadow },
    outer_glow: { ...text.outerGlow },
    inner_shadow: { ...text.innerShadow },
    inner_glow: { ...text.innerGlow },
    bevel: {
      enabled: text.bevel.enabled,
      depth: text.bevel.depth,
      size: text.bevel.size,
      angle: text.bevel.angle,
      highlight_color: text.bevel.highlightColor,
      shadow_color: text.bevel.shadowColor,
      opacity: text.bevel.opacity,
    },
    gradient: { ...text.gradient },
  };
}

/** 把前端图层草稿转成 layers_compose 的请求对象（剥离渲染字段）。 */
export function toLayerPayload(layer: LayerSpec): LayerPayload {
  return {
    path: layer.kind === "text" ? "" : layer.path,
    kind: layer.kind,
    ...(layer.kind === "text" && layer.text ? { text: toTextPayload(layer.text) } : {}),
    name: layer.name,
    visible: layer.visible,
    opacity: layer.opacity,
    blend: layer.blend,
    lon: layer.lon,
    lat: layer.lat,
    width_deg: layer.widthDeg,
    rotation: layer.rotation,
    flip_h: layer.flipH,
    flip_v: layer.flipV,
    edge: {
      stroke_px: layer.edge.strokePx,
      stroke_color: layer.edge.strokeColor,
      erode_px: layer.edge.erodePx,
      blur_px: layer.edge.blurPx,
      decontaminate: layer.edge.decontaminate,
      darken: layer.edge.darken,
    },
  };
}
