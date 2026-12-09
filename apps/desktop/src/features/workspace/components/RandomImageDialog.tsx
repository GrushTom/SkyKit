import { ImagePlus, Loader2, RefreshCw, Shuffle, Sparkles } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

import { useWorkspaceStore } from "../store";
import { formatBytes, RANDOM_CATEGORIES, RANDOM_SOURCES } from "../types";

/**
 * 随机出图：从公开图源取一张横图，用户可「换一张」直到满意，再「就这张」导入。
 *
 * 交互契约：关闭对话框不会导入任何文件；只有点击「就这张」才把临时图片交给
 * 现有的导入流程（`importPath`），后续步骤仍由用户自己决定。
 */
export function RandomImageDialog(): React.JSX.Element {
  const randomImage = useWorkspaceStore((state) => state.randomImage);
  const closeRandomImage = useWorkspaceStore((state) => state.closeRandomImage);
  const drawRandomImage = useWorkspaceStore((state) => state.drawRandomImage);
  const acceptRandomImage = useWorkspaceStore((state) => state.acceptRandomImage);
  const setRandomCategory = useWorkspaceStore((state) => state.setRandomCategory);

  const { open, loading, pick, pickUrl, error, failures, category } = randomImage;
  const activeHint = RANDOM_CATEGORIES.find((item) => item.id === category)?.hint ?? "";
  const [previewBroken, setPreviewBroken] = useState(false);

  // 换图后重置预览失败标记（渲染期间派生，避免额外 effect）。
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const nextKey = pickUrl ?? null;
  if (nextKey !== previewKey) {
    setPreviewKey(nextKey);
    if (previewBroken) setPreviewBroken(false);
  }

  const handleOpenChange = (next: boolean): void => {
    if (next) return;
    closeRandomImage();
    setPreviewBroken(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-tour="random-dialog" className="w-[min(92vw,42rem)] max-w-none">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shuffle className="size-4 text-ring" aria-hidden="true" />
            随机出图
          </DialogTitle>
          <DialogDescription>
            从公开图源取一张图，满意就导入；导入后的转换、打包仍由你自己决定。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">类型</span>
          <Select
            value={category}
            onValueChange={(value) => {
              void setRandomCategory(value);
            }}
            disabled={loading}
          >
            <SelectTrigger aria-label="图片类型" className="h-7 w-28 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANDOM_CATEGORIES.map((item) => (
                <SelectItem key={item.id} value={item.id} className="text-xs">
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-[11px] text-muted-foreground">{activeHint}</span>
        </div>

        <div className="relative grid min-h-56 place-items-center overflow-hidden rounded-md border border-border bg-canvas">
          {pick && pickUrl && !previewBroken ? (
            <img
              src={pickUrl}
              alt={pick.source_label}
              className="max-h-[46vh] w-full object-contain"
              onError={() => {
                setPreviewBroken(true);
              }}
            />
          ) : null}
          {loading ? (
            <div className="flex w-full flex-col items-center gap-3 p-6">
              <Skeleton className="h-40 w-full max-w-md" />
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                正在取图…
              </span>
            </div>
          ) : null}
          {!loading && !pick ? (
            <div className="flex flex-col items-center gap-2 p-6 text-center">
              <Sparkles className="size-6 text-muted-foreground" aria-hidden="true" />
              <span className="text-sm text-muted-foreground">
                {error ?? "点「换一张」开始随机取图"}
              </span>
            </div>
          ) : null}
          {!loading && pick && previewBroken ? (
            <span className="p-6 text-sm text-muted-foreground">
              图片已下载，但预览加载失败；仍可以直接导入。
            </span>
          ) : null}
        </div>

        {pick ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <Badge variant="secondary">{pick.source_label}</Badge>
            <span className="font-mono tabular-nums">
              {String(pick.width)}×{String(pick.height)}
            </span>
            <span>{pick.format}</span>
            <span className="font-mono tabular-nums">{formatBytes(pick.bytes)}</span>
            {pick.converted ? <Badge variant="outline">已转为 PNG</Badge> : null}
          </div>
        ) : null}

        {error && failures.length > 0 ? (
          <>
            <Separator />
            <ul className="max-h-24 space-y-1 overflow-auto text-xs text-muted-foreground">
              {failures.map((item) => (
                <li key={item} className="truncate" title={item}>
                  {item}
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <DialogFooter className="items-center justify-between gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">
            共 {String(RANDOM_SOURCES.length)} 个图源，失败会自动换下一个
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                void drawRandomImage();
              }}
              disabled={loading}
            >
              <RefreshCw aria-hidden="true" />
              换一张
            </Button>
            <Button
              onClick={() => {
                void acceptRandomImage();
              }}
              disabled={loading || !pick}
            >
              <ImagePlus aria-hidden="true" />
              就这张
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
