import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConvertInfo, InspectInfo, PackPlanInfo, TaskState } from "./types";
import { IDLE_TASK } from "./types";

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

const RUNNING: TaskState = {
  kind: "convert",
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
});
