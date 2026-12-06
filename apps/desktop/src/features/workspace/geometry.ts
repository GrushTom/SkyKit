/**
 * 图片调整的纯几何计算：锁定宽高比的框选、最大居中裁剪框、目标输出尺寸。
 *
 * 与 Python `core/image_adjust.py` 保持同一语义：
 * - 2:1 全景 → 目标尺寸 4N×2N；3:2（立方体贴图 / 普通图片）→ 3N×2N。
 * - 裁剪默认不放大；缩放（stretch）按目标尺寸非等比缩放。
 * 这里只负责 UI 侧的框几何，实际裁剪/缩放由后端 `adjust_image` 完成并校验。
 */

export const MIN_SELECTION_SIDE = 8;

export interface CropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageSize {
  width: number;
  height: number;
}

/** 图片类型对应的宽高比：全景 2:1，其余 3:2。 */
export function aspectForKind(kind: string): number {
  return kind === "equirectangular" ? 2 : 1.5;
}

/** 目标输出尺寸（含取整）。 */
export function targetSizeFor(aspect: number, faceSize: number): ImageSize {
  const safeFace = Math.max(1, Math.round(faceSize));
  if (Math.abs(aspect - 2) < 0.01) {
    return { width: safeFace * 4, height: safeFace * 2 };
  }
  return { width: safeFace * 3, height: safeFace * 2 };
}

/** 调整后的目标尺寸文本，例如 "4096×2048"。 */
export function targetSizeText(aspect: number, faceSize: number): string {
  const size = targetSizeFor(aspect, faceSize);
  return `${String(size.width)}×${String(size.height)}`;
}

/** 图片内最大的居中框（宽高比 = aspect），行为与 `largest_centered_crop` 一致。 */
export function largestCenteredCrop(image: ImageSize, aspect: number): CropBox {
  const imageAspect = image.width / image.height;
  if (Math.abs(imageAspect - aspect) <= 0.01) {
    return { x: 0, y: 0, width: image.width, height: image.height };
  }
  if (imageAspect > aspect) {
    const width = Math.round(image.height * aspect);
    const x = Math.round((image.width - width) / 2);
    return { x, y: 0, width, height: image.height };
  }
  const height = Math.round(image.width / aspect);
  const y = Math.round((image.height - height) / 2);
  return { x: 0, y, width: image.width, height };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 把任意框夹取到图片范围内，并强制为目标宽高比（保持中心不变）。
 * 供拖拽/手柄交互结束后调用，避免出现越界或比例错误的框。
 */
export function normalizeBox(box: CropBox, image: ImageSize, aspect: number): CropBox {
  const width = clamp(box.width, MIN_SELECTION_SIDE, image.width);
  const height = width / aspect;
  const safeHeight = height <= image.height ? height : image.height;
  const safeWidth = safeHeight * aspect;
  const x = clamp(box.x, 0, Math.max(0, image.width - safeWidth));
  const y = clamp(box.y, 0, Math.max(0, image.height - safeHeight));
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(safeWidth),
    height: Math.round(safeHeight),
  };
}

/** 从锚点（拖拽起点）到指针位置生成锁定比例的框。 */
export function boxFromAnchor(
  anchor: { x: number; y: number },
  pointer: { x: number; y: number },
  image: ImageSize,
  aspect: number,
): CropBox {
  const dx = pointer.x - anchor.x;
  const dy = pointer.y - anchor.y;
  const width = Math.max(MIN_SELECTION_SIDE, Math.abs(dx));
  const heightByAspect = width / aspect;
  const height = Math.max(heightByAspect, Math.abs(dy));
  const finalWidth = height * aspect;
  const x = dx >= 0 ? anchor.x : anchor.x - finalWidth;
  const y = dy >= 0 ? anchor.y : anchor.y - height;
  return normalizeBox({ x, y, width: finalWidth, height }, image, aspect);
}

/** 框的像素尺寸文本。 */
export function boxSizeText(box: CropBox): string {
  return `${String(Math.round(box.width))}×${String(Math.round(box.height))} 像素`;
}

// ---------------------------------------------------------------------------
// 视图缩放（与旧版 PySide6 `AspectCropView` 的 100% / 适应窗口 / Ctrl+滚轮一致）
// ---------------------------------------------------------------------------

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 12;
export const ZOOM_STEP = 1.2;

/** 把缩放比限制在允许范围内（旧版 ZOOM_MIN = 0.05、ZOOM_MAX = 12）。 */
export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return clamp(scale, ZOOM_MIN, ZOOM_MAX);
}

/** 「适应窗口」缩放比：整图放进视口，且不放大超过 100%（等价旧版 zoom_fit）。 */
export function fitScale(image: ImageSize, viewport: ImageSize): number {
  if (image.width <= 0 || image.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return 1;
  }
  const scale = Math.min(
    viewport.width / image.width,
    viewport.height / image.height,
    1,
  );
  return clampZoom(scale);
}

/** 缩放百分比文本（旧版「缩放：100%」）。 */
export function zoomPercentText(scale: number): string {
  return `缩放：${String(Math.round(scale * 100))}%`;
}
