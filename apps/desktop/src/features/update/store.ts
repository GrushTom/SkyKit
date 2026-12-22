import { create } from "zustand";

import {
  onUpdateProgress,
  updateCheck,
  updateDownload,
  updateInstall,
  type UpdateInfo,
  type UpdateProgress,
} from "@/lib/desktop";

export type UpdateMode = "auto" | "manual";

const MODE_KEY = "skykit-update-mode";

export function readUpdateMode(): UpdateMode {
  if (typeof window === "undefined") return "manual";
  try {
    return window.localStorage.getItem(MODE_KEY) === "auto" ? "auto" : "manual";
  } catch {
    return "manual";
  }
}

function writeUpdateMode(mode: UpdateMode): void {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // 存储不可用时仅本次会话生效。
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "发生未知错误";
}

interface UpdateState {
  open: boolean;
  mode: UpdateMode;

  checking: boolean;
  checked: boolean;
  info: UpdateInfo | null;
  error: string | null;

  downloading: boolean;
  progress: UpdateProgress | null;
  downloadedPath: string | null;
  installing: boolean;

  initialize: () => Promise<void>;
  setOpen: (open: boolean) => void;
  openDialog: () => void;
  setMode: (mode: UpdateMode) => void;
  check: (options?: { openIfAvailable?: boolean }) => Promise<void>;
  download: () => Promise<void>;
  install: () => Promise<void>;
}

let progressListener: Promise<() => void> | null = null;
let autoChecked = false;

export const useUpdateStore = create<UpdateState>()((set, get) => ({
  open: false,
  mode: readUpdateMode(),

  checking: false,
  checked: false,
  info: null,
  error: null,

  downloading: false,
  progress: null,
  downloadedPath: null,
  installing: false,

  initialize: async () => {
    const mode = readUpdateMode();
    set({ mode });
    if (!progressListener) {
      progressListener = onUpdateProgress((progress) => {
        if (!get().downloading) return;
        set({ progress });
      }).catch(() => () => undefined);
    }
    if (mode === "auto" && !autoChecked) {
      autoChecked = true;
      await get().check({ openIfAvailable: true });
    }
  },

  setOpen: (open) => {
    set({ open });
  },

  openDialog: () => {
    set({ open: true });
    if (!get().checked && !get().checking) {
      void get().check();
    }
  },

  setMode: (mode) => {
    writeUpdateMode(mode);
    set({ mode });
  },

  check: async (options) => {
    if (get().checking || get().downloading || get().installing) return;
    set({ checking: true, error: null });
    try {
      const info = await updateCheck();
      set({ info, checked: true, checking: false });
      if (options?.openIfAvailable && info.hasUpdate) {
        set({ open: true });
      }
    } catch (error) {
      set({ checking: false, checked: true, error: messageOf(error) });
    }
  },

  download: async () => {
    const state = get();
    const info = state.info;
    if (!info?.asset || state.downloading || state.installing) return;
    set({
      downloading: true,
      error: null,
      progress: { downloaded: 0, total: info.asset.size, percent: 0 },
      downloadedPath: null,
    });
    try {
      const path = await updateDownload(
        info.asset.url,
        info.asset.name,
        info.asset.size,
      );
      set({ downloading: false, downloadedPath: path });
    } catch (error) {
      set({
        downloading: false,
        progress: null,
        error: messageOf(error),
      });
    }
  },

  install: async () => {
    const path = get().downloadedPath;
    if (!path || get().installing) return;
    set({ installing: true, error: null });
    try {
      await updateInstall(path);
    } catch (error) {
      set({ installing: false, error: messageOf(error) });
    }
  },
}));
