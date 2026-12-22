import { Image as ImageIcon, RotateCcw, Trash2 } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip } from "@/components/ui/tooltip";

import type { TrashCard } from "./store";

export function TrashDialog({
  open,
  onOpenChange,
  items,
  onRestore,
  onPurge,
  onEmpty,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly TrashCard[];
  onRestore: (trashName: string) => Promise<void>;
  onPurge: (trashName: string) => Promise<void>;
  onEmpty: () => Promise<void>;
}): React.JSX.Element {
  const [busy, setBusy] = React.useState<string | null>(null);

  const run = async (key: string, action: () => Promise<void>): Promise<void> => {
    setBusy(key);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(92vw,34rem)] max-w-none">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="size-4 text-ring" aria-hidden="true" />
            回收站
          </DialogTitle>
          <DialogDescription>
            删除的项目会先进入这里，可随时恢复；彻底删除后无法找回。
          </DialogDescription>
        </DialogHeader>

        {items.length === 0 ? (
          <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border text-xs text-muted-foreground">
            <Trash2 className="size-5" aria-hidden="true" />
            回收站是空的
          </div>
        ) : (
          <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-0.5">
            {items.map((item) => (
              <div
                key={item.trashName}
                className="flex items-center gap-2.5 rounded-md border border-border bg-card p-2"
              >
                <div className="flex aspect-video w-20 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted text-muted-foreground">
                  {item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt=""
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  ) : (
                    <ImageIcon className="size-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">
                    {item.name || "未命名项目"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {item.ratio} · 最近编辑{" "}
                    {new Date(item.updatedAt).toLocaleDateString("zh-CN")}
                  </div>
                </div>
                <Tooltip label="恢复到项目库">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`恢复 ${item.name}`}
                    disabled={busy !== null}
                    onClick={() => {
                      void run(`restore:${item.trashName}`, () => onRestore(item.trashName));
                    }}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  </Button>
                </Tooltip>
                <Tooltip label="彻底删除，无法找回">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`彻底删除 ${item.name}`}
                    disabled={busy !== null}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      void run(`purge:${item.trashName}`, () => onPurge(item.trashName));
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </Tooltip>
              </div>
            ))}
          </div>
        )}

        <DialogFooter>
          {items.length > 0 ? (
            <Button
              variant="ghost"
              className="mr-auto text-muted-foreground hover:text-destructive"
              disabled={busy !== null}
              onClick={() => {
                void run("empty", onEmpty);
              }}
            >
              清空回收站
            </Button>
          ) : null}
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
