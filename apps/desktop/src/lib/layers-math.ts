/**
 * 图层平面画布几何工具：支持 2:1 等距柱状全景与 3:2 六面图整图（3 列 × 2 行）。
 *
 * 坐标约定与 Python `core/layers.py` 完全一致：
 * - `lon` 经度 0–360°（0 在画布最左，180 为正中；全景模式环绕可跨接缝，
 *   六面整图模式不环绕、夹紧在 0–360°）；
 * - `lat` 纬度 −90–90°（90 为画布顶部天顶，−90 为底部天底）；
 * - `widthDeg` 图层角宽度，高度按原图宽高比自动推出（画布宽高比默认 2）；
 * - `rotation` 屏幕顺时针角度。
 */

export interface LayerUvRect {
  /** 图层中心在画布上的归一化横坐标（0–1）。 */
  u: number;
  /** 图层中心在画布上的归一化纵坐标（0–1）。 */
  v: number;
  /** 图层宽度（占画布宽度的比例 0–1）。 */
  w: number;
  /** 图层高度（占画布高度的比例 0–1）。 */
  h: number;
}

export interface LayerGeometryInput {
  lon: number;
  lat: number;
  widthDeg: number;
  /** 原图宽高比（宽 / 高），须 > 0。 */
  aspect: number;
  /** 画布宽高比（默认 2：全景 2:1；六面图整图传 1.5）。 */
  canvasAspect?: number;
  /** 横向是否环绕（默认 true；六面图整图传 false）。 */
  wrap?: boolean;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(maximum, Math.max(minimum, value));
}

/** 经度归一化到 [0, 360)。 */
export function normalizeLon(lon: number): number {
  if (!Number.isFinite(lon)) return 0;
  const wrapped = lon % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** 旋转角归一化到 (−180, 180]。 */
export function normalizeRotation(rotation: number): number {
  if (!Number.isFinite(rotation)) return 0;
  let wrapped = rotation % 360;
  if (wrapped > 180) wrapped -= 360;
  if (wrapped <= -180) wrapped += 360;
  return wrapped;
}

export function layerUvRect(layer: LayerGeometryInput): LayerUvRect {
  const widthFraction = clamp(layer.widthDeg, 1, 360) / 360;
  const aspect = layer.aspect > 0 && Number.isFinite(layer.aspect) ? layer.aspect : 1;
  const canvasAspect =
    layer.canvasAspect !== undefined && layer.canvasAspect > 0 && Number.isFinite(layer.canvasAspect)
      ? layer.canvasAspect
      : 2;
  // 高度占比 = 宽度占比 × 画布宽高比 / 原图宽高比（高度单位是画布高度）。
  const heightFraction = (widthFraction * canvasAspect) / aspect;
  const lon = layer.wrap === false ? clamp(layer.lon, 0, 360) : normalizeLon(layer.lon);
  return {
    u: lon / 360,
    v: (90 - clamp(layer.lat, -90, 90)) / 180,
    w: widthFraction,
    h: heightFraction,
  };
}

/**
 * 需要在画布上渲染的环绕副本偏移（单位：画布宽度）。
 * —— 图层跨左/右接缝时，另一侧要出现一份副本。
 */
export function wrapOffsets(rect: LayerUvRect): number[] {
  const left = rect.u - rect.w / 2;
  const right = rect.u + rect.w / 2;
  const offsets: number[] = [0];
  if (left < 0) offsets.push(1);
  if (right > 1) offsets.push(-1);
  return offsets;
}

/** 把图层中心放到画布上所需的 CSS 定位（百分比）。 */
export function layerBoxPercent(
  rect: LayerUvRect,
  offset: number,
): { left: number; top: number; width: number; height: number } {
  return {
    left: (rect.u + offset - rect.w / 2) * 100,
    top: (rect.v - rect.h / 2) * 100,
    width: rect.w * 100,
    height: rect.h * 100,
  };
}

/** 拖动平移：像素增量 → 经纬度变化。`wrap=false` 时经度夹紧到 0–360°（六面整图）。 */
export function moveLayerByPixels(
  start: { lon: number; lat: number },
  dxPx: number,
  dyPx: number,
  boxWidth: number,
  boxHeight: number,
  wrap = true,
): { lon: number; lat: number } {
  if (boxWidth <= 0 || boxHeight <= 0) {
    return { lon: wrap ? normalizeLon(start.lon) : clamp(start.lon, 0, 360), lat: start.lat };
  }
  const rawLon = start.lon + (dxPx / boxWidth) * 360;
  const lon = wrap ? normalizeLon(rawLon) : clamp(rawLon, 0, 360);
  const lat = clamp(start.lat - (dyPx / boxHeight) * 180, -90, 90);
  return { lon, lat };
}

/** 由角点拖拽的径向距离换算新的角宽度（以图层中心为锚点）。 */
export function scaleWidthByRadius(
  startWidthDeg: number,
  startRadiusPx: number,
  currentRadiusPx: number,
): number {
  if (startRadiusPx <= 0.5 || currentRadiusPx <= 0) return clamp(startWidthDeg, 1, 360);
  const next = startWidthDeg * (currentRadiusPx / startRadiusPx);
  return clamp(Math.round(next * 10) / 10, 1, 360);
}

export function pointerAngleDeg(cx: number, cy: number, x: number, y: number): number {
  return (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
}

/** 旋转角从 startRotation 起，指针角度从 startAngle 变到 curAngle。 */
export function rotateByPointer(
  startRotation: number,
  startAngle: number,
  curAngle: number,
  snapDeg = 0,
): number {
  let delta = curAngle - startAngle;
  if (snapDeg > 0) delta = Math.round(delta / snapDeg) * snapDeg;
  return normalizeRotation(startRotation + delta);
}

/** 角点缩放时用的相对角落方向（−1/1）。 */
export function cornerSigns(corner: "nw" | "ne" | "se" | "sw"): { sx: number; sy: number } {
  switch (corner) {
    case "nw":
      return { sx: -1, sy: -1 };
    case "ne":
      return { sx: 1, sy: -1 };
    case "se":
      return { sx: 1, sy: 1 };
    default:
      return { sx: -1, sy: 1 };
  }
}
