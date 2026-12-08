import * as React from "react";

import { cn } from "@/lib/utils";

import { useDockStore, type PanelCardId } from "../dock-store";

import {
  DOCK_DRAG_MIME,
  DockedCard,
  FloatingDockCard,
  type DockCardMeta,
} from "./DockCard";

interface DockColumnProps {
  zone: "left" | "right";
  registry: Record<PanelCardId, DockCardMeta>;
}

/**
 * 左/右停靠槽容器：按 order 渲染归属该槽位的所有卡片，并支持跨栏拖拽落点高亮。
 */
export function DockColumn({ zone, registry }: DockColumnProps): React.JSX.Element {
  const cards = useDockStore((s) => s.cards);
  const draggingCardId = useDockStore((s) => s.draggingCardId);
  const dockCard = useDockStore((s) => s.dockCard);
  const setDraggingCard = useDockStore((s) => s.setDraggingCard);

  const [isOverColumn, setIsOverColumn] = React.useState(false);

  const dockedCards = React.useMemo(
    () =>
      Object.values(cards)
        .filter((card) => card.zone === zone)
        .sort((a, b) => a.order - b.order),
    [cards, zone],
  );

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!draggingCardId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!isOverColumn) setIsOverColumn(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsOverColumn(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setIsOverColumn(false);
    const dragged =
      (event.dataTransfer.getData(DOCK_DRAG_MIME) as PanelCardId | "") ||
      draggingCardId;
    if (!dragged) return;
    dockCard(dragged, zone, null);
    setDraggingCard(null);
  };

  return (
    <div
      data-dock-zone={zone}
      data-tour={`dock-${zone}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex h-full min-h-0 flex-col gap-1.5 overflow-y-auto rounded-lg p-0.5 transition-colors duration-150",
        isOverColumn && "bg-primary-soft ring-2 ring-primary ring-inset",
      )}
    >
      {dockedCards.length > 0 ? (
        dockedCards.map((cardState) => (
          <DockedCard
            key={cardState.id}
            meta={registry[cardState.id]}
            state={cardState}
            zone={zone}
          />
        ))
      ) : (
        <div
          className={cn(
            "flex min-h-28 flex-1 items-center justify-center rounded-lg border border-dashed px-3 text-center text-[11px] text-muted-foreground transition-colors",
            isOverColumn
              ? "border-primary bg-primary-soft/50 text-foreground"
              : "border-border/80 bg-panel/40",
          )}
        >
          {isOverColumn
            ? `松手停靠到${zone === "left" ? "左侧" : "右侧"}停靠槽`
            : "拖拽任意卡片到此处停靠"}
        </div>
      )}
    </div>
  );
}

interface FloatingCardsLayerProps {
  registry: Record<PanelCardId, DockCardMeta>;
}

/**
 * 独立浮动卡片层：渲染所有浮出卡片，并在拖近左右边缘时展示吸附预览框。
 */
export function FloatingCardsLayer({
  registry,
}: FloatingCardsLayerProps): React.JSX.Element | null {
  const cards = useDockStore((s) => s.cards);
  const [snapPreviewZone, setSnapPreviewZone] = React.useState<"left" | "right" | null>(
    null,
  );

  const floatingCards = React.useMemo(
    () =>
      Object.values(cards)
        .filter((card) => card.zone === "floating")
        .sort((a, b) => a.zIndex - b.zIndex),
    [cards],
  );

  if (floatingCards.length === 0 && !snapPreviewZone) {
    return null;
  }

  return (
    <>
      {snapPreviewZone ? (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none fixed top-[82px] bottom-[32px] z-[9999] flex w-64 items-center justify-center rounded-lg border-2 border-primary bg-primary-soft backdrop-blur-[1px]",
            snapPreviewZone === "left" ? "left-2" : "right-2",
          )}
        >
          <span className="rounded-md bg-elevated/95 px-2.5 py-1 text-xs font-medium text-foreground shadow-card">
            松手吸附到{snapPreviewZone === "left" ? "左侧" : "右侧"}停靠槽
          </span>
        </div>
      ) : null}

      {floatingCards.map((cardState) => (
        <FloatingDockCard
          key={cardState.id}
          meta={registry[cardState.id]}
          state={cardState}
          onSnapPreviewChange={setSnapPreviewZone}
        />
      ))}
    </>
  );
}
