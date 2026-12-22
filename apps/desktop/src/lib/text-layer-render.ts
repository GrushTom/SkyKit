/**
 * 文字图层画布预览：把 LayerTextSettings 按与 Python `core/text_layers.py`
 * 相同的排版与图层样式思路绘制到 Canvas 2D，供图层编辑器实时预览。
 * 最终导出结果仍以后端 Python 渲染为准。
 */

import type { LayerTextSettings } from "@/features/workspace/types";

export interface TextLayerLayout {
  width: number;
  height: number;
  pad: number;
  lines: string[];
  lineWidths: number[];
  maxWidth: number;
  fontSize: number;
  lineHeightPx: number;
  ascent: number;
  descent: number;
  fontString: string;
  spacing: number;
  align: LayerTextSettings["align"];
}

function hexToRgb(color: string): [number, number, number] {
  let digits = color.trim().replace(/^#/, "");
  if (digits.length === 3) digits = digits.split("").map((ch) => ch + ch).join("");
  const value = Number.parseInt(digits, 16);
  if (!Number.isFinite(value) || digits.length !== 6) return [255, 255, 255];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgba(color: string, alpha: number): string {
  const [r, g, b] = hexToRgb(color);
  return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(Math.max(0, Math.min(1, alpha)))})`;
}

function measureContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  try {
    return document.createElement("canvas").getContext("2d");
  } catch {
    return null;
  }
}

function fontStringFor(text: LayerTextSettings, family: string): string {
  return `${text.italic ? "italic " : ""}${text.bold ? "700" : "400"} ${String(text.fontSize)}px "${family}"`;
}

function characterDraw(
  ctx: CanvasRenderingContext2D,
  line: string,
  x: number,
  y: number,
  spacing: number,
  mode: "fill" | "stroke",
): void {
  if (Math.abs(spacing) < 0.01) {
    if (mode === "fill") ctx.fillText(line, x, y);
    else ctx.strokeText(line, x, y);
    return;
  }
  let cursor = x;
  for (const ch of line) {
    if (mode === "fill") ctx.fillText(ch, cursor, y);
    else ctx.strokeText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + spacing;
  }
}

export function computeTextLayout(text: LayerTextSettings, family: string): TextLayerLayout {
  const fontSize = Math.max(4, text.fontSize);
  const fontString = fontStringFor(text, family);
  const ctx = measureContext();
  if (ctx) ctx.font = fontString;
  const metrics = ctx?.measureText("Ag");
  const ascent = metrics?.fontBoundingBoxAscent ?? fontSize * 0.8;
  const descent = metrics?.fontBoundingBoxDescent ?? fontSize * 0.2;
  const lineHeightPx = Math.max(1, (ascent + descent) * text.lineHeight);
  const spacing = text.letterSpacing;
  const lines = text.content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const lineWidths = lines.map((line) => {
    if (!ctx) return Math.max(1, line.length) * fontSize * 0.6;
    ctx.font = fontString;
    if (!line) return 0;
    if (Math.abs(spacing) < 0.01) return ctx.measureText(line).width;
    return line.split("").reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) + spacing * Math.max(0, line.length - 1);
  });
  const maxWidth = Math.max(1, ...lineWidths);
  let pad = 8;
  if (text.stroke.enabled) pad += Math.max(0, text.stroke.width);
  if (text.shadow.enabled) {
    pad += Math.abs(text.shadow.distance) + Math.max(0, text.shadow.size) * 2 + Math.max(0, text.shadow.spread);
  }
  if (text.outerGlow.enabled) pad += Math.max(0, text.outerGlow.size) * 2 + Math.max(0, text.outerGlow.spread);
  if (text.bevel.enabled) pad += Math.max(0, text.bevel.size) * 2 + 2;
  const width = Math.max(4, Math.ceil(maxWidth + pad * 2));
  const height = Math.max(4, Math.ceil(lineHeightPx * lines.length + pad * 2));
  return {
    width,
    height,
    pad,
    lines,
    lineWidths,
    maxWidth,
    fontSize,
    lineHeightPx,
    ascent,
    descent,
    fontString,
    spacing,
    align: text.align,
  };
}

function lineX(layout: TextLayerLayout, lineWidth: number): number {
  if (layout.align === "left") return layout.pad;
  if (layout.align === "right") return layout.pad + layout.maxWidth - lineWidth;
  return layout.pad + (layout.maxWidth - lineWidth) / 2;
}

export function textLayerAspect(text: LayerTextSettings, family: string): number {
  const layout = computeTextLayout(text, family);
  return layout.width / Math.max(1, layout.height);
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  layout: TextLayerLayout,
  fill: string,
  options: {
    extraStroke?: number;
    offsetX?: number;
    offsetY?: number;
  } = {},
): void {
  const { extraStroke = 0, offsetX = 0, offsetY = 0 } = options;
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.font = layout.fontString;
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  ctx.lineWidth = Math.max(0, extraStroke) * 2;
  layout.lines.forEach((line, index) => {
    const lineWidth = layout.lineWidths[index] ?? 0;
    const x = lineX(layout, lineWidth);
    const y = layout.pad + layout.ascent + index * layout.lineHeightPx;
    if (extraStroke > 0) characterDraw(ctx, line, x, y, layout.spacing, "stroke");
    characterDraw(ctx, line, x, y, layout.spacing, "fill");
  });
  ctx.restore();
}

function aggregateCanvas(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  if (!canvas.getContext("2d")) return null;
  return canvas;
}

/** 绘制完整文字图层（含描边/投影/发光/内阴影/斜面/渐变叠加的 Canvas 近似预览）。 */
export function drawTextLayer(
  canvas: HTMLCanvasElement,
  text: LayerTextSettings,
  family: string,
): TextLayerLayout {
  const layout = computeTextLayout(text, family);
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return layout;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const temp = aggregateCanvas();
  const tctx = temp?.getContext("2d") ?? null;
  const drawBlurred = (
    color: string,
    opacity: number,
    extraStroke: number,
    blurPx: number,
    dx: number,
    dy: number,
  ): void => {
    if (!tctx || !temp) {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.filter = `blur(${String(Math.max(0, blurPx))}px)`;
      drawShape(ctx, layout, color, { extraStroke, offsetX: dx, offsetY: dy });
      ctx.restore();
      return;
    }
    tctx.clearRect(0, 0, temp.width, temp.height);
    drawShape(tctx, layout, color, { extraStroke, offsetX: dx, offsetY: dy });
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
    ctx.filter = `blur(${String(Math.max(0, blurPx))}px)`;
    ctx.drawImage(temp, 0, 0);
    ctx.restore();
  };
  if (temp) {
    temp.width = layout.width;
    temp.height = layout.height;
  }

  const unionStroke = text.stroke.enabled ? Math.max(0, text.stroke.width) : 0;
  const angleDir = (angle: number): [number, number] => {
    const rad = (angle * Math.PI) / 180;
    return [-Math.cos(rad), Math.sin(rad)];
  };

  if (text.shadow.enabled) {
    const [ux, uy] = angleDir(text.shadow.angle);
    drawBlurred(
      `rgb(${hexToRgb(text.shadow.color).join(", ")})`,
      text.shadow.opacity,
      unionStroke + text.shadow.spread,
      text.shadow.size / 2,
      ux * text.shadow.distance,
      uy * text.shadow.distance,
    );
  }
  if (text.outerGlow.enabled) {
    drawBlurred(
      `rgb(${hexToRgb(text.outerGlow.color).join(", ")})`,
      text.outerGlow.opacity,
      unionStroke + text.outerGlow.spread,
      text.outerGlow.size / 2,
      0,
      0,
    );
  }
  if (text.stroke.enabled && text.stroke.width > 0) {
    ctx.save();
    ctx.globalAlpha = text.stroke.opacity;
    drawShape(ctx, layout, text.stroke.color, { extraStroke: text.stroke.width });
    ctx.restore();
  }

  if (text.gradient.enabled) {
    const rad = (text.gradient.angle * Math.PI) / 180;
    const cx = layout.width / 2;
    const cy = layout.height / 2;
    const span = (Math.abs(Math.cos(rad)) * layout.width + Math.abs(Math.sin(rad)) * layout.height) / 2;
    const gradient = ctx.createLinearGradient(
      cx - Math.cos(rad) * span,
      cy - Math.sin(rad) * span,
      cx + Math.cos(rad) * span,
      cy + Math.sin(rad) * span,
    );
    gradient.addColorStop(0, rgba(text.gradient.color1, 1));
    gradient.addColorStop(1, rgba(text.gradient.color2, 1));
    const gradCanvas = aggregateCanvas();
    const gctx = gradCanvas?.getContext("2d") ?? null;
    if (gradCanvas && gctx) {
      gradCanvas.width = layout.width;
      gradCanvas.height = layout.height;
      drawShape(gctx, layout, "#FFFFFF");
      gctx.globalCompositeOperation = "source-in";
      gctx.fillStyle = gradient;
      gctx.fillRect(0, 0, layout.width, layout.height);
      ctx.save();
      ctx.globalAlpha = text.gradient.opacity;
      ctx.drawImage(gradCanvas, 0, 0);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = text.gradient.opacity;
      drawShape(ctx, layout, text.gradient.color1);
      ctx.restore();
    }
    if (text.gradient.opacity < 0.999) {
      ctx.save();
      ctx.globalAlpha = 1 - text.gradient.opacity;
      drawShape(ctx, layout, text.color);
      ctx.restore();
    }
  } else {
    drawShape(ctx, layout, text.color);
  }

  // 内阴影 / 内发光 / 斜面：用 source-atop 限制在已绘制文字轮廓内部
  const clip = (draw: () => void): void => {
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    draw();
    ctx.restore();
  };
  if (text.innerShadow.enabled) {
    const [ux, uy] = angleDir(text.innerShadow.angle);
    clip(() => {
      ctx.save();
      ctx.globalAlpha = text.innerShadow.opacity;
      ctx.filter = `blur(${String(Math.max(0, text.innerShadow.size / 2))}px)`;
      drawShape(ctx, layout, text.innerShadow.color, {
        offsetX: -ux * text.innerShadow.distance,
        offsetY: -uy * text.innerShadow.distance,
      });
      ctx.restore();
    });
  }
  if (text.innerGlow.enabled) {
    clip(() => {
      ctx.save();
      ctx.globalAlpha = text.innerGlow.opacity;
      ctx.filter = `blur(${String(Math.max(0, text.innerGlow.size / 2))}px)`;
      ctx.lineWidth = Math.max(1, text.innerGlow.size * 2);
      ctx.strokeStyle = text.innerGlow.color;
      layout.lines.forEach((line, index) => {
        const lw = layout.lineWidths[index] ?? 0;
        const x = lineX(layout, lw);
        const y = layout.pad + layout.ascent + index * layout.lineHeightPx;
        ctx.font = layout.fontString;
        ctx.strokeText(line, x, y);
      });
      ctx.restore();
    });
  }
  if (text.bevel.enabled) {
    const [ux, uy] = angleDir(text.bevel.angle);
    const offset = Math.max(1, text.bevel.size * 0.5);
    clip(() => {
      ctx.save();
      ctx.globalAlpha = text.bevel.opacity * (text.bevel.depth / 100);
      ctx.filter = `blur(${String(Math.max(0.5, text.bevel.size / 2))}px)`;
      drawShape(ctx, layout, text.bevel.highlightColor, { offsetX: ux * offset, offsetY: uy * offset });
      drawShape(ctx, layout, text.bevel.shadowColor, { offsetX: -ux * offset, offsetY: -uy * offset });
      ctx.restore();
    });
  }
  return layout;
}
