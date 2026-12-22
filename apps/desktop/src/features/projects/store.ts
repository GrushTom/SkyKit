import { create } from "zustand";

import { useWorkspaceStore } from "@/features/workspace/store";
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

  initialize: () => Promise<void>;
  refresh: () => Promise<void>;
  refreshTrash: () => Promise<void>;
  pickRoot: () => Promise<void>;
  createNew: (name: string, ratio: string) => Promise<void>;
  openProject: (id: string) => Promise<void>;
  saveProject: () => Promise<boolean>;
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
  currentRatio: "16:9",

  saveStatus: "idle",
  saveMessage: null,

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
    await useWorkspaceStore.getState().initialize();
    useWorkspaceStore.getState().newProjectSession();
    set({
      currentId: null,
      currentName: name.trim() || "未命名项目",
      currentRatio: ratio || "16:9",
      saveStatus: "idle",
      saveMessage: null,
    });
  },

  openProject: async (id) => {
    set({ loading: true, error: null, saveMessage: null, saveStatus: "idle" });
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
    } catch (error) {
      set({ loading: false, error: messageOf(error) });
      throw error;
    }
  },

  saveProject: async () => {
    if (!isTauriRuntime()) {
      set({
        saveStatus: "error",
        saveMessage: "浏览器预览模式无法保存到本地项目库",
      });
      return false;
    }
    const state = useWorkspaceStore.getState();
    set({ saveStatus: "saving", saveMessage: "正在保存项目…" });
    try {
      const snapshot = state.exportSnapshot();
      const summary = await projectSave({
        id: get().currentId,
        name: get().currentName,
        ratio: get().currentRatio,
        coverSource: snapshot.imagePath ?? snapshot.originalPath,
        state: snapshot,
      });
      set({
        currentId: summary.id,
        currentName: summary.name,
        currentRatio: summary.ratio,
        saveStatus: "saved",
        saveMessage: `已保存「${summary.name}」`,
      });
      await get().refresh();
      return true;
    } catch (error) {
      set({ saveStatus: "error", saveMessage: messageOf(error) });
      return false;
    }
  },

  deleteProject: async (id) => {
    try {
      await projectDelete(id);
      if (get().currentId === id) {
        set({ currentId: null });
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
