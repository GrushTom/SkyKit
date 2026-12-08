import {
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  ExternalLink,
  GripVertical,
} from "lucide-react";
import * as React from "react";

import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import { useDockStore, type DockCardState, type PanelCardId } from "../dock-store";

export const DOCK_DRAG_MIME = "application/x-skykit-dock-card";

export interface DockCardMeta {
  id: PanelCardId;
  title: string;
  icon: React.ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
  badge?: React.ReactNode;
  content: React.ReactNode;
}

interface DockedCardProps {
  meta: DockCardMeta;
  state: DockCardState;
  zone: "left" | "right";
}

/**
 * 停靠态功能卡片：支持折叠、拖拽排序、跨栏停靠与点击/拖出为独立浮动卡片。
 */
export function DockedCard({ meta, state, zone }: DockedCardProps): React.JSX.Element {
  const toggleCollapse = useDockStore((s) => s.toggleCollapse);
  const floatCard = useDockStore((s) => s.floatCard);
  const dockCard = useDockStore((s) => s.dockCard);
  const draggingCardId = useDockStore((s) => s.draggingCardId);
  const setDraggingCard = useDockStore((s) => s.setDraggingCard);

  const [isOver, setIsOver] = React.useState(false);
  const Icon = meta.icon;
  const isSelfDragging = draggingCardId === meta.id;

  const handleDragStart = (event: React.DragEvent<HTMLDivElement>): void => {
    event.dataTransfer.setData(DOCK_DRAG_MIME, meta.id);
    event.dataTransfer.setData("text/plain", meta.id);
    event.dataTransfer.effectAllowed = "move";
    setDraggingCard(meta.id);
  };

  const handleDragEnd = (): void => {
    setDraggingCard(null);
    setIsOver(false);
  };

  const handleDragOver = (event: React.DragEvent<HTMLElement>): void => {
    if (!draggingCardId || draggingCardId === meta.id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!isOver) setIsOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLElement>): void => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsOver(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setIsOver(false);
    const dragged =
      (event.dataTransfer.getData(DOCK_DRAG_MIME) as PanelCardId | "") ||
      draggingCardId;
    if (!dragged || dragged === meta.id) return;
    dockCard(dragged, zone, meta.id);
    setDraggingCard(null);
  };

  const handleFloatClick = (): void => {
    const defaultX =
      zone === "left"
        ? 300
        : typeof window !== "undefined"
          ? Math.max(120, window.innerWidth - 660)
          : 520;
    floatCard(meta.id, { x: defaultX });
  };

  return (
    <section
      data-dock-card={meta.id}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "relative flex shrink-0 flex-col overflow-hidden rounded-lg border bg-card shadow-card transition-[border-color,opacity,box-shadow] duration-150",
        isOver
          ? "border-primary bg-primary-soft/25 ring-1 ring-primary/50"
          : "border-border",
        isSelfDragging && "opacity-45",
      )}
    >
      {isOver ? (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-primary"
          aria-hidden="true"
        />
      ) : null}

      {/* 卡片头部（30px）：可拖拽排序/跨栏/拖出 */}
      <div
        draggable
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        className={cn(
          "flex h-[30px] shrink-0 cursor-grab items-center justify-between gap-1.5 bg-card-header px-2 select-none active:cursor-grabbing",
          !state.collapsed && "border-b border-border",
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripVertical
            className="size-3.5 shrink-0 text-muted-foreground/65"
            aria-hidden="true"
          />
          <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="truncate text-xs font-semibold text-foreground">
            {meta.title}
          </h2>
          {meta.badge ? <span className="shrink-0">{meta.badge}</span> : null}
        </div>

        <div
          className="flex shrink-0 items-center gap-0.5"
          onMouseDown={(event) => {
            event.stopPropagation();
          }}
        >
          <Tooltip label={state.collapsed ? "展开卡片" : "折叠卡片"}>
            <button
              type="button"
              aria-label={state.collapsed ? `展开${meta.title}` : `折叠${meta.title}`}
              aria-expanded={!state.collapsed}
              onClick={() => {
                toggleCollapse(meta.id);
              }}
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {state.collapsed ? (
                <ChevronRight className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
            </button>
          </Tooltip>

          <Tooltip label="浮出为独立卡片">
            <button
              type="button"
              aria-label={`浮出${meta.title}`}
              onClick={handleFloatClick}
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <ExternalLink className="size-3" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* 卡片主体 */}
      {!state.collapsed ? (
        <div className="space-y-2.5 p-2.5">{meta.content}</div>
      ) : null}
    </section>
  );
}

interface FloatingCardProps {
  meta: DockCardMeta;
  state: DockCardState;
  onSnapPreviewChange: (zone: "left" | "right" | null) => void;
}

const SNAP_EDGE_THRESHOLD = 96;

/**
 * 独立浮动卡片（position: fixed）：支持自由拖动、边界吸附归位、右下角缩放与点击置顶。
 */
export function FloatingDockCard({
  meta,
  state,
  onSnapPreviewChange,
}: FloatingCardProps): React.JSX.Element {
  const toggleCollapse = useDockStore((s) => s.toggleCollapse);
  const dockCard = useDockStore((s) => s.dockCard);
  const moveFloatingCard = useDockStore((s) => s.moveFloatingCard);
  const resizeFloatingCard = useDockStore((s) => s.resizeFloatingCard);
  const bringToFront = useDockStore((s) => s.bringToFront);

  const [dragging, setDragging] = React.useState(false);
  const [resizing, setResizing] = React.useState(false);
  const Icon = meta.icon;

  const handleHeaderPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    bringToFront(meta.id);
    setDragging(true);

    const startX = event.clientX;
    const startY = event.clientY;
    const originX = state.floatingRect.x;
    const originY = state.floatingRect.y;
    let pendingSnap: "left" | "right" | null = null;

    const handleMove = (moveEvent: PointerEvent): void => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      moveFloatingCard(meta.id, originX + dx, originY + dy);

      const width = window.innerWidth;
      if (moveEvent.clientX <= SNAP_EDGE_THRESHOLD) {
        pendingSnap = "left";
      } else if (moveEvent.clientX >= width - SNAP_EDGE_THRESHOLD) {
        pendingSnap = "right";
      } else {
        pendingSnap = null;
      }
      onSnapPreviewChange(pendingSnap);
    };

    const handleUp = (): void => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      setDragging(false);
      onSnapPreviewChange(null);
      if (pendingSnap) {
        dockCard(meta.id, pendingSnap);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    bringToFront(meta.id);
    setResizing(true);

    const startX = event.clientX;
    const startY = event.clientY;
    const originWidth = state.floatingRect.width;
    const originHeight = state.floatingRect.height;

    const handleMove = (moveEvent: PointerEvent): void => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      resizeFloatingCard(meta.id, originWidth + dx, originHeight + dy);
    };

    const handleUp = (): void => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      setResizing(false);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  return (
    <section
      data-floating-card={meta.id}
      onMouseDown={() => {
        bringToFront(meta.id);
      }}
      style={{
        left: state.floatingRect.x,
        top: state.floatingRect.y,
        width: state.floatingRect.width,
        height: state.collapsed ? "auto" : state.floatingRect.height,
        zIndex: state.zIndex,
      }}
      className={cn(
        "fixed flex flex-col overflow-hidden rounded-[12px] border border-border-strong bg-elevated shadow-floating",
        dragging || resizing ? "transition-none select-none" : "transition-shadow duration-150",
        dragging && "ring-2 ring-primary/60",
      )}
    >
      {/* 浮动卡片拖拽标题栏 */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className={cn(
          "flex h-[32px] shrink-0 cursor-move items-center justify-between gap-1.5 bg-card-header px-2.5 select-none",
          !state.collapsed && "border-b border-border",
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripVertical
            className="size-3.5 shrink-0 text-muted-foreground/70"
            aria-hidden="true"
          />
          <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="truncate text-xs font-semibold text-foreground">
            {meta.title}
          </h2>
          {meta.badge ? <span className="shrink-0">{meta.badge}</span> : null}
        </div>

        <div
          className="flex shrink-0 items-center gap-0.5"
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
        >
          <Tooltip label={state.collapsed ? "展开卡片" : "折叠卡片"}>
            <button
              type="button"
              aria-label={state.collapsed ? `展开${meta.title}` : `折叠${meta.title}`}
              aria-expanded={!state.collapsed}
              onClick={() => {
                toggleCollapse(meta.id);
              }}
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {state.collapsed ? (
                <ChevronRight className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
            </button>
          </Tooltip>

          <Tooltip label="停靠回侧栏">
            <button
              type="button"
              aria-label={`归位${meta.title}`}
              onClick={() => {
                dockCard(meta.id);
              }}
              className="flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <CornerDownLeft className="size-3" aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* 浮动卡片可滚动内容区 */}
      {!state.collapsed ? (
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
          {meta.content}
        </div>
      ) : null}

      {/* 右下角自由缩放手柄 */}
      {!state.collapsed ? (
        <div
          role="presentation"
          title="拖拽调整卡片尺寸"
          onPointerDown={handleResizePointerDown}
          className="absolute right-0 bottom-0 size-3.5 cursor-nwse-resize"
        >
          <span
            className="pointer-events-none absolute right-1 bottom-1 size-1.5 rounded-br-[2px] border-r-2 border-b-2 border-muted-foreground/45"
            aria-hidden="true"
          />
        </div>
      ) : null}
    </section>
  );
}
