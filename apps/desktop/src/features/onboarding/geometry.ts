import type { Rect, TourPlacement, TourSide } from "./types";

const DEFAULT_GAP = 12;
const DEFAULT_MARGIN = 12;
const DEFAULT_PADDING = 8;
/** 箭头距离气泡圆角的最小内缩，避免箭头顶到圆角 */
const ARROW_INSET = 18;

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/** 按 padding 向外扩张高亮区域，并限制在视口内 */
export function expandRect(rect: Rect, padding: number, viewport: { width: number; height: number }): Rect {
  const x = clamp(rect.x - padding, 0, Math.max(0, viewport.width - 1));
  const y = clamp(rect.y - padding, 0, Math.max(0, viewport.height - 1));
  const width = Math.max(1, Math.min(rect.width + padding * 2, viewport.width - x));
  const height = Math.max(1, Math.min(rect.height + padding * 2, viewport.height - y));
  return { x, y, width, height };
}

export interface TourLayout {
  /** 高亮挖孔区域；null 表示本步不挖孔（居中讲解） */
  spotlight: Rect | null;
  tooltip: { x: number; y: number };
  side: TourSide | null;
  /** 箭头指向：side 决定箭头贴在气泡哪一侧，offset 是该侧上的像素位置 */
  arrow: { side: TourSide; offset: number } | null;
}

interface ComputeOptions {
  gap?: number;
  margin?: number;
  padding?: number;
}

function pickSide(
  spotlight: Rect,
  tooltip: { width: number; height: number },
  viewport: { width: number; height: number },
  preferred: TourPlacement,
  gap: number,
): TourSide {
  const space = {
    bottom: viewport.height - (spotlight.y + spotlight.height) - gap,
    top: spotlight.y - gap,
    right: viewport.width - (spotlight.x + spotlight.width) - gap,
    left: spotlight.x - gap,
  };
  const fits = (side: TourSide): boolean => {
    if (side === "bottom" || side === "top") return space[side] >= tooltip.height;
    return space[side] >= tooltip.width;
  };

  if (preferred !== "auto" && preferred !== "center") {
    const order: TourSide[] = [preferred, "bottom", "top", "right", "left"];
    const chosen = order.find(fits);
    if (chosen) return chosen;
  } else {
    const order: TourSide[] =
      space.bottom >= tooltip.height ? ["bottom", "top", "right", "left"] : ["top", "bottom", "right", "left"];
    const chosen = order.find(fits);
    if (chosen) return chosen;
  }

  // 四周都塞不下：选择可用空间最大的一侧，让气泡尽量少遮挡
  const ranked = (Object.entries(space) as Array<[TourSide, number]>).sort((a, b) => b[1] - a[1]);
  return ranked[0]?.[0] ?? "bottom";
}

/**
 * 计算新手引导的挖孔与气泡位置。
 *
 * 纯函数：视口尺寸、目标矩形、气泡尺寸全部由调用方测量后传入，便于单元测试。
 */
export function computeTourLayout(
  target: Rect | null,
  tooltip: { width: number; height: number },
  viewport: { width: number; height: number },
  preferred: TourPlacement = "auto",
  options: ComputeOptions = {},
): TourLayout {
  const gap = options.gap ?? DEFAULT_GAP;
  const margin = options.margin ?? DEFAULT_MARGIN;
  const padding = options.padding ?? DEFAULT_PADDING;

  const centered = (): TourLayout => ({
    spotlight: null,
    tooltip: {
      x: clamp((viewport.width - tooltip.width) / 2, margin, Math.max(margin, viewport.width - tooltip.width - margin)),
      y: clamp((viewport.height - tooltip.height) / 2, margin, Math.max(margin, viewport.height - tooltip.height - margin)),
    },
    side: null,
    arrow: null,
  });

  if (!target || target.width <= 0 || target.height <= 0 || preferred === "center") {
    return centered();
  }

  const spotlight = expandRect(target, padding, viewport);
  const side = pickSide(spotlight, tooltip, viewport, preferred, gap);

  let x = 0;
  let y = 0;
  const centerX = spotlight.x + spotlight.width / 2;
  const centerY = spotlight.y + spotlight.height / 2;

  if (side === "bottom") {
    x = clamp(centerX - tooltip.width / 2, margin, viewport.width - tooltip.width - margin);
    y = spotlight.y + spotlight.height + gap;
  } else if (side === "top") {
    x = clamp(centerX - tooltip.width / 2, margin, viewport.width - tooltip.width - margin);
    y = spotlight.y - gap - tooltip.height;
  } else if (side === "right") {
    x = spotlight.x + spotlight.width + gap;
    y = clamp(centerY - tooltip.height / 2, margin, viewport.height - tooltip.height - margin);
  } else {
    x = spotlight.x - gap - tooltip.width;
    y = clamp(centerY - tooltip.height / 2, margin, viewport.height - tooltip.height - margin);
  }

  // 兜底：始终保持在视口内，宁可轻微偏移也不让气泡跑出屏幕
  x = clamp(x, margin, Math.max(margin, viewport.width - tooltip.width - margin));
  y = clamp(y, margin, Math.max(margin, viewport.height - tooltip.height - margin));

  const arrow =
    side === "top" || side === "bottom"
      ? {
          side,
          offset: clamp(centerX - x, ARROW_INSET, Math.max(ARROW_INSET, tooltip.width - ARROW_INSET)),
        }
      : {
          side,
          offset: clamp(centerY - y, ARROW_INSET, Math.max(ARROW_INSET, tooltip.height - ARROW_INSET)),
        };

  return { spotlight, tooltip: { x, y }, side, arrow };
}
