import {
  Crop,
  Maximize2,
  Move,
  RotateCcw,
  Scaling,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
  aspectForKind,
  boxFromAnchor,
  boxSizeText,
  clampZoom,
  fitScale,
  largestCenteredCrop,
  normalizeBox,
  targetSizeText,
  zoomPercentText,
  ZOOM_STEP,
  type CropBox,
  type ImageSize,
} from "../geometry";
import { useWorkspaceStore } from "../store";

interface ImageAdjustDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type DragState =
  | { mode: "new"; anchor: { x: number; y: number } }
  | { mode: "move"; start: { x: number; y: number }; origin: CropBox }
  | { mode: "resize"; anchor: { x: number; y: number } };

export function ImageAdjustDialog({
  open,
  onOpenChange,
}: ImageAdjustDialogProps): React.JSX.Element {
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const kind = useWorkspaceStore((state) => state.kind);
  const faceSize = useWorkspaceStore((state) => state.faceSize);
  const adjusted = useWorkspaceStore((state) => state.adjusted);
  const originalPath = useWorkspaceStore((state) => state.originalPath);
  const task = useWorkspaceStore((state) => state.task);
  const applyCrop = useWorkspaceStore((state) => state.applyCrop);
  const applyStretch = useWorkspaceStore((state) => state.applyStretch);
  const restoreOriginal = useWorkspaceStore((state) => state.restoreOriginal);

  const aspect = aspectForKind(kind);
  const natural = useMemo<ImageSize | null>(() => {
    if (!inspect || inspect.width <= 0 || inspect.height <= 0) return null;
    return { width: inspect.width, height: inspect.height };
  }, [inspect]);

  const [box, setBox] = useState<CropBox | null>(null);
  const [dragging, setDragging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const zoomRef = useRef(1);

  const busy = task.status === "running";

  // 打开对话框或图片尺寸变化时，用「渲染期间派生状态」重置默认选区（避免 effect 中同步 setState）。
  const resizeKey =
    open && natural
      ? `${String(natural.width)}x${String(natural.height)}:${String(aspect)}`
      : null;
  const [resizeKeyState, setResizeKeyState] = useState<string | null>(null);
  if (resizeKey !== resizeKeyState) {
    setResizeKeyState(resizeKey);
    setBox(resizeKey && natural ? largestCenteredCrop(natural, aspect) : null);
    setDragging(false);
    // 旧版打开图片时默认 1:1 原尺寸查看（可滚动），「适应窗口」由用户主动触发。
    setZoom(1);
  }

  /** 同步缩放状态与缩放 ref（事件回调中更新，避免在渲染阶段写 ref）。 */
  const applyZoom = useCallback((next: number): void => {
    zoomRef.current = next;
    setZoom(next);
  }, []);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  /** 「100% 原尺寸」：1 图像像素 = 1 CSS 像素，并回到左上角（等价旧版 zoom_actual）。 */
  const zoomActual = useCallback((): void => {
    applyZoom(1);
    const container = scrollRef.current;
    if (container) {
      container.scrollLeft = 0;
      container.scrollTop = 0;
    }
  }, [applyZoom]);

  /** 「适应窗口」：整图放进视口且不放大超过 100%（等价旧版 zoom_fit）。 */
  const zoomFit = useCallback((): void => {
    const container = scrollRef.current;
    if (!container || !natural) return;
    const next = fitScale(natural, {
      width: container.clientWidth,
      height: container.clientHeight,
    });
    const oldScale = zoomRef.current || 1;
    const imageX = container.scrollLeft / oldScale;
    const imageY = container.scrollTop / oldScale;
    applyZoom(next);
    requestAnimationFrame(() => {
      const element = scrollRef.current;
      if (!element) return;
      element.scrollLeft = imageX * next;
      element.scrollTop = imageY * next;
    });
  }, [applyZoom, natural]);

  // Ctrl/⌘ + 滚轮缩放：以指针位置为锚点（React 的 wheel 监听是 passive 的，需原生监听）。
  useEffect(() => {
    const container = scrollRef.current;
    if (!open || !container) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = container.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const oldScale = zoomRef.current;
      const next = clampZoom(oldScale * (event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP));
      if (next === oldScale) return;
      const imageX = (container.scrollLeft + cursorX) / oldScale;
      const imageY = (container.scrollTop + cursorY) / oldScale;
      applyZoom(next);
      requestAnimationFrame(() => {
        const element = scrollRef.current;
        if (!element) return;
        element.scrollLeft = imageX * next - cursorX;
        element.scrollTop = imageY * next - cursorY;
      });
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", onWheel);
    };
  }, [applyZoom, open]);

  const clampPoint = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
      const frame = frameRef.current;
      if (!frame || !natural) return null;
      const rect = frame.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = ((event.clientX - rect.left) / rect.width) * natural.width;
      const y = ((event.clientY - rect.top) / rect.height) * natural.height;
      return {
        x: Math.min(Math.max(Math.round(x), 0), natural.width),
        y: Math.min(Math.max(Math.round(y), 0), natural.height),
      };
    },
    [natural],
  );

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!natural || busy) return;
    const point = clampPoint(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const current = box;
    if (current !== null) {
      const inside =
        point.x >= current.x &&
        point.x <= current.x + current.width &&
        point.y >= current.y &&
        point.y <= current.y + current.height;
      if (inside) {
        dragRef.current = {
          mode: "move",
          start: point,
          origin: { ...current },
        };
        setDragging(true);
        return;
      }
    }
    dragRef.current = { mode: "new", anchor: point };
    setBox(normalizeBox({ ...point, width: 1, height: 1 }, natural, aspect));
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!natural || !dragRef.current) return;
    const point = clampPoint(event);
    if (!point) return;
    const drag = dragRef.current;
    if (drag.mode === "new") {
      setBox(boxFromAnchor(drag.anchor, point, natural, aspect));
      return;
    }
    if (drag.mode === "move") {
      setBox(
        normalizeBox(
          {
            x: drag.origin.x + (point.x - drag.start.x),
            y: drag.origin.y + (point.y - drag.start.y),
            width: drag.origin.width,
            height: drag.origin.height,
          },
          natural,
          aspect,
        ),
      );
      return;
    }
    setBox(boxFromAnchor(drag.anchor, point, natural, aspect));
  };

  const endDrag = (): void => {
    dragRef.current = null;
    setDragging(false);
  };

  const percentBox = useMemo(() => {
    if (!box || !natural) return null;
    return {
      left: `${String((box.x / natural.width) * 100)}%`,
      top: `${String((box.y / natural.height) * 100)}%`,
      width: `${String((box.width / natural.width) * 100)}%`,
      height: `${String((box.height / natural.height) * 100)}%`,
    };
  }, [box, natural]);

  const canApply = useMemo(() => {
    if (!box || !natural || busy) return false;
    return box.width >= 8 && box.height >= 8;
  }, [box, natural, busy]);

  const handleApply = async (mode: "crop" | "stretch"): Promise<void> => {
    if (mode === "stretch") {
      await applyStretch();
    } else if (box) {
      await applyCrop(box);
    }
    const result = useWorkspaceStore.getState().task;
    if (result.status === "error") return;
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>调整图片</DialogTitle>
          <DialogDescription>
            以原尺寸查看并选择区域：拖动空白处新建选框，拖动框内移动，拖动四角手柄缩放。
            将按当前图片类型 {aspect === 2 ? "2:1（360° 全景）" : "3:2（立方体贴图 / 普通 3×2）"} 比例锁定。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">原图 {inspect ? `${String(inspect.width)}×${String(inspect.height)}` : "—"}</Badge>
          <Badge variant="outline">目标 {targetSizeText(aspect, faceSize)}</Badge>
          <Badge variant={adjusted ? "warning" : "secondary"}>
            {adjusted ? "当前为调整后图片" : "当前为原图"}
          </Badge>
          <span className="font-mono tabular-nums text-foreground">{zoomPercentText(zoom)}</span>
          {box ? <span className="font-mono tabular-nums">选区 {boxSizeText(box)}</span> : null}
        </div>

        <Separator />

        <div
          ref={scrollRef}
          className="relative flex max-h-[54vh] min-h-40 overflow-auto rounded-md border border-border bg-canvas"
        >
          {imageUrl ? (
            <div
              ref={frameRef}
              className="relative m-auto touch-none select-none"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <img
                src={imageUrl}
                alt="待调整的源图片"
                className="block select-none"
                style={{
                  width: natural ? `${String(natural.width * zoom)}px` : undefined,
                  height: natural ? `${String(natural.height * zoom)}px` : undefined,
                  maxWidth: "none",
                  maxHeight: "none",
                }}
                draggable={false}
              />
              {percentBox && box ? (
                <div
                  className={
                    dragging
                      ? "absolute border-2 border-ring"
                      : "absolute border-2 border-ring/90"
                  }
                  style={{
                    ...percentBox,
                    boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.45)",
                    cursor: "move",
                  }}
                >
                  <span className="absolute inset-0 grid place-items-center text-[11px] text-ring">
                    <Move className="size-4 opacity-70" aria-hidden="true" />
                  </span>
                  {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                    <span
                      key={corner}
                      className="absolute size-2.5 rounded-[2px] border border-ring bg-background"
                      style={{
                        left: corner.includes("w") ? -5 : "auto",
                        right: corner.includes("e") ? -5 : "auto",
                        top: corner.includes("n") ? -5 : "auto",
                        bottom: corner.includes("s") ? -5 : "auto",
                        cursor: `${corner}-resize`,
                      }}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        const anchor = {
                          x:
                            corner.includes("w")
                              ? box.x + box.width
                              : box.x,
                          y:
                            corner.includes("n")
                              ? box.y + box.height
                              : box.y,
                        };
                        dragRef.current = { mode: "resize", anchor };
                        setDragging(true);
                      }}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="p-6 text-center text-xs text-muted-foreground">尚未导入图片</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={!natural || busy}
            onClick={zoomActual}
          >
            100% 原尺寸
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!natural || busy}
            onClick={zoomFit}
          >
            适应窗口
          </Button>
          <span className="text-xs text-muted-foreground">Ctrl + 滚轮可缩放视图</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!natural || busy}
            onClick={() => {
              if (natural) setBox(largestCenteredCrop(natural, aspect));
            }}
          >
            <Maximize2 className="size-4" aria-hidden="true" />
            最大居中框选
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!natural || busy}
            onClick={() => {
              if (!natural) return;
              const largest = largestCenteredCrop(natural, aspect);
              setBox(largest);
              void (async () => {
                await applyCrop(largest);
                if (useWorkspaceStore.getState().task.status !== "error") {
                  onOpenChange(false);
                }
              })();
            }}
          >
            <Crop className="size-4" aria-hidden="true" />
            一键裁剪（按比例）
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              void handleApply("stretch");
            }}
          >
            <Scaling className="size-4" aria-hidden="true" />
            一键缩放（整图拉伸）
          </Button>
          {adjusted && originalPath ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                void restoreOriginal();
              }}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              恢复原图
            </Button>
          ) : null}
          {busy ? <span className="text-xs text-muted-foreground">正在处理…</span> : null}
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            <X className="size-4" aria-hidden="true" />
            取消
          </Button>
          <Button
            disabled={!canApply}
            onClick={() => {
              void handleApply("crop");
            }}
          >
            <Crop className="size-4" aria-hidden="true" />
            应用框选
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
