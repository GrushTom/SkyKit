import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const desktopMock = vi.hoisted(() => ({
  projectDelete: vi.fn(),
  projectDuplicate: vi.fn(),
  projectGet: vi.fn(),
  projectList: vi.fn(),
  projectPurge: vi.fn(),
  projectRestore: vi.fn(),
  projectRootGet: vi.fn(),
  projectRootSet: vi.fn(),
  projectSave: vi.fn(),
  projectTrashEmpty: vi.fn(),
  projectTrashList: vi.fn(),
}));

const backendMock = vi.hoisted(() => ({
  allowAssetPath: vi.fn(() => Promise.resolve(undefined)),
  cancelTask: vi.fn(() => Promise.resolve(undefined)),
  fetchHealth: vi.fn(() => Promise.resolve({ ok: true })),
  isTauriRuntime: () => true,
  pickDirectory: vi.fn(() => Promise.resolve(null)),
  pickImageFile: vi.fn(() => Promise.resolve(null)),
  prepareWorkDir: vi.fn(() => Promise.resolve("C:\\work")),
  requestResult: vi.fn(),
  revealPath: vi.fn(() => Promise.resolve(undefined)),
  toAssetUrl: vi.fn((path: string) => `asset://${path}`),
}));

vi.mock("@/lib/desktop", () => desktopMock);
vi.mock("@/lib/backend", () => backendMock);

import { useWorkspaceStore } from "@/features/workspace/store";

import { useProjectsStore } from "./store";

const SUMMARY = {
  id: "project-1",
  name: "我的天空",
  ratio: "2:1",
  createdAt: 1,
  updatedAt: 2,
  coverPath: null,
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  desktopMock.projectList.mockResolvedValue([]);
  desktopMock.projectRootGet.mockResolvedValue("C:\\projects");
  desktopMock.projectTrashList.mockResolvedValue([]);
  desktopMock.projectSave.mockResolvedValue(SUMMARY);
  useProjectsStore.setState({
    currentId: null,
    currentName: "未命名项目",
    currentRatio: "2:1",
    saveStatus: "idle",
    saveMessage: null,
    dirty: false,
    projects: [],
    trash: [],
  });
  await useProjectsStore.getState().createNew("我的天空", "2:1");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("项目保存与自动保存", () => {
  it("未保存过的新项目只标记未保存，不触发自动保存", async () => {
    expect(useProjectsStore.getState().dirty).toBe(false);
    useWorkspaceStore.setState({ imagePath: "C:\\img\\before-save.png" });
    expect(useProjectsStore.getState().dirty).toBe(true);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(true);

    await vi.advanceTimersByTimeAsync(5000);
    expect(desktopMock.projectSave).not.toHaveBeenCalled();
  });

  it("首次保存到本地后，后续改动自动保存并清除非脏状态", async () => {
    useWorkspaceStore.setState({ imagePath: "C:\\img\\first.png" });
    const saved = await useProjectsStore.getState().saveProject();

    expect(saved).toBe(true);
    expect(desktopMock.projectSave).toHaveBeenCalledTimes(1);
    expect(useProjectsStore.getState().currentId).toBe(SUMMARY.id);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(false);

    useWorkspaceStore.setState({ imagePath: "C:\\img\\second.png" });
    expect(useProjectsStore.getState().dirty).toBe(true);

    await vi.advanceTimersByTimeAsync(1300);
    await vi.advanceTimersByTimeAsync(0);

    expect(desktopMock.projectSave).toHaveBeenCalledTimes(2);
    expect(useProjectsStore.getState().currentId).toBe(SUMMARY.id);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(false);
    expect(useProjectsStore.getState().dirty).toBe(false);
    expect(useProjectsStore.getState().saveMessage).toBeNull();
  });

  it("新建项目重置未保存状态", async () => {
    useWorkspaceStore.setState({ imagePath: "C:\\img\\dirty.png" });
    expect(useProjectsStore.getState().dirty).toBe(true);

    await useProjectsStore.getState().createNew("新项目", "3:2");
    expect(useProjectsStore.getState().dirty).toBe(false);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(false);
    expect(useProjectsStore.getState().currentId).toBeNull();
  });
});
