import { AlertTriangle } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isTauriRuntime } from "@/lib/backend";

import { useProjectsStore } from "./store";

async function destroyWindow(): Promise<void> {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().destroy();
}

/**
 * 关闭窗口时拦截未保存的项目改动，让用户选择「保存并退出 / 不保存并退出 / 取消」。
 * 保存成功后直接销毁窗口，避免再次触发 close-requested 提示。
 */
export function UnsavedChangesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.JSX.Element {
  const currentName = useProjectsStore((state) => state.currentName);
  const currentId = useProjectsStore((state) => state.currentId);
  const saveProject = useProjectsStore((state) => state.saveProject);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSaveAndExit = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await saveProject();
      if (!ok) {
        setError(useProjectsStore.getState().saveMessage ?? "保存失败，请重试");
        return;
      }
      if (isTauriRuntime()) await destroyWindow();
      else onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const handleDiscardAndExit = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      if (isTauriRuntime()) await destroyWindow();
      else onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "关闭窗口失败，请重试");
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) {
          setError(null);
          onOpenChange(false);
        }
      }}
    >
      <DialogContent
        data-tour="unsaved-changes"
        className="w-[min(92vw,26rem)]"
        showClose={!busy}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
            保存项目更改？
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            「{currentName}」还有未保存的修改。退出前是否先保存到本地
            {currentId ? "" : "项目库"}？保存后，之后的改动会自动保存。
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p
            role="alert"
            className="max-w-full break-words rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-[11px] leading-relaxed text-destructive"
          >
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setError(null);
              onOpenChange(false);
            }}
          >
            取消
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => {
              void handleDiscardAndExit();
            }}
          >
            不保存并退出
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              void handleSaveAndExit();
            }}
          >
            {busy ? "正在保存…" : "保存并退出"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
