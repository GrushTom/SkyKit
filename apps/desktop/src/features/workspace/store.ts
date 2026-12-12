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
  type AdjustInfo,
  type ConvertInfo,
  type CtsExportInfo,
  type FaceSize,
  type ImageKindValue,
  type InspectInfo,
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

  initialize: () => Promise<void>;
  importFromDialog: () => Promise<void>;
  importPath: (path: string, options?: { adjusted?: boolean }) => Promise<void>;
  openRandomImage: () => Promise<void>;
  closeRandomImage: () => void;
  setRandomCategory: (category: string) => Promise<void>;
  drawRandomImage: () => Promise<void>;
  acceptRandomImage: () => Promise<void>;
  openRecolor: () => Promise<void>;
  closeRecolor: () => void;
  setRecolorParams: (patch: {
    color?: string;
    mode?: RecolorModeValue;
    strength?: number;
  }) => void;
  previewRecolor: () => Promise<void>;
  resetRecolor: () => Promise<void>;
  clearImage: () => void;
  convertImage: () => Promise<void>;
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

      importPath: async (path: string, options?: { adjusted?: boolean }) => {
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
          const kind = detectedKind(inspect) ?? "auto";
          set({
            imagePath: path,
            imageUrl,
            inspect,
            kind,
            imageLoading: false,
            originalPath: options?.adjusted === true ? (get().originalPath ?? path) : path,
            adjusted: options?.adjusted === true,
            ctsExport: null,
            convert: null,
            skyUrl: null,
            faceUrls: {},
            plan: null,
            planError: null,
            build: null,
            lastAction: `已导入 ${String(inspect.width)}×${String(inspect.height)}（${inspect.kind_label}）`,
          });
        } catch (error) {
          set({
            imageLoading: false,
            task: taskError(null, `导入失败：${errorMessage(error)}`),
            lastAction: null,
          });
        }
      },

      importFromDialog: async () => {
        try {
          const path = await pickImageFile();
          if (path) await get().importPath(path);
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

      acceptRandomImage: async () => {
        const pick = get().randomImage.pick;
        if (!pick) return;
        set(() => ({ randomImage: { ...IDLE_RANDOM } }));
        await get().importPath(pick.path);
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
          // 直接把换色结果作为当前工作图：3D / 2D 预览立刻显示换色后的天空。
          await get().importPath(preview.path, { adjusted: true });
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
            lastAction: `已换色为 ${preview.color}（${preview.mode}）`,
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

      clearImage: () => {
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
        });
      },

      convertImage: async () => {
        const state = get();
        if (!state.imagePath) {
          set({ task: taskError("convert", "请先导入图片") });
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
          set({
            convert,
            skyUrl,
            faceUrls,
            task: taskSuccess(
              "convert",
              `转换完成：${String(convert.texture_width)}×${String(convert.texture_height)}，接缝 ${convert.seam_score.toFixed(1)}/100`,
            ),
            lastAction: "转换完成，右侧可预览六面与接缝",
          });
          void get().planPack();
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
