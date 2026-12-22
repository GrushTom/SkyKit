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
import type { LayerHistoryEntry, LayerSpec } from "@/features/workspace/types";

import { bindAutoSaveEvents, useProjectsStore } from "./store";

const SUMMARY = {
  id: "project-1",
  name: "我的天空",
  ratio: "2:1",
  createdAt: 1,
  updatedAt: 2,
  coverPath: null,
};

function layerEntry(): LayerSpec {
  return {
    id: "layer-1",
    kind: "image",
    name: "云",
    path: "C:\\img\\cloud.png",
    imageUrl: "asset://cloud",
    aspect: 1.5,
    visible: true,
    opacity: 1,
    blend: "normal",
    lon: 180,
    lat: 0,
    widthDeg: 90,
    rotation: 0,
    flipH: false,
    flipV: false,
    edge: {
      strokePx: 0,
      strokeColor: "#000000",
      erodePx: 0,
      blurPx: 0,
      decontaminate: true,
      darken: 0,
    },
  };
}

function historyEntry(): LayerHistoryEntry {
  return {
    id: "h-1",
    label: "移动图层",
    time: 1,
    layers: [layerEntry()],
    selectedId: "layer-1",
    applied: false,
  };
}

/** 刷新微任务与串行保存链，等待事件驱动的自动保存落盘。 */
async function flushAutoSave(): Promise<void> {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
}

beforeEach(async () => {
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
  vi.clearAllMocks();
});

describe("项目保存与自动保存", () => {
  it("未保存过的新项目只标记未保存，不触发自动保存", async () => {
    expect(useProjectsStore.getState().dirty).toBe(false);
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\before-save.png",
      layerHistory: [historyEntry()],
      historyIndex: 0,
    });
    expect(useProjectsStore.getState().dirty).toBe(true);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(true);

    await flushAutoSave();
    expect(desktopMock.projectSave).not.toHaveBeenCalled();
  });

  it("首次保存后：拖拽中的 layers 变化不保存，历史记录提交才触发自动保存", async () => {
    useWorkspaceStore.setState({ imagePath: "C:\\img\\first.png" });
    const saved = await useProjectsStore.getState().saveProject();
    expect(saved).toBe(true);
    expect(desktopMock.projectSave).toHaveBeenCalledTimes(1);
    expect(useProjectsStore.getState().currentId).toBe(SUMMARY.id);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(false);

    // 图层拖拽中间态只更新 layers，不应触发自动保存
    useWorkspaceStore.setState({ layers: [layerEntry()] });
    expect(useProjectsStore.getState().dirty).toBe(true);
    await flushAutoSave();
    expect(desktopMock.projectSave).toHaveBeenCalledTimes(1);

    // 提交一次编辑步骤：历史记录更新，触发自动保存
    const workspace = useWorkspaceStore.getState();
    useWorkspaceStore.setState({
      layerHistory: [...workspace.layerHistory, historyEntry()],
      historyIndex: workspace.layerHistory.length,
    });
    await flushAutoSave();

    expect(desktopMock.projectSave).toHaveBeenCalledTimes(2);
    expect(useProjectsStore.getState().hasUnsavedChanges()).toBe(false);
    expect(useProjectsStore.getState().dirty).toBe(false);
    expect(useProjectsStore.getState().saveMessage).toBeNull();
  });

  it("撤销/重做（仅 historyIndex 变化）触发自动保存", async () => {
    const entry = historyEntry();
    useWorkspaceStore.setState({
      imagePath: "C:\\img\\first.png",
      layerHistory: [entry, { ...entry, id: "h-2", label: "缩放图层" }],
      historyIndex: 1,
    });
    await useProjectsStore.getState().saveProject();
    expect(desktopMock.projectSave).toHaveBeenCalledTimes(1);

    useWorkspaceStore.setState({ historyIndex: 0 });
    await flushAutoSave();

    expect(desktopMock.projectSave).toHaveBeenCalledTimes(2);
    expect(useProjectsStore.getState().dirty).toBe(false);
  });

  it("导入等离散改动触发自动保存", async () => {
    useWorkspaceStore.setState({ imagePath: "C:\\img\\first.png" });
    await useProjectsStore.getState().saveProject();

    useWorkspaceStore.setState({ imagePath: "C:\\img\\second.png" });
    await flushAutoSave();

    expect(desktopMock.projectSave).toHaveBeenCalledTimes(2);
    expect(useProjectsStore.getState().dirty).toBe(false);
  });

  it("普通设置项在 UI 提交事件（change）后才自动保存", async () => {
    useWorkspaceStore.setState({ imagePath: "C:\\img\\first.png" });
    await useProjectsStore.getState().saveProject();

    const sky = useWorkspaceStore.getState().sky;
    useWorkspaceStore.setState({ sky: { ...sky, rotate: !sky.rotate } });
    await flushAutoSave();
    expect(desktopMock.projectSave).toHaveBeenCalledTimes(1);
    expect(useProjectsStore.getState().dirty).toBe(true);

    const dispose = bindAutoSaveEvents();
    window.dispatchEvent(new Event("change"));
    dispose();
    await flushAutoSave();

    expect(desktopMock.projectSave).toHaveBeenCalledTimes(2);
    expect(useProjectsStore.getState().dirty).toBe(false);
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
