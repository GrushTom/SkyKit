import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { useWorkspaceStore } from "../store";

/**
 * 存在图层 / 历史记录时，重新导入图片或清空图片前的确认弹窗。
 * 由用户决定是否放弃当前图层编辑会话后再继续。
 */
export function ImportConfirmDialog(): React.JSX.Element {
  const pendingImport = useWorkspaceStore((state) => state.pendingImport);
  const layers = useWorkspaceStore((state) => state.layers);
  const historyCount = useWorkspaceStore((state) => state.layerHistory.length);
  const confirmPendingImport = useWorkspaceStore((state) => state.confirmPendingImport);
  const cancelPendingImport = useWorkspaceStore((state) => state.cancelPendingImport);

  const open = pendingImport !== null;
  const clearing = pendingImport?.action === "clear";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) cancelPendingImport();
      }}
    >
      <DialogContent data-tour="import-confirm" className="w-[min(92vw,26rem)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
            {clearing ? "清空图片？" : "导入新图片？"}
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            当前有 {layers.length} 个图层、{historyCount} 步历史记录。
            {clearing
              ? "清空图片会同时清空它们，"
              : "导入新图片会清空当前图层与历史记录，"}
            此操作不可撤销。
            {!clearing && pendingImport?.path ? (
              <span className="mt-2 block truncate font-mono text-[11px] text-foreground/80">
                {pendingImport.path.split(/[\\/]/).pop()}
              </span>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={cancelPendingImport}>
            取消
          </Button>
          <Button
            variant={clearing ? "destructive" : "default"}
            onClick={() => {
              void confirmPendingImport();
            }}
            data-tour="import-confirm-ok"
          >
            {clearing ? "清空" : "继续导入"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
