import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdjustInfo,
  ComposeLayersInfo,
  ConvertInfo,
  InspectInfo,
  PackPlanInfo,
  RandomImageInfo,
  RecolorInfo,
  TaskState,
} from "./types";
import { IDLE_TASK, RANDOM_SOURCES, RECOLOR_PRESETS } from "./types";

const RECOLOR_PICK: RecolorInfo = {
  path: "C:\\work\\recolor\\recolor-pano-ff8a3c-auto.png",
  source: "C:\\img\\pano.png",
  color: "#FF8A3C",
  mode: "auto",
  width: 2048,
  height: 1024,
  bytes: 4096,
  changed: true,
};

const backendMock = vi.hoisted(() => ({
  allowAssetPath: vi.fn(() => Promise.resolve(undefined)),
  cancelTask: vi.fn(() => Promise.resolve(undefined)),
  fetchHealth: vi.fn(() => Promise.resolve({ ok: true })),
  pickDirectory: vi.fn(() => Promise.resolve(null)),
  pickImageFile: vi.fn(() => Promise.resolve(null)),
  prepareWorkDir: vi.fn(() => Promise.resolve("C:\\work")),
  requestResult: vi.fn(),
  revealPath: vi.fn(() => Promise.resolve(undefined)),
  toAssetUrl: vi.fn((path: string) => `asset://${path}`),
}));

vi.mock("@/lib/backend", () => backendMock);

import { useWorkspaceStore } from "./store";

const INSPECT: InspectInfo = {
  path: "C:\\img\\pano.png",
  format: "PNG",
  width: 2048,
  height: 1024,
  aspect_ratio: 2,
  kind: "equirectangular",
  kind_label: "360° 全景图 (2:1)",
  confidence: 0.92,
  needs_user_choice: false,
  suggested_face_size: 1024,
  is_custom_sky: false,
  notes: [],
  reasons: [],
};

const CONVERT: ConvertInfo = {
  source: "C:\\img\\pano.png",
  output_dir: "C:\\work\\convert",
  kind: "equirectangular",
  kind_label: "360° 全景图 (2:1)",
  face_size: 1024,
  texture_width: 3072,
  texture_height: 2048,
  face_paths: {
    bottom: "C:\\work\\convert\\cubemap\\bottom.png",
    top: "C:\\work\\convert\\cubemap\\top.png",
  },
  sky_path: "C:\\work\\convert\\sky.png",
  seam_score: 99.5,
  seams: [],
  supersample: 2,
  notes: [],
};

const PLAN: PackPlanInfo = {
  pack_dir: "C:\\work\\output\\MySkyPack",
  zip_path: "C:\\work\\output\\MySkyPack.zip",
  pack_format: 15,
  face_size: 1024,
  texture_width: 3072,
  texture_height: 2048,
  estimated_zip_size: 640000,
  layout: "assets/minecraft/optifine/sky/world0",
  layout_label: "OptiFine 现代布局",
  zip_only: true,
  entries: [],
};

const RANDOM_PICK: RandomImageInfo = {
  path: "C:\\work\\random\\random-alcy-1.webp",
  source_id: "alcy",
  source_label: "t.alcy.cc · 栗次元",
  source_url: "https://t.alcy.cc/fj",
  category: "landscape",
  category_label: "风景",
  format: "WEBP",
  original_format: "WEBP",
  width: 1920,
  height: 1080,
  bytes: 512000,
  content_type: "image/webp",
  converted: false,
};

const RUNNING: TaskState = {  kind: "convert",
  taskId: "convert-test-1",
  status: "running",
  stage: "convert",
  progress: 10,
  message: "转换中",
  error: null,
};

function resetStore(): void {
  useWorkspaceStore.setState({
    initialized: true,
    initError: null,
    workDir: "C:\\work",
    imagePath: null,
    imageUrl: null,
    imageLoading: false,
    inspect: null,
    kind: "auto",
    faceSize: 1024,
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
}

beforeEach(() => {
  vi.clearAllMocks();
  backendMock.requestResult.mockImplementation((method: string) => {
    if (method === "inspect_image") return Promise.resolve(INSPECT);
    if (method === "convert_image") return Promise.resolve(CONVERT);
    if (method === "plan_pack") return Promise.resolve(PLAN);
    return Promise.reject(new Error(`unexpected method: ${method}`));
  });
  resetStore();
});

describe("workspace store", () => {
  it("导入图片后保存检查结果、自动识别类型并使用资源 URL", async () => {
    await useWorkspaceStore.getState().importPath("C:\\img\\pano.png");

    const state = useWorkspaceStore.getState();
    expect(backendMock.allowAssetPath).toHaveBeenCalledWith("C:\\img\\pano.png");
    expect(state.inspect?.width).toBe(2048);
    expect(state.kind).toBe("equirectangular");
    expect(state.imageUrl).toBe("asset://C:\\img\\pano.png");
    expect(state.originalPath).toBe("C:\\img\\pano.png");
    expect(state.adjusted).toBe(false);
  });

  it("拒绝不支持的扩展名且不调用后端", async () => {
    await useWorkspaceStore.getState().importPath("C:\\img\\note.txt");

    expect(backendMock.requestResult).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().task.status).toBe("error");
  });

  it("转换使用 snake_case 参数并带上 UI 生成的 task id", async () => {
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\pano.png",
      kind: "equirectangular",
      faceSize: 512,
    });

    await useWorkspaceStore.getState().convertImage();

    const call = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "convert_image",
    );
    expect(call).toBeDefined();
    const params = call?.[1] as Record<string, unknown>;
    expect(params).toMatchObject({
      path: "C:\\img\\pano.png",
      output_dir: "C:\\work\\convert",
      face_size: 512,
      kind: "equirectangular",
    });
    const options = call?.[2] as { taskId?: string };
    expect(options.taskId).toMatch(/^convert-/);

    const state = useWorkspaceStore.getState();
    expect(state.convert?.texture_width).toBe(3072);
    expect(state.task.status).toBe("success");
  });

  it("applyCrop 把选框转换为后端 box 与目标尺寸", async () => {
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "adjust_image")
        return Promise.resolve({
          source: "C:\\img\\pano.png",
          output: "C:\\work\\adjusted\\pano_crop.png",
          width: 2048,
          height: 1024,
          mode: "crop",
        });
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\pano.png",
      kind: "equirectangular",
      faceSize: 512,
    });

    await useWorkspaceStore.getState().applyCrop({
      x: 10,
      y: 20,
      width: 640,
      height: 320,
    });

    const call = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "adjust_image",
    );
    expect(call?.[1]).toMatchObject({
      path: "C:\\img\\pano.png",
      output: "C:\\work\\adjusted\\pano_crop.png",
      mode: "crop",
      box: [10, 20, 650, 340],
      target_width: 2048,
      target_height: 1024,
      allow_upscale: false,
    });
  });

  it("取消任务调用后端 cancelTask 并带上当前 task id", async () => {
    useWorkspaceStore.setState({ task: RUNNING });

    await useWorkspaceStore.getState().cancelTask();

    expect(backendMock.cancelTask).toHaveBeenCalledWith("convert-test-1");
    expect(useWorkspaceStore.getState().task.status).toBe("running");
  });

  it("applyProgress 只更新匹配的任务且进度单调", () => {
    useWorkspaceStore.setState({ task: RUNNING });

    useWorkspaceStore.getState().applyProgress("other-task", "convert", 50, "x");
    expect(useWorkspaceStore.getState().task.progress).toBe(10);

    useWorkspaceStore.getState().applyProgress("convert-test-1", "convert", 50, "处理中");
    expect(useWorkspaceStore.getState().task.progress).toBe(50);

    useWorkspaceStore.getState().applyProgress("convert-test-1", "convert", 30, "回退");
    expect(useWorkspaceStore.getState().task.progress).toBe(50);
  });

  it("随机出图使用当前图源并保留预览地址", async () => {
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "random_image_fetch") return Promise.resolve(RANDOM_PICK);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().openRandomImage();

    const call = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "random_image_fetch",
    );
    expect(call?.[1]).toMatchObject({
      source: RANDOM_SOURCES[0]?.url,
      category: "landscape",
      output_dir: "C:\\work\\random",
    });

    const state = useWorkspaceStore.getState().randomImage;
    expect(state.open).toBe(true);
    expect(state.loading).toBe(false);
    expect(state.pick?.path).toBe(RANDOM_PICK.path);
    expect(state.pickUrl).toBe(`asset://${RANDOM_PICK.path}`);
    // 下一次从下一个图源开始轮换
    expect(state.sourceIndex).toBe(1 % RANDOM_SOURCES.length);
  });

  it("随机出图逐个图源重试，全部失败才报错", async () => {
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "random_image_fetch") return Promise.reject(new Error("站点超时"));
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().openRandomImage();

    const calls = backendMock.requestResult.mock.calls.filter(
      ([method]) => method === "random_image_fetch",
    );
    expect(calls).toHaveLength(RANDOM_SOURCES.length);

    const state = useWorkspaceStore.getState().randomImage;
    expect(state.loading).toBe(false);
    expect(state.pick).toBeNull();
    expect(state.error).toContain("所有图源");
    expect(state.failures).toHaveLength(RANDOM_SOURCES.length);
  });

  it("「就这张」把随机图片交给导入流程并关闭对话框", async () => {
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "random_image_fetch") return Promise.resolve(RANDOM_PICK);
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().openRandomImage();
    useWorkspaceStore.getState().acceptRandomImage();
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });

    const state = useWorkspaceStore.getState();
    expect(state.randomImage.open).toBe(false);
    expect(state.randomImage.pick).toBeNull();
    expect(state.imagePath).toBe(RANDOM_PICK.path);
    expect(state.inspect?.width).toBe(2048);
  });

  it("关闭对话框不会导入任何图片", async () => {
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "random_image_fetch") return Promise.resolve(RANDOM_PICK);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().openRandomImage();
    useWorkspaceStore.getState().closeRandomImage();

    const state = useWorkspaceStore.getState();
    expect(state.randomImage.open).toBe(false);
    expect(state.imagePath).toBeNull();
  });

  it("切换类型会立刻按新类型重抽", async () => {
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "random_image_fetch") return Promise.resolve(RANDOM_PICK);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().openRandomImage();
    backendMock.requestResult.mockClear();

    await useWorkspaceStore.getState().setRandomCategory("anime");

    const call = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "random_image_fetch",
    );
    expect(call?.[1]).toMatchObject({ category: "anime" });
    expect(useWorkspaceStore.getState().randomImage.category).toBe("anime");
  });

  it("非法类型被忽略，不会发起请求", async () => {
    const before = useWorkspaceStore.getState().randomImage.category;
    backendMock.requestResult.mockClear();
    await useWorkspaceStore.getState().setRandomCategory("火星");
    expect(useWorkspaceStore.getState().randomImage.category).toBe(before);
    expect(backendMock.requestResult).not.toHaveBeenCalled();
  });

  it("没有导入图片时换色只给提示，不请求后端", async () => {
    useWorkspaceStore.setState({ imagePath: null, workDir: "C:\\work" });
    backendMock.requestResult.mockClear();

    await useWorkspaceStore.getState().openRecolor();

    expect(useWorkspaceStore.getState().task.error).toContain("请先导入图片");
    expect(useWorkspaceStore.getState().recolor.open).toBe(false);
    expect(backendMock.requestResult).not.toHaveBeenCalled();
  });

  it("换色只生成预览，不替换当前图片；点击确定后才应用", async () => {
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\pano.png",
      originalPath: "C:\\img\\pano.png",
      workDir: "C:\\work",
    });
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "recolor_image") return Promise.resolve(RECOLOR_PICK);
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().openRecolor();

    const call = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "recolor_image",
    );
    expect(call?.[1]).toMatchObject({
      source: "C:\\img\\pano.png",
      output_dir: "C:\\work",
      color: RECOLOR_PRESETS[0]?.color,
      mode: "auto",
      strength: 1,
    });

    let state = useWorkspaceStore.getState();
    expect(state.recolor.open).toBe(true);
    expect(state.recolor.preview?.path).toBe(RECOLOR_PICK.path);
    expect(state.recolor.previewUrl).toBe(`asset://${RECOLOR_PICK.path}`);
    // 预览阶段不改动当前工作图，用户的图层与历史仍然保留
    expect(state.imagePath).toBe("C:\\img\\pano.png");
    expect(state.originalPath).toBe("C:\\img\\pano.png");
    expect(state.adjusted).toBe(false);

    await useWorkspaceStore.getState().applyRecolor();
    state = useWorkspaceStore.getState();
    expect(state.imagePath).toBe(RECOLOR_PICK.path);
    expect(state.originalPath).toBe("C:\\img\\pano.png");
    expect(state.adjusted).toBe(true);
    expect(state.recolor.open).toBe(false);
  });

  it("换色参数变化后防抖一次，并从原图重算", async () => {
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\pano.png",
      originalPath: "C:\\img\\pano.png",
      workDir: "C:\\work",
    });
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "recolor_image") return Promise.resolve(RECOLOR_PICK);
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });
    await useWorkspaceStore.getState().openRecolor();
    backendMock.requestResult.mockClear();

    vi.useFakeTimers();
    try {
      useWorkspaceStore.getState().setRecolorParams({ color: "#7BE0C0", mode: "duo" });
      useWorkspaceStore.getState().setRecolorParams({ strength: 0.5 });
      expect(backendMock.requestResult).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(260);
    } finally {
      vi.useRealTimers();
    }

    const calls = backendMock.requestResult.mock.calls.filter(
      ([method]) => method === "recolor_image",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toMatchObject({
      source: "C:\\img\\pano.png",
      color: "#7BE0C0",
      mode: "duo",
      strength: 0.5,
    });
  });

  it("还原原色回到换色前的图片", async () => {
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\pano.png",
      originalPath: "C:\\img\\pano.png",
      workDir: "C:\\work",
    });
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "recolor_image") return Promise.resolve(RECOLOR_PICK);
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });
    await useWorkspaceStore.getState().openRecolor();

    await useWorkspaceStore.getState().resetRecolor();

    const state = useWorkspaceStore.getState();
    expect(state.imagePath).toBe("C:\\img\\pano.png");
    expect(state.recolor.preview).toBeNull();
    expect(state.adjusted).toBe(false);
  });
});

describe("workspace store · layers", () => {
  const LAYER: ComposeLayersInfo = {
    path: "C:\\work\\layers\\composed-abc123.png",
    base: "C:\\img\\pano.png",
    width: 2048,
    height: 1024,
    layer_count: 1,
    bytes: 8192,
  };

  async function setupPanorama(): Promise<void> {
    await useWorkspaceStore.getState().importPath("C:\\img\\pano.png");
  }

  async function addTestLayer(): Promise<void> {
    await useWorkspaceStore.getState().addLayerPath("C:\\img\\cloud.png");
  }

  it("添加图层记录历史并选中新图层；历史从「原始画面」开始", async () => {
    await setupPanorama();
    await addTestLayer();

    const state = useWorkspaceStore.getState();
    expect(state.layers).toHaveLength(1);
    expect(state.layers[0]).toMatchObject({
      name: "cloud.png",
      blend: "normal",
      lon: 180,
      lat: 0,
      widthDeg: 60,
      visible: true,
    });
    expect(state.layers[0]?.aspect).toBe(2);
    expect(state.selectedLayerId).toBe(state.layers[0]?.id);
    expect(state.layerHistory.map((entry) => entry.label)).toEqual([
      "原始画面",
      "添加图层：cloud.png",
    ]);
    expect(state.historyIndex).toBe(1);
  });

  it("非全景图不允许添加图层", async () => {
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\pano.png",
      kind: "cubemap",
      inspect: { ...INSPECT, kind: "cubemap", kind_label: "立方体贴图 (3:2)" },
    });
    await addTestLayer();

    const state = useWorkspaceStore.getState();
    expect(state.layers).toHaveLength(0);
    expect(state.layerError).toContain("图层仅支持 360° 全景图");
  });

  it("历史回溯与重做恢复图层快照", async () => {
    await setupPanorama();
    await addTestLayer();
    const id = useWorkspaceStore.getState().layers[0]?.id ?? "";
    useWorkspaceStore.getState().updateLayer(id, { lon: 90 });
    useWorkspaceStore.getState().commitLayerChange("移动图层");

    expect(useWorkspaceStore.getState().layers[0]?.lon).toBe(90);
    useWorkspaceStore.getState().undoHistory();
    expect(useWorkspaceStore.getState().layers[0]?.lon).toBe(180);
    expect(useWorkspaceStore.getState().historyIndex).toBe(1);

    useWorkspaceStore.getState().redoHistory();
    expect(useWorkspaceStore.getState().layers[0]?.lon).toBe(90);
  });

  it("存在未应用修改时拦截转换与打包", async () => {
    await setupPanorama();
    await addTestLayer();
    useWorkspaceStore.getState().updateLayer(
      useWorkspaceStore.getState().layers[0]?.id ?? "",
      { opacity: 0.5 },
    );

    await useWorkspaceStore.getState().convertImage();
    expect(useWorkspaceStore.getState().task.error).toContain("请先在图层编辑区点击「确定」");

    await useWorkspaceStore.getState().buildPack();
    expect(useWorkspaceStore.getState().task.error).toContain("请先在图层编辑区点击「确定」");
    expect(
      backendMock.requestResult.mock.calls.some(([method]) => method === "convert_image"),
    ).toBe(false);
  });

  it("applyLayers 调用 layers_compose、内部导入并刷新转换", async () => {
    await setupPanorama();
    await addTestLayer();
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "layers_compose") return Promise.resolve(LAYER);
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      if (method === "convert_image") return Promise.resolve(CONVERT);
      if (method === "plan_pack") return Promise.resolve(PLAN);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });

    await useWorkspaceStore.getState().applyLayers();

    const composeCall = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "layers_compose",
    );
    expect(composeCall).toBeDefined();
    expect(composeCall?.[1]).toMatchObject({
      base: "C:\\img\\pano.png",
      output_dir: "C:\\work",
    });
    const params = composeCall?.[1] as { layers?: Array<Record<string, unknown>> };
    expect(params.layers?.[0]).toMatchObject({
      path: "C:\\img\\cloud.png",
      blend: "normal",
      lon: 180,
      lat: 0,
      width_deg: 60,
      rotation: 0,
    });

    const state = useWorkspaceStore.getState();
    expect(state.imagePath).toBe(LAYER.path);
    expect(state.layers).toHaveLength(1);
    expect(state.appliedLayers).toHaveLength(1);
    expect(state.layerHistory.at(-1)).toMatchObject({ label: "已生成天空", applied: true });
    expect(state.convert?.texture_width).toBe(3072);
    expect(state.layerError).toBeNull();
  });

  it("有图层时 requestImport 挂起并等待用户确认", async () => {
    await setupPanorama();
    await addTestLayer();
    backendMock.requestResult.mockClear();

    useWorkspaceStore.getState().requestImport("C:\\img\\other.png");
    expect(useWorkspaceStore.getState().pendingImport).toMatchObject({
      action: "import",
      path: "C:\\img\\other.png",
    });

    useWorkspaceStore.getState().cancelPendingImport();
    expect(useWorkspaceStore.getState().pendingImport).toBeNull();
    expect(useWorkspaceStore.getState().imagePath).toBe("C:\\img\\pano.png");
  });

  it("确认后导入新图并清空图层与历史", async () => {
    await setupPanorama();
    await addTestLayer();

    useWorkspaceStore.getState().requestImport("C:\\img\\other.png");
    await useWorkspaceStore.getState().confirmPendingImport();

    const state = useWorkspaceStore.getState();
    expect(state.imagePath).toBe("C:\\img\\other.png");
    expect(state.layers).toHaveLength(0);
    expect(state.layerHistory).toHaveLength(0);
    expect(state.layerBasePath).toBe("C:\\img\\other.png");
  });

  it("无图层时 requestImport 直接导入", async () => {
    await setupPanorama();
    useWorkspaceStore.getState().requestImport("C:\\img\\other.png");
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(useWorkspaceStore.getState().pendingImport).toBeNull();
    expect(useWorkspaceStore.getState().imagePath).toBe("C:\\img\\other.png");
  });

  it("切换到六面图整图前需要先生成六面图", async () => {
    await setupPanorama();
    await useWorkspaceStore.getState().setLayerSpace("sheet");
    const state = useWorkspaceStore.getState();
    expect(state.layerSpace).toBe("panorama");
    expect(state.layerError).toContain("六面图整图尚未生成");
  });

  it("切换到六面图整图会快照生成后的 sky 贴图作为底图", async () => {
    const ADJUST: AdjustInfo = {
      source: CONVERT.sky_path ?? "",
      output: "C:\\work\\layers\\sheet-base.png",
      width: 3072,
      height: 2048,
      mode: "stretch",
    };
    await setupPanorama();
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "convert_image") return Promise.resolve(CONVERT);
      if (method === "plan_pack") return Promise.resolve(PLAN);
      if (method === "adjust_image") return Promise.resolve(ADJUST);
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });
    await useWorkspaceStore.getState().convertImage();

    await useWorkspaceStore.getState().setLayerSpace("sheet");

    const adjustCall = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "adjust_image",
    );
    expect(adjustCall?.[1]).toMatchObject({
      path: "C:\\work\\convert\\sky.png",
      output: "C:\\work\\layers\\sheet-base.png",
      mode: "stretch",
      target_width: 3072,
      target_height: 2048,
    });
    const state = useWorkspaceStore.getState();
    expect(state.layerSpace).toBe("sheet");
    expect(state.sheetBasePath).toBe(ADJUST.output);
    expect(state.sheetBaseUrl).toBe(`asset://${ADJUST.output}`);
    expect(state.layerError).toBeNull();
  });

  it("整图模式下 applyLayers 以 sheet 快照为底图并用 plain 重新生成六面", async () => {
    const SHEET_BASE = "C:\\work\\layers\\sheet-base.png";
    const LAYER_ON_SHEET: ComposeLayersInfo = { ...LAYER, base: SHEET_BASE, width: 3072, height: 2048 };
    const ADJUST: AdjustInfo = {
      source: CONVERT.sky_path ?? "",
      output: SHEET_BASE,
      width: 3072,
      height: 2048,
      mode: "stretch",
    };
    await setupPanorama();
    backendMock.requestResult.mockImplementation((method: string) => {
      if (method === "inspect_image") return Promise.resolve(INSPECT);
      if (method === "convert_image") return Promise.resolve(CONVERT);
      if (method === "plan_pack") return Promise.resolve(PLAN);
      if (method === "adjust_image") return Promise.resolve(ADJUST);
      if (method === "layers_compose") return Promise.resolve(LAYER_ON_SHEET);
      return Promise.reject(new Error(`unexpected method: ${method}`));
    });
    await useWorkspaceStore.getState().convertImage();
    await useWorkspaceStore.getState().setLayerSpace("sheet");
    await addTestLayer();
    const layerId = useWorkspaceStore.getState().layers[0]?.id ?? "";
    useWorkspaceStore.getState().updateLayer(layerId, { opacity: 0.6 });
    useWorkspaceStore.getState().commitLayerChange("图层不透明度");

    await useWorkspaceStore.getState().applyLayers();

    const composeCall = backendMock.requestResult.mock.calls.find(
      ([method]) => method === "layers_compose",
    );
    expect(composeCall?.[1]).toMatchObject({ base: SHEET_BASE });
    const convertCalls = backendMock.requestResult.mock.calls.filter(
      ([method]) => method === "convert_image",
    );
    const lastConvert = convertCalls.at(-1)?.[1] as { kind?: string; path?: string };
    expect(lastConvert).toMatchObject({ kind: "plain", path: LAYER_ON_SHEET.path });

    const state = useWorkspaceStore.getState();
    expect(state.layerSpace).toBe("sheet");
    expect(state.sheetBasePath).toBe(SHEET_BASE);
    expect(state.appliedLayers).toHaveLength(1);
    expect(state.layerError).toBeNull();
  });
});
