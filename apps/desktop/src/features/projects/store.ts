import { create } from "zustand";

import { useWorkspaceStore } from "@/features/workspace/store";
import type { WorkspaceSnapshot } from "@/features/workspace/types";
import { allowAssetPath, isTauriRuntime, pickDirectory, toAssetUrl } from "@/lib/backend";
import {
  projectDelete,
  projectDuplicate,
  projectGet,
  projectList,
  projectPurge,
  projectRestore,
  projectRootGet,
  projectRootSet,
  projectSave,
  projectTrashEmpty,
  projectTrashList,
  type ProjectSummary,
  type TrashSummary,
} from "@/lib/desktop";

export interface ProjectCard extends ProjectSummary {
  coverUrl: string | null;
}

export interface TrashCard extends TrashSummary {
  coverUrl: string | null;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "发生未知错误";
}

async function hydrateProject(item: ProjectSummary): Promise<ProjectCard> {
  let coverUrl: string | null = null;
  if (item.coverPath) {
    try {
      await allowAssetPath(item.coverPath);
      coverUrl = await toAssetUrl(item.coverPath);
    } catch {
      coverUrl = null;
    }
  }
  return { ...item, coverUrl };
}

async function hydrateTrash(item: TrashSummary): Promise<TrashCard> {
  let coverUrl: string | null = null;
  if (item.coverPath) {
    try {
      await allowAssetPath(item.coverPath);
      coverUrl = await toAssetUrl(item.coverPath);
    } catch {
      coverUrl = null;
    }
  }
  return { ...item, coverUrl };
}

/** 参与保存快照的工作区字段；其它运行态（进度、提示、后端句柄）变化不算项目改动。 */
const TRACKED_WORKSPACE_KEYS = [
  "imagePath",
  "originalPath",
  "layerBasePath",
  "sheetBasePath",
  "layers",
  "appliedLayers",
  "selectedLayerId",
  "layerHistory",
  "historyIndex",
  "layerSpace",
  "kind",
  "faceSize",
  "sky",
  "pack",
  "adjusted",
] as const;

/** 会产生离散用户事件的状态字段：异步结果或开关/下拉切换，变化后可直接触发自动保存。 */
const EVENT_TRIGGER_KEYS = [
  "imagePath",
  "originalPath",
  "layerBasePath",
  "sheetBasePath",
  "appliedLayers",
  "layerSpace",
  "kind",
  "faceSize",
  "adjusted",
] as const;

/** 历史记录（撤销/重做栈）字段：用户完成一次编辑步骤后才变化，是图层/参数提交的天然保存点。 */
const HISTORY_TRIGGER_KEYS = ["layerHistory", "historyIndex"] as const;

let baselineSignature: string | null = null;
let suppressTracking = false;
let autoSaveQueued = false;
let saveChain: Promise<boolean> = Promise.resolve(true);

function snapshotSignature(snapshot: WorkspaceSnapshot): string {
  // 状态栏文案（lastAction）不参与脏检查，避免“打开目录失败”等提示触发自动保存。
  return JSON.stringify({ ...snapshot, lastAction: null });
}

function liveWorkspaceSignature(): string {
  return snapshotSignature(useWorkspaceStore.getState().exportSnapshot());
}

/**
 * 事件驱动的自动保存调度：不再用定时器轮询/防抖，只在真实用户事件或历史记录更新时触发。
 * 用微任务合并同一次事件里的多条状态更新，避免重复保存。
 */
export function requestAutoSave(): void {
  if (autoSaveQueued) return;
  const projects = useProjectsStore.getState();
  if (!projects.currentId || baselineSignature === null || !projects.dirty) return;
  autoSaveQueued = true;
  queueMicrotask(() => {
    autoSaveQueued = false;
    const current = useProjectsStore.getState();
    if (!current.currentId || baselineSignature === null || !current.dirty) return;
    void current.saveProject({ silent: true });
  });
}

/** 监听 UI 提交事件（点击、change、失焦），补齐不写历史记录的普通设置项自动保存。 */
export function bindAutoSaveEvents(): () => void {
  const onCommit = (): void => {
    requestAutoSave();
  };
  window.addEventListener("click", onCommit);
  window.addEventListener("change", onCommit);
  window.addEventListener("focusout", onCommit);
  return () => {
    window.removeEventListener("click", onCommit);
    window.removeEventListener("change", onCommit);
    window.removeEventListener("focusout", onCommit);
  };
}

function resetProjectBaseline(): void {
  baselineSignature = liveWorkspaceSignature();
  useProjectsStore.setState({ dirty: false });
}

async function performSave(silent: boolean): Promise<boolean> {
  if (!isTauriRuntime()) {
    useProjectsStore.setState({
      saveStatus: "error",
      saveMessage: "浏览器预览模式无法保存到本地项目库",
    });
    return false;
  }
  if (silent && !useProjectsStore.getState().dirty) return true;

  const snapshot = useWorkspaceStore.getState().exportSnapshot();
  const savedSignature = snapshotSignature(snapshot);
  const { currentId, currentName, currentRatio } = useProjectsStore.getState();
  useProjectsStore.setState({
    saveStatus: "saving",
    saveMessage: silent ? null : "正在保存项目…",
  });
  try {
    const summary = await projectSave({
      id: currentId,
      name: currentName,
      ratio: currentRatio,
      coverSource: snapshot.imagePath ?? snapshot.originalPath,
      state: snapshot,
    });
    baselineSignature = savedSignature;
    const dirty = useProjectsStore.getState().hasUnsavedChanges();
    useProjectsStore.setState({
      currentId: summary.id,
      currentName: summary.name,
      currentRatio: summary.ratio,
      saveStatus: "saved",
      saveMessage: silent ? null : `已保存「${summary.name}」`,
      dirty,
    });
    if (!silent) await useProjectsStore.getState().refresh();
    if (dirty) requestAutoSave();
    return true;
  } catch (error) {
    useProjectsStore.setState({ saveStatus: "error", saveMessage: messageOf(error) });
    return false;
  }
}

interface ProjectsState {
  initialized: boolean;
  loading: boolean;
  error: string | null;

  root: string | null;
  projects: ProjectCard[];
  trash: TrashCard[];

  /** 当前编辑器对应的本地项目；新建未保存的草稿为 null。 */
  currentId: string | null;
  currentName: string;
  currentRatio: string;

  saveStatus: "idle" | "saving" | "saved" | "error";
  saveMessage: string | null;
  /** 当前工作区是否存在尚未写入本地项目的改动（由工作区改动实时维护）。 */
  dirty: boolean;

  initialize: () => Promise<void>;
  refresh: () => Promise<void>;
  refreshTrash: () => Promise<void>;
  pickRoot: () => Promise<void>;
  createNew: (name: string, ratio: string) => Promise<void>;
  openProject: (id: string) => Promise<void>;
  hasUnsavedChanges: () => boolean;
  saveProject: (options?: { silent?: boolean }) => Promise<boolean>;
  deleteProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  restoreTrash: (trashName: string) => Promise<void>;
  purgeTrash: (trashName: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  clearSaveMessage: () => void;
}

export const useProjectsStore = create<ProjectsState>()((set, get) => ({
  initialized: false,
  loading: false,
  error: null,

  root: null,
  projects: [],
  trash: [],

  currentId: null,
  currentName: "未命名项目",
  currentRatio: "2:1",

  saveStatus: "idle",
  saveMessage: null,
  dirty: false,

  initialize: async () => {
    if (get().initialized) return;
    set({ initialized: true });
    if (!isTauriRuntime()) {
      set({ error: null, loading: false });
      return;
    }
    await get().refresh();
    await get().refreshTrash();
  },

  refresh: async () => {
    if (!isTauriRuntime()) {
      set({ projects: [] });
      return;
    }
    set({ loading: true, error: null });
    try {
      const [root, list] = await Promise.all([
        projectRootGet(),
        projectList(),
      ]);
      const projects = await Promise.all(list.map(hydrateProject));
      set({ root, projects, loading: false });
    } catch (error) {
      set({ loading: false, error: messageOf(error) });
    }
  },

  refreshTrash: async () => {
    if (!isTauriRuntime()) {
      set({ trash: [] });
      return;
    }
    try {
      const list = await projectTrashList();
      const trash = await Promise.all(list.map(hydrateTrash));
      set({ trash });
    } catch {
      // 回收站读取失败不阻塞项目库主列表。
    }
  },

  pickRoot: async () => {
    try {
      const selected = await pickDirectory("选择项目库保存位置");
      if (!selected) return;
      const root = await projectRootSet(selected);
      set({ root });
      await get().refresh();
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  createNew: async (name, ratio) => {
    suppressTracking = true;
    try {
      await useWorkspaceStore.getState().initialize();
      useWorkspaceStore.getState().newProjectSession();
      set({
        currentId: null,
        currentName: name.trim() || "未命名项目",
        currentRatio: ratio || "2:1",
        saveStatus: "idle",
        saveMessage: null,
      });
    } finally {
      suppressTracking = false;
    }
    resetProjectBaseline();
  },

  openProject: async (id) => {
    set({ loading: true, error: null, saveMessage: null, saveStatus: "idle" });
    suppressTracking = true;
    try {
      await useWorkspaceStore.getState().initialize();
      const doc = await projectGet(id);
      await useWorkspaceStore.getState().loadSnapshot(doc.state);
      set({
        loading: false,
        currentId: doc.id,
        currentName: doc.name,
        currentRatio: doc.ratio,
      });
      resetProjectBaseline();
    } catch (error) {
      set({ loading: false, error: messageOf(error) });
      throw error;
    } finally {
      suppressTracking = false;
    }
  },

  hasUnsavedChanges: () => {
    if (baselineSignature === null) return false;
    return liveWorkspaceSignature() !== baselineSignature;
  },

  saveProject: (options) => {
    const silent = options?.silent === true;
    const run = (): Promise<boolean> => performSave(silent);
    const next = saveChain.then(run, run);
    saveChain = next.then(
      () => true,
      () => false,
    );
    return next;
  },

  deleteProject: async (id) => {
    try {
      await projectDelete(id);
      if (get().currentId === id) {
        baselineSignature = null;
        set({ currentId: null, dirty: false });
      }
      await get().refresh();
      await get().refreshTrash();
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  duplicateProject: async (id) => {
    try {
      await projectDuplicate(id);
      await get().refresh();
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  restoreTrash: async (trashName) => {
    try {
      await projectRestore(trashName);
      await get().refresh();
      await get().refreshTrash();
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  purgeTrash: async (trashName) => {
    try {
      await projectPurge(trashName);
      await get().refreshTrash();
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  emptyTrash: async () => {
    try {
      await projectTrashEmpty();
      set({ trash: [] });
    } catch (error) {
      set({ error: messageOf(error) });
    }
  },

  clearSaveMessage: () => {
    set({ saveMessage: null });
  },
}));

// 工作区任何会进入项目快照的改动都会实时标记为“未保存”；项目已保存到本地后，
// 不再使用定时器轮询：历史记录更新（图层操作提交/撤销/重做）或离散用户事件触发自动保存。
useWorkspaceStore.subscribe((state, previous) => {
  if (suppressTracking) return;
  const changed = TRACKED_WORKSPACE_KEYS.some((key) => state[key] !== previous[key]);
  if (!changed) return;
  const projects = useProjectsStore.getState();
  if (!projects.dirty) useProjectsStore.setState({ dirty: true });
  const historyChanged = HISTORY_TRIGGER_KEYS.some(
    (key) => state[key] !== previous[key],
  );
  const eventChanged = EVENT_TRIGGER_KEYS.some(
    (key) => state[key] !== previous[key],
  );
  if (historyChanged || eventChanged) requestAutoSave();
});
