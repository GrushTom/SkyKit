import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  allowAssetPath,
  cancelTask as cancelBackendTask,
  fetchHealth,
  pickDirectory,
  pickImageFile,
  prepareWorkDir,
  requestResult,
  revealPath,
  toAssetUrl,
} from "@/lib/backend";

import { aspectForKind, targetSizeFor, type CropBox } from "./geometry";

import {
  createTaskId,
  DEFAULT_LAYOUT,
  DEFAULT_PACK,
  DEFAULT_RANDOM_CATEGORY,
  DEFAULT_RECOLOR_MODE,
  DEFAULT_SKY,
  DEFAULT_VISIBILITY,
  errorMessage,
  IDLE_TASK,
  IMAGE_KINDS,
  isSupportedImagePath,
  packFormatFor,
  packFormatLabelFor,
  RANDOM_CATEGORIES,
  RANDOM_SOURCES,
  RECOLOR_PRESETS,
  cloneLayerList,
  cloneLayerText,
  DEFAULT_LAYER_EDGE,
  DEFAULT_LAYER_TEXT,
  MAX_LAYERS,
  toLayerPayload,
  type AdjustInfo,
  type ComposeLayersInfo,
  type ConvertInfo,
  type CtsExportInfo,
  type FaceSize,
  type ImageKindValue,
  type InspectInfo,
  type LayerEdgeSettings,
  type LayerHistoryEntry,
  type LayerSpaceValue,
  type LayerSpec,
  type LayoutState,
  type PanelVisibility,
  type PackBuildInfo,
  type PackPlanInfo,
  type PackSettingsState,
  type RandomImageInfo,
  type RecolorInfo,
  type RecolorModeValue,
  type SkySettings,
  type TaskKind,
  type TaskState,
  type WorkspaceSnapshot,
} from "./types";

/** 随机出图对话框状态（一次性交互，不落盘）。 */
export interface RandomImageState {
  open: boolean;
  loading: boolean;
  pick: RandomImageInfo | null;
  pickUrl: string | null;
  error: string | null;
  /** 当前选择的图片类型（`RANDOM_CATEGORIES` 的 id）。 */
  category: string;
  sourceIndex: number;
  failures: string[];
}

const IDLE_RANDOM: RandomImageState = {
  open: false,
  loading: false,
  pick: null,
  pickUrl: null,
  error: null,
  category: DEFAULT_RANDOM_CATEGORY,
  sourceIndex: 0,
  failures: [],
};

/** 一键换色对话框状态（实时预览，不落盘）。 */
export interface RecolorState {
  open: boolean;
  busy: boolean;
  /** 目标主色（`#RRGGBB`）。 */
  color: string;
  mode: RecolorModeValue;
  /** 换色强度 0..1，1 表示完全换色。 */
  strength: number;
  preview: RecolorInfo | null;
  previewUrl: string | null;
  error: string | null;
  /** 换色前的图片路径：每次预览都从它重新算，避免反复叠加。 */
  basePath: string | null;
}

const IDLE_RECOLOR: RecolorState = {
  open: false,
  busy: false,
  color: RECOLOR_PRESETS[0]?.color ?? "#FF8A3C",
  mode: DEFAULT_RECOLOR_MODE,
  strength: 1,
  preview: null,
  previewUrl: null,
  error: null,
  basePath: null,
};

/** 换色预览的防抖计时器与请求序号（后发请求覆盖先发结果）。 */
let recolorTimer: ReturnType<typeof setTimeout> | null = null;
let recolorSeq = 0;

/** 历史记录最多保留的快照数。 */
export const HISTORY_LIMIT = 50;

/** 等待用户确认的导入动作（存在图层时导入新图片 / 清空图片前确认）。 */
export interface PendingImport {
  action: "import" | "clear";
  path: string | null;
  adjusted?: boolean;
}

function cloneLayers(layers: readonly LayerSpec[]): LayerSpec[] {
  return cloneLayerList(layers);
}

function textAspect(text: NonNullable<LayerSpec["text"]>): number {
  const lines = text.content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const lineCount = Math.max(1, lines.length);
  const longest = Math.max(1, ...lines.map((line) => line.length));
  const width = longest * text.fontSize * 0.6 + 16;
  const height = lineCount * text.fontSize * text.lineHeight * 1.2 + 16;
  return width / Math.max(1, height);
}

/** 用后端请求载荷做指纹，判断草稿图层与「已应用」是否一致。 */
export function layerFingerprint(layers: readonly LayerSpec[]): string {
  return JSON.stringify(layers.map(toLayerPayload));
}

/** 判断当前草稿是否有尚未「确定」的应用（用于拦截转换 / 生成资源包）。 */
export function isLayerDirty(
  state: Pick<WorkspaceState, "layers" | "appliedLayers">,
): boolean {
  if (state.layers.length === 0 && state.appliedLayers.length === 0) return false;
  return layerFingerprint(state.layers) !== layerFingerprint(state.appliedLayers);
}

interface HistoryCarrier {
  layerHistory: LayerHistoryEntry[];
  historyIndex: number;
  layers: LayerSpec[];
  selectedLayerId: string | null;
}

/**
 * 在历史当前位置之后追加一条快照（并截断「未来」分支），返回新的历史字段。
 * 若尚无任何快照，会先补一条「原始画面」作为可回溯基线。
 */
function appendHistory(
  state: HistoryCarrier,
  label: string,
  applied = false,
): { layerHistory: LayerHistoryEntry[]; historyIndex: number } {
  let history = state.layerHistory.slice(0, Math.max(0, state.historyIndex + 1));
  let index = state.historyIndex;
  if (history.length === 0) {
    history = [
      {
        id: createTaskId("history"),
        label: "原始画面",
        time: Date.now(),
        layers: [],
        selectedId: null,
        applied: false,
      },
    ];
    index = 0;
  }
  history.push({
    id: createTaskId("history"),
    label,
    time: Date.now(),
    layers: cloneLayers(state.layers),
    selectedId: state.selectedLayerId,
    applied,
  });
  index += 1;
  while (history.length > HISTORY_LIMIT) {
    history.shift();
    index -= 1;
  }
  return { layerHistory: history, historyIndex: index };
}

interface WorkspaceState {
  initialized: boolean;
  initError: string | null;
  workDir: string | null;

  imagePath: string | null;
  imageUrl: string | null;
  imageLoading: boolean;
  inspect: InspectInfo | null;

  kind: ImageKindValue;
  faceSize: FaceSize;
  sky: SkySettings;
  pack: PackSettingsState;

  convert: ConvertInfo | null;
  skyUrl: string | null;
  faceUrls: Record<string, string>;
  plan: PackPlanInfo | null;
  planError: string | null;
  build: PackBuildInfo | null;
  ctsExport: CtsExportInfo | null;
  originalPath: string | null;
  adjusted: boolean;

  task: TaskState;
  layout: LayoutState;
  visible: PanelVisibility;
  randomImage: RandomImageState;
  recolor: RecolorState;
  lastAction: string | null;

  /* ---- 图层编辑会话（不落盘，换图 / 关闭应用即清空） ---- */
  /** 图层草稿（画布与图层面板实时编辑的对象）。 */
  layers: LayerSpec[];
  /** 最近一次「确定」时的图层快照，用于判断是否存在未应用修改。 */
  appliedLayers: LayerSpec[];
  /** 图层合成用的干净底图（未叠加任何图层的图片路径 / URL），对应 2:1 全景。 */
  layerBasePath: string | null;
  layerBaseUrl: string | null;
  /** 当前图层编辑画布：全景 2:1 或生成后的六面图整图 3×2。 */
  layerSpace: LayerSpaceValue;
  /** 六面图整图编辑用的干净底图快照（生成后 sky 贴图的未叠加快照）。 */
  sheetBasePath: string | null;
  sheetBaseUrl: string | null;
  selectedLayerId: string | null;
  layerHistory: LayerHistoryEntry[];
  historyIndex: number;
  layerBusy: boolean;
  layerError: string | null;
  pendingImport: PendingImport | null;

  /** 导出当前工作区到项目保存快照（剥离 asset URL，由 Rust 复制并转相对路径）。 */
  exportSnapshot: () => WorkspaceSnapshot;
  /** 新建项目：重置工作区为空白编辑会话（保留工作目录与界面布局偏好）。 */
  newProjectSession: () => void;
  /** 打开本地项目：还原快照、重新授权素材并刷新预览。 */
  loadSnapshot: (snapshot: Partial<WorkspaceSnapshot>) => Promise<void>;

  initialize: () => Promise<void>;
  importFromDialog: () => Promise<void>;
  importPath: (
    path: string,
    options?: { adjusted?: boolean; keepLayers?: boolean; kindOverride?: ImageKindValue },
  ) => Promise<void>;
  /** 外部导入入口：存在图层时先挂起并弹确认框。 */
  requestImport: (path: string, options?: { adjusted?: boolean }) => void;
  confirmPendingImport: () => Promise<void>;
  cancelPendingImport: () => void;

  /* ---- 图层 ---- */
  addLayerFromDialog: () => Promise<void>;
  addTextLayer: () => void;
  addLayerPath: (path: string) => Promise<void>;
  removeLayer: (id: string) => void;
  updateLayer: (id: string, patch: Partial<LayerSpec>) => void;
  updateLayerEdge: (id: string, patch: Partial<LayerEdgeSettings>) => void;
  commitLayerChange: (label: string) => void;
  selectLayer: (id: string | null) => void;
  moveLayerOrder: (id: string, direction: -1 | 1) => void;
  reorderLayer: (draggedId: string, beforeId: string | null) => void;
  jumpHistory: (index: number) => void;
  undoHistory: () => void;
  redoHistory: () => void;
  applyLayers: () => Promise<void>;
  /** 为六面图整图编辑准备干净底图快照（生成后的 sky 贴图，同尺寸存为 PNG）。 */
  prepareSheetBase: (force?: boolean) => Promise<void>;
  /** 切换图层编辑底图：全景 2:1 或六面图整图 3×2。 */
  setLayerSpace: (space: LayerSpaceValue) => Promise<void>;
  discardDraft: () => void;
  clearLayerError: () => void;
  openRandomImage: () => Promise<void>;
  closeRandomImage: () => void;
  setRandomCategory: (category: string) => Promise<void>;
  drawRandomImage: () => Promise<void>;
  acceptRandomImage: () => void;
  openRecolor: () => Promise<void>;
  closeRecolor: () => void;
  setRecolorParams: (patch: {
    color?: string;
    mode?: RecolorModeValue;
    strength?: number;
  }) => void;
  previewRecolor: () => Promise<void>;
  applyRecolor: () => Promise<void>;
  resetRecolor: () => Promise<void>;
  clearImage: (force?: boolean) => void;
  convertImage: (options?: { preserveSheetBase?: boolean }) => Promise<void>;
  planPack: () => Promise<void>;
  buildPack: () => Promise<void>;
  cancelTask: () => Promise<void>;
  pickOutputDir: () => Promise<void>;
  reveal: (path: string) => Promise<void>;
  applyCrop: (box: CropBox) => Promise<void>;
  applyStretch: () => Promise<void>;
  restoreOriginal: () => Promise<void>;
  exportCtsFaces: () => Promise<void>;
  setKind: (kind: ImageKindValue) => void;
  setFaceSize: (faceSize: FaceSize) => void;
  setSky: (patch: Partial<SkySettings>) => void;
  setPack: (patch: Partial<PackSettingsState>) => void;
  setLayout: (layout: LayoutState) => void;
  togglePanel: (panel: keyof PanelVisibility) => void;
  applyProgress: (
    taskId: string,
    stage: string,
    progress: number,
    message: string,
  ) => void;
}

const IMAGE_KIND_VALUES = IMAGE_KINDS.map((item) => item.value);

function detectedKind(inspect: InspectInfo | null): ImageKindValue | null {
  if (!inspect || inspect.needs_user_choice) return null;
  return IMAGE_KIND_VALUES.includes(inspect.kind as ImageKindValue)
    ? (inspect.kind as ImageKindValue)
    : null;
}

function sourceStem(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "sky";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function skyParams(sky: SkySettings): Record<string, unknown> {
  return {
    blend: sky.blend,
    rotate: sky.rotate,
    speed: sky.speed,
    use_fade: sky.useFade,
    start_fade_in: sky.startFadeIn,
    end_fade_in: sky.endFadeIn,
    start_fade_out: sky.startFadeOut,
    end_fade_out: sky.endFadeOut,
  };
}

function packParams(
  imagePath: string,
  kind: ImageKindValue,
  faceSize: FaceSize,
  sky: SkySettings,
  pack: PackSettingsState,
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    path: imagePath,
    output_dir: pack.outputDir,
    face_size: faceSize,
    pack_name: pack.name,
    mc_version: pack.mcVersion,
    source_stem: sourceStem(imagePath),
    export_zip: pack.zipOnly,
    export_faces: pack.exportFaces,
    export_sky_png: pack.exportSkyPng,
    sky: skyParams(sky),
  };
  if (kind !== "auto") params.kind = kind;
  return params;
}

function runningTask(kind: TaskKind, taskId: string, message: string): TaskState {
  return {
    status: "running",
    kind,
    taskId,
    stage: "",
    progress: 0,
    message,
    error: null,
  };
}

function taskError(kind: TaskKind | null, message: string): TaskState {
  return {
    status: "error",
    kind,
    taskId: null,
    stage: "",
    progress: 0,
    message: "",
    error: message,
  };
}

function taskSuccess(kind: TaskKind, message: string): TaskState {
  return {
    status: "success",
    kind,
    taskId: null,
    stage: "",
    progress: 100,
    message,
    error: null,
  };
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      initialized: false,
      initError: null,
      workDir: null,

      imagePath: null,
      imageUrl: null,
      imageLoading: false,
      inspect: null,

      kind: "auto",
      faceSize: 1024,
      sky: DEFAULT_SKY,
      pack: DEFAULT_PACK,

      convert: null,
      skyUrl: null,
      faceUrls: {},
      plan: null,
      planError: null,
      build: null,
      ctsExport: null,
      originalPath: null,
      adjusted: false,

      task: IDLE_TASK,
      layout: DEFAULT_LAYOUT,
      visible: DEFAULT_VISIBILITY,
      randomImage: IDLE_RANDOM,
      recolor: IDLE_RECOLOR,
      lastAction: null,

      layers: [],
      appliedLayers: [],
      layerBasePath: null,
      layerBaseUrl: null,
      layerSpace: "panorama",
      sheetBasePath: null,
      sheetBaseUrl: null,
      selectedLayerId: null,
      layerHistory: [],
      historyIndex: -1,
      layerBusy: false,
      layerError: null,
      pendingImport: null,

      exportSnapshot: () => {
        const state = get();
        const stripLayers = (layers: readonly LayerSpec[]): LayerSpec[] =>
          cloneLayers(layers).map((layer) => ({ ...layer, imageUrl: "" }));
        return {
          version: 1,
          imagePath: state.imagePath,
          originalPath: state.originalPath,
          layerBasePath: state.layerBasePath,
          sheetBasePath: state.sheetBasePath,
          layers: stripLayers(state.layers),
          appliedLayers: stripLayers(state.appliedLayers),
          selectedLayerId: state.selectedLayerId,
          layerHistory: state.layerHistory.map((entry) => ({
            ...entry,
            layers: stripLayers(entry.layers),
          })),
          historyIndex: state.historyIndex,
          layerSpace: state.layerSpace,
          kind: state.kind,
          faceSize: state.faceSize,
          sky: { ...state.sky },
          pack: { ...state.pack },
          adjusted: state.adjusted,
          lastAction: state.lastAction,
        };
      },

      newProjectSession: () => {
        if (recolorTimer) {
          clearTimeout(recolorTimer);
          recolorTimer = null;
        }
        recolorSeq += 1;
        const workDir = get().workDir;
        set({
          imagePath: null,
          imageUrl: null,
          imageLoading: false,
          inspect: null,
          originalPath: null,
          adjusted: false,
          kind: "auto",
          faceSize: 1024,
          sky: { ...DEFAULT_SKY },
          pack: {
            ...DEFAULT_PACK,
            outputDir: workDir ? `${workDir}\\output` : "",
          },
          recolor: { ...IDLE_RECOLOR },
          randomImage: { ...IDLE_RANDOM },
          ctsExport: null,
          convert: null,
          skyUrl: null,
          faceUrls: {},
          plan: null,
          planError: null,
          build: null,
          task: IDLE_TASK,
          lastAction: null,
          layers: [],
          appliedLayers: [],
          layerBasePath: null,
          layerBaseUrl: null,
          layerSpace: "panorama",
          sheetBasePath: null,
          sheetBaseUrl: null,
          selectedLayerId: null,
          layerHistory: [],
          historyIndex: -1,
          layerBusy: false,
          layerError: null,
          pendingImport: null,
        });
      },

      loadSnapshot: async (snapshot) => {
        if (recolorTimer) {
          clearTimeout(recolorTimer);
          recolorTimer = null;
        }
        recolorSeq += 1;
        const resolveAsset = async (
          path: string | null | undefined,
        ): Promise<{ path: string | null; url: string | null }> => {
          if (!path) return { path: null, url: null };
          try {
            await allowAssetPath(path);
            return { path, url: await toAssetUrl(path) };
          } catch {
            return { path, url: null };
          }
        };
        const rebuildLayers = async (
          layers: readonly LayerSpec[] | undefined,
        ): Promise<LayerSpec[]> => {
          const result: LayerSpec[] = [];
          for (const layer of layers ?? []) {
            let imageUrl = "";
            if (layer.path) {
              try {
                await allowAssetPath(layer.path);
                imageUrl = await toAssetUrl(layer.path);
              } catch {
                imageUrl = "";
              }
            }
            result.push({
              ...layer,
              kind: (layer as Partial<LayerSpec>).kind ?? "image",
              ...(layer.text ? { text: cloneLayerText(layer.text) } : {}),
              edge: { ...DEFAULT_LAYER_EDGE, ...layer.edge },
              imageUrl,
            });
          }
          return result;
        };

        const image = await resolveAsset(snapshot.imagePath);
        const base = await resolveAsset(snapshot.layerBasePath);
        const sheet = await resolveAsset(snapshot.sheetBasePath);
        const layers = await rebuildLayers(snapshot.layers);
        const appliedLayers = await rebuildLayers(snapshot.appliedLayers);
        const layerHistory: LayerHistoryEntry[] = [];
        for (const entry of snapshot.layerHistory ?? []) {
          layerHistory.push({
            ...entry,
            layers: await rebuildLayers(entry.layers),
          });
        }
        const workDir = get().workDir;
        const pack = {
          ...DEFAULT_PACK,
          ...snapshot.pack,
          outputDir:
            snapshot.pack?.outputDir || (workDir ? `${workDir}\\output` : ""),
        };
        set({
          imagePath: image.path,
          imageUrl: image.url,
          imageLoading: false,
          inspect: null,
          kind: snapshot.kind ?? "auto",
          faceSize: snapshot.faceSize ?? 1024,
          sky: { ...DEFAULT_SKY, ...snapshot.sky },
          pack,
          convert: null,
          skyUrl: null,
          faceUrls: {},
          plan: null,
          planError: null,
          build: null,
          ctsExport: null,
          originalPath: snapshot.originalPath ?? image.path,
          adjusted: snapshot.adjusted === true,
          task: IDLE_TASK,
          randomImage: { ...IDLE_RANDOM },
          recolor: { ...IDLE_RECOLOR },
          lastAction: snapshot.lastAction ?? "项目已打开",
          layers,
          appliedLayers,
          layerBasePath: base.path ?? image.path,
          layerBaseUrl: base.url ?? image.url,
          layerSpace: snapshot.layerSpace === "sheet" ? "sheet" : "panorama",
          sheetBasePath: sheet.path,
          sheetBaseUrl: sheet.url,
          selectedLayerId: snapshot.selectedLayerId ?? null,
          layerHistory,
          historyIndex:
            typeof snapshot.historyIndex === "number"
              ? Math.min(snapshot.historyIndex, layerHistory.length - 1)
              : layerHistory.length - 1,
          layerBusy: false,
          layerError: null,
          pendingImport: null,
        });
        if (!image.path) return;
        try {
          const inspect = await requestResult<InspectInfo>("inspect_image", {
            path: image.path,
          });
          set({ inspect });
        } catch {
          // 后端未就绪时仍保留已载入的图片路径，稍后用户操作会重新触发后端。
        }
        if (!isLayerDirty(get())) {
          await get().convertImage({
            preserveSheetBase: get().layerSpace === "sheet",
          });
        }
      },

      initialize: async () => {
        if (get().initialized) return;
        try {
          const workDir = await prepareWorkDir();
          set((state) => ({
            initialized: true,
            initError: null,
            workDir,
            pack: {
              ...state.pack,
              outputDir: state.pack.outputDir || `${workDir}\\output`,
            },
          }));
        } catch (error) {
          set({ initialized: true, initError: errorMessage(error) });
          return;
        }

        // Warm up the Python sidecar so the first import does not pay the
        // interpreter start-up cost and the status bar can show "已连接" early.
        try {
          await fetchHealth();
        } catch {
          // Sidecar start failures are surfaced by the status bar / task errors.
        }
      },

      importPath: async (
        path: string,
        options?: { adjusted?: boolean; keepLayers?: boolean; kindOverride?: ImageKindValue },
      ) => {
        if (!isSupportedImagePath(path)) {
          set({
            task: taskError(null, `不支持的图片格式：${path}（支持 PNG / JPG / JPEG / WebP）`),
          });
          return;
        }
        set({ imageLoading: true, task: IDLE_TASK, lastAction: "正在分析图片…" });
        try {
          await allowAssetPath(path);
          const inspect = await requestResult<InspectInfo>("inspect_image", { path });
          const imageUrl = await toAssetUrl(path);
          const kind = options?.kindOverride ?? detectedKind(inspect) ?? "auto";
          const keepLayers = options?.keepLayers === true;
          const panorama =
            kind === "equirectangular" || inspect.kind === "equirectangular";
          set((current) => ({
            imagePath: path,
            imageUrl,
            inspect,
            kind,
            imageLoading: false,
            originalPath: options?.adjusted === true ? (current.originalPath ?? path) : path,
            adjusted: options?.adjusted === true,
            ctsExport: null,
            convert: null,
            skyUrl: null,
            faceUrls: {},
            plan: null,
            planError: null,
            build: null,
            // 仅图层「确定」后的内部导入保留编辑会话；其它情况（换图 / 裁剪 / 换色 / 恢复原图）
            // 把当前画面视为新的干净底图，清空图层与历史，避免把已合成的图再叠一遍图层。
            ...(keepLayers
              ? {}
              : {
                  layers: [],
                  appliedLayers: [],
                  selectedLayerId: null,
                  layerHistory: [],
                  historyIndex: -1,
                  layerError: null,
                  layerBusy: false,
                  pendingImport: null,
                  layerBasePath: path,
                  layerBaseUrl: imageUrl,
                  sheetBasePath: null,
                  sheetBaseUrl: null,
                  layerSpace: panorama ? "panorama" : "sheet",
                }),
            lastAction: `已导入 ${String(inspect.width)}×${String(inspect.height)}（${inspect.kind_label}）`,
          }));
        } catch (error) {
          set({
            imageLoading: false,
            task: taskError(null, `导入失败：${errorMessage(error)}`),
            lastAction: null,
          });
        }
      },

      requestImport: (path, options) => {
        const state = get();
        const hasLayers =
          state.layers.length > 0 ||
          state.appliedLayers.length > 0 ||
          state.layerHistory.length > 0;
        if (hasLayers) {
          set({
            pendingImport: {
              action: "import",
              path,
              adjusted: options?.adjusted === true,
            },
          });
          return;
        }
        void get().importPath(path, options);
      },

      confirmPendingImport: async () => {
        const pending = get().pendingImport;
        if (!pending) return;
        set({ pendingImport: null });
        if (pending.action === "clear") {
          get().clearImage(true);
          return;
        }
        if (pending.path) {
          await get().importPath(pending.path, {
            adjusted: pending.adjusted === true,
          });
        }
      },

      cancelPendingImport: () => {
        set({ pendingImport: null });
      },

      importFromDialog: async () => {
        try {
          const path = await pickImageFile();
          if (path) get().requestImport(path);
        } catch (error) {
          set({ task: taskError(null, errorMessage(error)) });
        }
      },

      openRandomImage: async () => {
        const workDir = get().workDir;
        set((state) => ({
          randomImage: {
            ...state.randomImage,
            open: true,
            error: workDir ? null : "工作目录尚未就绪，请稍后重试",
          },
        }));
        if (workDir) await get().drawRandomImage();
      },

      closeRandomImage: () => {
        set((state) => ({ randomImage: { ...state.randomImage, open: false } }));
      },

      setRandomCategory: async (category) => {
        if (!RANDOM_CATEGORIES.some((item) => item.id === category)) return;
        const changed = get().randomImage.category !== category;
        set((state) => ({
          randomImage: {
            ...state.randomImage,
            category,
            pick: changed ? null : state.randomImage.pick,
            pickUrl: changed ? null : state.randomImage.pickUrl,
            error: null,
            failures: [],
            sourceIndex: 0,
          },
        }));
        if (changed && get().randomImage.open && get().workDir) {
          await get().drawRandomImage();
        }
      },

      drawRandomImage: async () => {
        const workDir = get().workDir;
        if (!workDir) {
          set((state) => ({
            randomImage: {
              ...state.randomImage,
              loading: false,
              error: "工作目录尚未就绪，请稍后重试",
            },
          }));
          return;
        }

        const start = get().randomImage.sourceIndex;
        set((state) => ({
          randomImage: {
            ...state.randomImage,
            loading: true,
            pick: null,
            pickUrl: null,
            error: null,
            failures: [],
          },
        }));

        const failures: string[] = [];
        const category = get().randomImage.category;
        for (let offset = 0; offset < RANDOM_SOURCES.length; offset += 1) {
          const index = (start + offset) % RANDOM_SOURCES.length;
          const source = RANDOM_SOURCES[index];
          if (!source) continue;
          try {
            const pick = await requestResult<RandomImageInfo>(
              "random_image_fetch",
              {
                source: source.url,
                category,
                output_dir: `${workDir}\\random`,
              },
              { taskId: createTaskId("random") },
            );
            await allowAssetPath(pick.path);
            const pickUrl = await toAssetUrl(pick.path);
            set((state) => ({
              randomImage: {
                ...state.randomImage,
                loading: false,
                pick,
                pickUrl,
                error: null,
                failures: [],
                // 下次从下一个图源开始，避免总是命中同一站点的同一张图。
                sourceIndex: (index + 1) % RANDOM_SOURCES.length,
              },
            }));
            return;
          } catch (error) {
            failures.push(`${source.label}：${errorMessage(error)}`);
          }
        }

        set((state) => ({
          randomImage: {
            ...state.randomImage,
            loading: false,
            pick: null,
            pickUrl: null,
            failures,
            error: "所有图源都没有取到可用的图片，请稍后重试或改用「导入图片」。",
          },
        }));
      },

      acceptRandomImage: () => {
        const pick = get().randomImage.pick;
        if (!pick) return;
        set(() => ({ randomImage: { ...IDLE_RANDOM } }));
        get().requestImport(pick.path);
      },

      openRecolor: async () => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("recolor", "请先导入图片，再一键换色") });
          return;
        }
        if (!state.workDir) {
          set({ task: taskError("recolor", "工作目录尚未就绪，请稍后重试") });
          return;
        }
        set((current) => ({
          recolor: {
            ...current.recolor,
            open: true,
            error: null,
            // 始终从「真正的原图」出发，反复调参不会叠加失真。
            basePath: current.originalPath ?? state.imagePath,
          },
        }));
        await get().previewRecolor();
      },

      closeRecolor: () => {
        if (recolorTimer) {
          clearTimeout(recolorTimer);
          recolorTimer = null;
        }
        recolorSeq += 1;
        set((state) => ({ recolor: { ...state.recolor, open: false, busy: false } }));
      },

      setRecolorParams: (patch) => {
        set((state) => ({ recolor: { ...state.recolor, ...patch, error: null } }));
        if (recolorTimer) clearTimeout(recolorTimer);
        // 拖动滑杆时只在停手 220ms 后算一次，避免连续请求把 sidecar 打满。
        recolorTimer = setTimeout(() => {
          recolorTimer = null;
          void get().previewRecolor();
        }, 220);
      },

      previewRecolor: async () => {
        const state = get();
        const base = state.recolor.basePath ?? state.originalPath ?? state.imagePath;
        const workDir = state.workDir;
        if (!base || !workDir) {
          set((current) => ({
            recolor: { ...current.recolor, error: "还没有可换色的图片" },
          }));
          return;
        }
        const seq = recolorSeq + 1;
        recolorSeq = seq;
        set((current) => ({ recolor: { ...current.recolor, busy: true } }));
        try {
          const preview = await requestResult<RecolorInfo>(
            "recolor_image",
            {
              source: base,
              output_dir: workDir,
              color: state.recolor.color,
              mode: state.recolor.mode,
              strength: state.recolor.strength,
            },
            { taskId: createTaskId("recolor") },
          );
          if (seq !== recolorSeq) return;
          // 换色只生成对话框内的预览，不自动替换当前工作图，避免销毁用户的图层与历史。
          await allowAssetPath(preview.path);
          const previewUrl = await toAssetUrl(preview.path);
          if (seq !== recolorSeq) return;
          set((current) => ({
            recolor: {
              ...current.recolor,
              busy: false,
              preview,
              previewUrl,
              error: null,
            },
            lastAction: `已生成换色预览 ${preview.color}（${preview.mode}）`,
          }));
        } catch (error) {
          if (seq !== recolorSeq) return;
          set((current) => ({
            recolor: {
              ...current.recolor,
              busy: false,
              error: `换色失败：${errorMessage(error)}`,
            },
          }));
        }
      },

      applyRecolor: async () => {
        const state = get();
        const preview = state.recolor.preview;
        if (!preview || state.recolor.busy) return;
        if (recolorTimer) {
          clearTimeout(recolorTimer);
          recolorTimer = null;
        }
        recolorSeq += 1;
        set((current) => ({
          recolor: { ...current.recolor, busy: true, error: null },
        }));
        try {
          await get().importPath(preview.path, { adjusted: true });
          if (get().imagePath !== preview.path) {
            set((current) => ({
              recolor: {
                ...current.recolor,
                busy: false,
                error: "换色结果应用失败，当前图片未修改",
              },
            }));
            return;
          }
          set((current) => ({
            recolor: { ...current.recolor, open: false, busy: false, error: null },
            task: taskSuccess("recolor", `已应用换色：${preview.color}（${preview.mode}）`),
            lastAction: `已换色为 ${preview.color}（${preview.mode}）`,
          }));
        } catch (error) {
          set((current) => ({
            recolor: {
              ...current.recolor,
              busy: false,
              error: `换色失败：${errorMessage(error)}`,
            },
          }));
        }
      },

      resetRecolor: async () => {
        const state = get();
        const base = state.recolor.basePath ?? state.originalPath;
        if (!base) return;
        set((current) => ({
          recolor: { ...current.recolor, preview: null, previewUrl: null },
        }));
        await get().importPath(base, { adjusted: false });
        set({
          task: taskSuccess("recolor", "已还原原色"),
          lastAction: "已还原原色",
        });
      },

      clearImage: (force?: boolean) => {
        if (!force) {
          const state = get();
          const hasLayers =
            state.layers.length > 0 ||
            state.appliedLayers.length > 0 ||
            state.layerHistory.length > 0;
          if (hasLayers) {
            set({ pendingImport: { action: "clear", path: null } });
            return;
          }
        }
        if (recolorTimer) {
          clearTimeout(recolorTimer);
          recolorTimer = null;
        }
        recolorSeq += 1;
        set({
          imagePath: null,
          imageUrl: null,
          inspect: null,
          originalPath: null,
          adjusted: false,
          recolor: { ...IDLE_RECOLOR },
          ctsExport: null,
          convert: null,
          skyUrl: null,
          faceUrls: {},
          plan: null,
          planError: null,
          build: null,
          task: IDLE_TASK,
          lastAction: null,
          layers: [],
          appliedLayers: [],
          layerBasePath: null,
          layerBaseUrl: null,
          layerSpace: "panorama",
          sheetBasePath: null,
          sheetBaseUrl: null,
          selectedLayerId: null,
          layerHistory: [],
          historyIndex: -1,
          layerBusy: false,
          layerError: null,
          pendingImport: null,
        });
      },

      convertImage: async (options?: { preserveSheetBase?: boolean }) => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("convert", "请先导入图片") });
          return;
        }
        if (isLayerDirty(state)) {
          set({
            task: taskError(
              "convert",
              "图层修改尚未应用，请先在图层编辑区点击「确定」",
            ),
          });
          return;
        }
        if (state.kind === "auto" && state.inspect?.needs_user_choice) {
          set({
            task: taskError(
              "convert",
              "自动检测无法确定图片类型，请先在「图片设置」里选择图片类型",
            ),
          });
          return;
        }
        const workDir = state.workDir;
        if (!workDir) {
          set({ task: taskError("convert", "工作目录尚未就绪，请稍后重试") });
          return;
        }
        const taskId = createTaskId("convert");
        set({ task: runningTask("convert", taskId, "正在转换…"), build: null });
        try {
          const params: Record<string, unknown> = {
            path: state.imagePath,
            output_dir: `${workDir}\\convert`,
            face_size: state.faceSize,
          };
          if (state.kind !== "auto") params.kind = state.kind;
          const convert = await requestResult<ConvertInfo>("convert_image", params, {
            taskId,
          });

          const skyUrl = convert.sky_path
            ? await (async () => {
                await allowAssetPath(convert.sky_path as string);
                return toAssetUrl(convert.sky_path as string);
              })()
            : null;
          const faceUrls: Record<string, string> = {};
          for (const [face, path] of Object.entries(convert.face_paths)) {
            await allowAssetPath(path);
            faceUrls[face] = await toAssetUrl(path);
          }
          const preserveSheet = options?.preserveSheetBase === true;
          set((current) => {
            const base = {
              convert,
              skyUrl,
              faceUrls,
              task: taskSuccess(
                "convert",
                `转换完成：${String(convert.texture_width)}×${String(convert.texture_height)}，接缝 ${convert.seam_score.toFixed(1)}/100`,
              ),
              lastAction: "转换完成，右侧可预览六面与接缝",
            };
            if (preserveSheet) return base;
            if (current.layerSpace === "sheet") {
              // 六面图整图会话基于旧的生成结果；手动重新转换后从当前画面重新开始，
              // 清空图层与历史，避免把已烘焙进画面的图层重复叠加。
              return {
                ...base,
                sheetBasePath: null,
                sheetBaseUrl: null,
                layers: [],
                appliedLayers: [],
                selectedLayerId: null,
                layerHistory: [],
                historyIndex: -1,
                layerError: null,
              };
            }
            return { ...base, sheetBasePath: null, sheetBaseUrl: null };
          });
          void get().planPack();
          if (!preserveSheet && get().layerSpace === "sheet") {
            await get().prepareSheetBase(true);
          }
        } catch (error) {
          set({ task: taskError("convert", `转换失败：${errorMessage(error)}`) });
        }
      },

      applyCrop: async (box: CropBox) => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("adjust", "请先导入图片") });
          return;
        }
        const workDir = state.workDir;
        if (!workDir) {
          set({ task: taskError("adjust", "工作目录尚未就绪，请稍后重试") });
          return;
        }
        const aspect = aspectForKind(state.kind);
        const target = targetSizeFor(aspect, state.faceSize);
        const stem = sourceStem(state.imagePath);
        const taskId = createTaskId("adjust");
        set({ task: runningTask("adjust", taskId, "正在裁剪图片…") });
        try {
          const adjust = await requestResult<AdjustInfo>(
            "adjust_image",
            {
              path: state.imagePath,
              output: `${workDir}\\adjusted\\${stem}_crop.png`,
              mode: "crop",
              box: [
                Math.round(box.x),
                Math.round(box.y),
                Math.round(box.x + box.width),
                Math.round(box.y + box.height),
              ],
              target_width: target.width,
              target_height: target.height,
              allow_upscale: false,
            },
            { taskId },
          );
          await get().importPath(adjust.output, { adjusted: true });
          set({
            task: taskSuccess(
              "adjust",
              `图片已裁剪为 ${String(adjust.width)}×${String(adjust.height)}，可随时恢复原图`,
            ),
            lastAction: "已应用框选裁剪，并可随时恢复原图",
          });
        } catch (error) {
          set({ task: taskError("adjust", `裁剪失败：${errorMessage(error)}`) });
        }
      },

      applyStretch: async () => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("adjust", "请先导入图片") });
          return;
        }
        const workDir = state.workDir;
        if (!workDir) {
          set({ task: taskError("adjust", "工作目录尚未就绪，请稍后重试") });
          return;
        }
        const aspect = aspectForKind(state.kind);
        const target = targetSizeFor(aspect, state.faceSize);
        const stem = sourceStem(state.imagePath);
        const taskId = createTaskId("adjust");
        set({ task: runningTask("adjust", taskId, "正在缩放图片…") });
        try {
          const adjust = await requestResult<AdjustInfo>(
            "adjust_image",
            {
              path: state.imagePath,
              output: `${workDir}\\adjusted\\${stem}_stretch.png`,
              mode: "stretch",
              target_width: target.width,
              target_height: target.height,
              allow_upscale: true,
            },
            { taskId },
          );
          await get().importPath(adjust.output, { adjusted: true });
          set({
            task: taskSuccess(
              "adjust",
              `图片已缩放为 ${String(adjust.width)}×${String(adjust.height)}，可随时恢复原图`,
            ),
            lastAction: "已一键缩放整张图片，并可随时恢复原图",
          });
        } catch (error) {
          set({ task: taskError("adjust", `缩放失败：${errorMessage(error)}`) });
        }
      },

      restoreOriginal: async () => {
        const original = get().originalPath;
        if (!original) {
          set({ task: taskError("adjust", "当前图片就是原图，无需恢复") });
          return;
        }
        await get().importPath(original, { adjusted: false });
        set({
          task: taskSuccess("adjust", "已恢复原图"),
          lastAction: "已恢复原图",
        });
      },

      exportCtsFaces: async () => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("export", "请先导入图片") });
          return;
        }
        if (!state.pack.outputDir) {
          set({ task: taskError("export", "请先选择输出目录") });
          return;
        }
        const stem = sourceStem(state.originalPath ?? state.imagePath);
        const taskId = createTaskId("export");
        set({ task: runningTask("export", taskId, "正在导出 CTS 六面图…") });
        try {
          const params: Record<string, unknown> = {
            path: state.imagePath,
            output_dir: `${state.pack.outputDir}\\cts`,
            face_size: state.faceSize,
            source_stem: stem,
          };
          if (state.kind !== "auto") params.kind = state.kind;
          const result = await requestResult<CtsExportInfo>("export_faces", params, {
            taskId,
          });
          set({
            ctsExport: result,
            task: taskSuccess("export", `已导出 ${String(result.faces.length)} 个 CTS 六面图`),
            lastAction: `CTS 六面图已导出到 ${result.output_dir}`,
          });
        } catch (error) {
          set({ task: taskError("export", `导出失败：${errorMessage(error)}`) });
        }
      },

      planPack: async () => {
        const state = get();
        if (!state.imagePath || !state.pack.outputDir) {
          set({ plan: null, planError: null });
          return;
        }
        try {
          const plan = await requestResult<PackPlanInfo>(
            "plan_pack",
            packParams(
              state.imagePath,
              state.kind,
              state.faceSize,
              state.sky,
              state.pack,
            ),
          );
          set({ plan, planError: null });
        } catch (error) {
          set({ plan: null, planError: errorMessage(error) });
        }
      },

      buildPack: async () => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("build", "请先导入图片") });
          return;
        }
        if (isLayerDirty(state)) {
          set({
            task: taskError(
              "build",
              "图层修改尚未应用，请先在图层编辑区点击「确定」",
            ),
          });
          return;
        }
        if (!state.pack.outputDir) {
          set({ task: taskError("build", "请先选择资源包输出目录") });
          return;
        }
        if (state.kind === "auto" && state.inspect?.needs_user_choice) {
          set({
            task: taskError(
              "build",
              "自动检测无法确定图片类型，请先在「图片设置」里选择图片类型",
            ),
          });
          return;
        }
        const taskId = createTaskId("build");
        set({ task: runningTask("build", taskId, "正在生成资源包…") });
        try {
          const build = await requestResult<PackBuildInfo>(
            "build_pack",
            packParams(
              state.imagePath,
              state.kind,
              state.faceSize,
              state.sky,
              state.pack,
            ),
            { taskId },
          );
          set({
            build,
            task: taskSuccess(
              "build",
              build.zip_only
                ? `资源包已生成：${build.zip_path}`
                : `资源包已生成：${build.pack_dir}`,
            ),
            lastAction: build.zip_only
              ? "仅保留 ZIP（未在磁盘保留源文件）"
              : `已写入 ${build.pack_dir}`,
          });
          void get().planPack();
        } catch (error) {
          set({ task: taskError("build", `生成失败：${errorMessage(error)}`) });
        }
      },

      cancelTask: async () => {
        const taskId = get().task.taskId;
        if (!taskId) return;
        try {
          await cancelBackendTask(taskId);
          set((state) => ({
            task: { ...state.task, message: "已请求取消，等待后端停止…" },
          }));
        } catch (error) {
          set((state) => ({
            task: { ...state.task, error: `取消失败：${errorMessage(error)}` },
          }));
        }
      },

      pickOutputDir: async () => {
        try {
          const dir = await pickDirectory("选择资源包输出目录");
          if (dir) {
            set((state) => ({ pack: { ...state.pack, outputDir: dir } }));
            void get().planPack();
          }
        } catch (error) {
          set({ task: taskError(null, errorMessage(error)) });
        }
      },

      reveal: async (path: string) => {
        try {
          await revealPath(path);
        } catch (error) {
          set({ lastAction: `无法打开文件管理器：${errorMessage(error)}` });
        }
      },

      /* ----------------------------- 图层编辑 ----------------------------- */

      addLayerFromDialog: async () => {
        try {
          const path = await pickImageFile();
          if (path) await get().addLayerPath(path);
        } catch (error) {
          set({ layerError: `添加图层失败：${errorMessage(error)}` });
        }
      },

      addLayerPath: async (path: string) => {
        const state = get();
        if (!state.imagePath) {
          set({ layerError: "请先导入一张 2:1 的 360° 全景图，或先转换生成六面图" });
          return;
        }
        const sheet = state.layerSpace === "sheet";
        const panorama =
          state.kind === "equirectangular" || state.inspect?.kind === "equirectangular";
        if (sheet) {
          if (!state.convert?.sky_path) {
            set({ layerError: "六面图整图尚未生成，请先点击「转换预览」" });
            return;
          }
          if (!state.sheetBasePath) {
            await get().prepareSheetBase(true);
            if (!get().sheetBasePath) return;
          }
        } else if (!panorama) {
          set({ layerError: "图层仅支持 360° 全景图（2:1），请先切换图片类型" });
          return;
        }
        if (get().layers.length >= MAX_LAYERS) {
          set({ layerError: `最多只能添加 ${String(MAX_LAYERS)} 个图层` });
          return;
        }
        if (!isSupportedImagePath(path)) {
          set({ layerError: "不支持的图层图片格式（支持 PNG / JPG / JPEG / WebP）" });
          return;
        }
        try {
          await allowAssetPath(path);
          const inspect = await requestResult<InspectInfo>("inspect_image", { path });
          const imageUrl = await toAssetUrl(path);
          const name = path.split(/[\\/]/).pop() ?? "图层";
          const layer: LayerSpec = {
            id: createTaskId("layer"),
            name,
            kind: "image",
            path,
            imageUrl,
            aspect: inspect.width / Math.max(1, inspect.height),
            visible: true,
            opacity: 1,
            blend: "normal",
            lon: 180,
            lat: 0,
            widthDeg: 60,
            rotation: 0,
            flipH: false,
            flipV: false,
            edge: { ...DEFAULT_LAYER_EDGE },
          };
          set((current) => {
            const layers = [...current.layers, layer];
            const history = appendHistory(
              { ...current, layers, selectedLayerId: layer.id },
              `添加图层：${name}`,
            );
            return {
              layers,
              selectedLayerId: layer.id,
              layerError: null,
              ...history,
              lastAction: `已添加图层：${name}`,
            };
          });
        } catch (error) {
          set({ layerError: `添加图层失败：${errorMessage(error)}` });
        }
      },

      addTextLayer: () => {
        const state = get();
        if (!state.imagePath) {
          set({ layerError: "请先导入一张 2:1 的 360° 全景图，或先转换生成六面图" });
          return;
        }
        const sheet = state.layerSpace === "sheet";
        const panorama =
          state.kind === "equirectangular" || state.inspect?.kind === "equirectangular";
        if (sheet && !state.convert?.sky_path) {
          set({ layerError: "六面图整图尚未生成，请先点击「转换预览」" });
          return;
        }
        if (!sheet && !panorama) {
          set({ layerError: "图层仅支持 360° 全景图（2:1），请先切换图片类型" });
          return;
        }
        if (state.layers.length >= MAX_LAYERS) {
          set({ layerError: `最多只能添加 ${String(MAX_LAYERS)} 个图层` });
          return;
        }
        const text = cloneLayerText(DEFAULT_LAYER_TEXT);
        const name = `文字：${text.content}`;
        const layer: LayerSpec = {
          id: createTaskId("layer"),
          name,
          kind: "text",
          text,
          path: "",
          imageUrl: "",
          aspect: textAspect(text),
          visible: true,
          opacity: 1,
          blend: "normal",
          lon: 180,
          lat: 0,
          widthDeg: 60,
          rotation: 0,
          flipH: false,
          flipV: false,
          edge: { ...DEFAULT_LAYER_EDGE },
        };
        set((current) => {
          const layers = [...current.layers, layer];
          return {
            layers,
            selectedLayerId: layer.id,
            layerError: null,
            ...appendHistory(
              { ...current, layers, selectedLayerId: layer.id },
              `添加文字图层：${name}`,
            ),
            lastAction: "已添加文字图层",
          };
        });
      },

      removeLayer: (id) => {
        set((state) => {
          const target = state.layers.find((item) => item.id === id);
          if (!target) return state;
          const layers = state.layers.filter((item) => item.id !== id);
          const selectedLayerId =
            state.selectedLayerId === id
              ? (layers[layers.length - 1]?.id ?? null)
              : state.selectedLayerId;
          const history = appendHistory(
            { ...state, layers, selectedLayerId },
            `删除图层：${target.name}`,
          );
          return {
            layers,
            selectedLayerId,
            ...history,
            lastAction: `已删除图层：${target.name}`,
          };
        });
      },

      updateLayer: (id, patch) => {
        set((state) => ({
          layers: state.layers.map((layer) =>
            layer.id === id ? { ...layer, ...patch } : layer,
          ),
        }));
      },

      updateLayerEdge: (id, patch) => {
        set((state) => ({
          layers: state.layers.map((layer) =>
            layer.id === id ? { ...layer, edge: { ...layer.edge, ...patch } } : layer,
          ),
        }));
      },

      commitLayerChange: (label) => {
        set((state) => ({
          ...appendHistory(state, label),
          layerError: null,
        }));
      },

      selectLayer: (id) => {
        set({ selectedLayerId: id });
      },

      moveLayerOrder: (id, direction) => {
        set((state) => {
          const index = state.layers.findIndex((item) => item.id === id);
          const target = index + direction;
          if (index < 0 || target < 0 || target >= state.layers.length) return state;
          const layers = [...state.layers];
          const [moved] = layers.splice(index, 1);
          if (!moved) return state;
          layers.splice(target, 0, moved);
          return {
            layers,
            ...appendHistory({ ...state, layers }, `调整图层顺序：${moved.name}`),
          };
        });
      },

      reorderLayer: (draggedId, beforeId) => {
        set((state) => {
          const dragged = state.layers.find((item) => item.id === draggedId);
          if (!dragged || draggedId === beforeId) return state;
          const rest = state.layers.filter((item) => item.id !== draggedId);
          const insertAt = beforeId
            ? rest.findIndex((item) => item.id === beforeId)
            : -1;
          if (insertAt >= 0) {
            rest.splice(insertAt, 0, dragged);
          } else {
            rest.push(dragged);
          }
          return {
            layers: rest,
            ...appendHistory({ ...state, layers: rest }, `调整图层顺序：${dragged.name}`),
          };
        });
      },

      jumpHistory: (index) => {
        set((state) => {
          const entry = state.layerHistory[index];
          if (!entry) return state;
          return {
            layers: cloneLayers(entry.layers),
            selectedLayerId: entry.selectedId,
            historyIndex: index,
            layerError: null,
          };
        });
      },

      undoHistory: () => {
        const { historyIndex } = get();
        if (historyIndex > 0) get().jumpHistory(historyIndex - 1);
      },

      redoHistory: () => {
        const state = get();
        if (state.historyIndex < state.layerHistory.length - 1) {
          state.jumpHistory(state.historyIndex + 1);
        }
      },

      applyLayers: async () => {
        const state = get();
        if (!state.imagePath) {
          set({ layerError: "请先导入图片" });
          return;
        }
        const sheet = state.layerSpace === "sheet";
        const basePath = sheet ? state.sheetBasePath : state.layerBasePath;
        if (!basePath) {
          set({
            layerError: sheet
              ? "六面图整图底图尚未就绪，请先打开图层视图或稍后重试"
              : "图层底图尚未就绪",
          });
          return;
        }
        if (!state.workDir) {
          set({ layerError: "工作目录尚未就绪，请稍后重试" });
          return;
        }
        if (state.layerBusy) return;

        const taskId = createTaskId("layers");
        set({
          layerBusy: true,
          layerError: null,
          task: runningTask("layers", taskId, "正在合成图层并生成天空…"),
        });
        try {
          let resultPath = basePath;
          if (state.layers.length > 0) {
            const composed = await requestResult<ComposeLayersInfo>(
              "layers_compose",
              {
                base: basePath,
                output_dir: state.workDir,
                layers: state.layers.map(toLayerPayload),
              },
              { taskId },
            );
            await allowAssetPath(composed.path);
            resultPath = composed.path;
          }

          await get().importPath(resultPath, {
            adjusted: true,
            keepLayers: true,
            ...(sheet ? { kindOverride: "plain" as ImageKindValue } : {}),
          });
          if (get().imagePath !== resultPath) {
            throw new Error("合成结果导入失败");
          }

          set((current) => {
            const appliedLayers = cloneLayers(current.layers);
            const history = appendHistory(current, "已生成天空", true);
            return {
              appliedLayers,
              layerBusy: false,
              layerError: null,
              ...history,
              lastAction: "图层已应用，正在生成天空预览…",
            };
          });
          await get().convertImage({ preserveSheetBase: sheet });
        } catch (error) {
          set({
            layerBusy: false,
            layerError: `图层合成失败：${errorMessage(error)}`,
            task: taskError("layers", `图层合成失败：${errorMessage(error)}`),
          });
        }
      },

      prepareSheetBase: async (force?: boolean) => {
        const state = get();
        if (state.layerBusy) return;
        if (!force && state.sheetBasePath && state.sheetBaseUrl) return;
        const convert = state.convert;
        if (!convert?.sky_path) {
          set({ layerError: "尚未生成六面图，请先点击「转换预览」" });
          return;
        }
        if (!state.workDir) {
          set({ layerError: "工作目录尚未就绪，请稍后重试" });
          return;
        }
        const taskId = createTaskId("layers");
        set({ layerBusy: true, layerError: null });
        try {
          const result = await requestResult<AdjustInfo>(
            "adjust_image",
            {
              path: convert.sky_path,
              output: `${state.workDir}\\layers\\sheet-base.png`,
              mode: "stretch",
              target_width: convert.texture_width,
              target_height: convert.texture_height,
            },
            { taskId },
          );
          await allowAssetPath(result.output);
          const url = await toAssetUrl(result.output);
          set({ sheetBasePath: result.output, sheetBaseUrl: url, layerBusy: false });
        } catch (error) {
          set({
            layerBusy: false,
            layerError: `准备六面图整图失败：${errorMessage(error)}`,
          });
        }
      },

      setLayerSpace: async (space) => {
        const state = get();
        if (space === "panorama") {
          if (isLayerDirty(state)) {
            set({
              layerError: "存在未应用的图层修改，请先点击「确定」或「放弃修改」后再切换底图",
            });
            return;
          }
          if (state.layerSpace === "panorama") return;
          set({ layerSpace: "panorama", layerError: null });
          return;
        }
        if (state.layerSpace === "sheet" && state.sheetBasePath && state.sheetBaseUrl) return;
        if (!state.convert?.sky_path) {
          set({ layerError: "六面图整图尚未生成，请先点击「转换预览」" });
          return;
        }
        if (isLayerDirty(state)) {
          set({
            layerError: "存在未应用的图层修改，请先点击「确定」或「放弃修改」后再切换底图",
          });
          return;
        }
        set({ layerSpace: "sheet", layerError: null });
        await get().prepareSheetBase(true);
      },

      discardDraft: () => {
        set((state) => {
          for (let index = state.historyIndex; index >= 0; index -= 1) {
            const entry = state.layerHistory[index];
            if (entry?.applied) {
              return {
                layers: cloneLayers(entry.layers),
                selectedLayerId: entry.selectedId,
                historyIndex: index,
                layerError: null,
                lastAction: "已放弃未应用的图层修改",
              };
            }
          }
          const base = state.layerHistory[0];
          if (base) {
            return {
              layers: [],
              selectedLayerId: null,
              historyIndex: 0,
              layerError: null,
              lastAction: "已还原到原始画面",
            };
          }
          return {
            layers: cloneLayers(state.appliedLayers),
            selectedLayerId: null,
            layerError: null,
            lastAction: "已放弃未应用的图层修改",
          };
        });
      },

      clearLayerError: () => {
        set({ layerError: null });
      },

      setKind: (kind) => set({ kind }),
      setFaceSize: (faceSize) => set({ faceSize }),
      setSky: (patch) => set((state) => ({ sky: { ...state.sky, ...patch } })),
      setPack: (patch) => set((state) => ({ pack: { ...state.pack, ...patch } })),
      setLayout: (layout) => set({ layout }),
      togglePanel: (panel) =>
        set((state) => ({
          visible: { ...state.visible, [panel]: !state.visible[panel] },
        })),

      applyProgress: (taskId, stage, progress, message) => {
        set((state) => {
          if (state.task.status !== "running" || state.task.taskId !== taskId) {
            return state;
          }
          return {
            task: {
              ...state.task,
              stage,
              progress: Math.max(state.task.progress, progress),
              message,
            },
          };
        });
      },
    }),
    {
      name: "mcsky-workspace",
      partialize: (state) => ({
        kind: state.kind,
        faceSize: state.faceSize,
        sky: state.sky,
        pack: state.pack,
        layout: state.layout,
        visible: state.visible,
      }),
    },
  ),
);

export { packFormatFor, packFormatLabelFor };
