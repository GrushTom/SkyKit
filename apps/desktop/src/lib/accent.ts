/**
 * SkyKit 主题色与 WCAG 对比度派生工具。
 *
 * 允许用户在明暗两套内置主题的基础上自定义任意主题强调色，
 * 自动推导主色、悬停态、柔和高亮与前景色，确保按钮文字与图标始终清晰可读。
 */

export interface AccentPreset {
  id: string;
  label: string;
  hex: string;
}

export const ACCENT_STORAGE_KEY = "skykit-accent";
export const DEFAULT_ACCENT = "#3B82F6";

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { id: "sky-blue", label: "天空蓝", hex: "#3B82F6" },
  { id: "amber", label: "琥珀金", hex: "#E5A93C" },
  { id: "indigo", label: "靛青蓝", hex: "#6366F1" },
  { id: "emerald", label: "翡翠绿", hex: "#10B981" },
  { id: "rose", label: "玫红", hex: "#F43F5E" },
  { id: "violet", label: "紫罗兰", hex: "#8B5CF6" },
  { id: "cyan", label: "青碧", hex: "#06B6D4" },
];

export interface DerivedAccentTokens {
  primary: string;
  primaryHover: string;
  primaryForeground: string;
  primarySoft: string;
  ring: string;
}

const HEX_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * 规范化用户输入的 HEX 颜色字符串为标准 `#RRGGBB` 大写形式；无效时返回 null。
 */
export function normalizeHexColor(input: string): string | null {
  const trimmed = input.trim();
  const match = HEX_PATTERN.exec(trimmed);
  if (!match) return null;
  const raw = match[1];
  if (!raw) return null;
  const expanded =
    raw.length === 3
      ? raw
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : raw;
  return `#${expanded.toUpperCase()}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/** 计算 sRGB 相对亮度（WCAG 2.1）。 */
function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** 混合两种 RGB 颜色，ratio=0 返回 a，ratio=1 返回 b。 */
function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  ratio: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * ratio,
    a[1] + (b[1] - a[1]) * ratio,
    a[2] + (b[2] - a[2]) * ratio,
  ];
}

/**
 * 基于用户主题色与当前明暗模式推导完整的语义色变量。
 */
export function deriveAccentTokens(
  hexInput: string,
  resolvedTheme: "dark" | "light",
): DerivedAccentTokens {
  const normalized = normalizeHexColor(hexInput) ?? DEFAULT_ACCENT;
  const rgb = hexToRgb(normalized);
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);

  // 浅色模式下若用户选了极高亮度颜色，略微压暗以提升文字与边框可读性
  const adjustedRgb =
    resolvedTheme === "light" && lum > 0.72
      ? mixRgb(rgb, [15, 23, 42], 0.22)
      : rgb;
  const primary = rgbToHex(adjustedRgb[0], adjustedRgb[1], adjustedRgb[2]);

  const hoverRgb =
    resolvedTheme === "dark"
      ? mixRgb(adjustedRgb, [255, 255, 255], 0.14)
      : mixRgb(adjustedRgb, [0, 0, 0], 0.12);
  const primaryHover = rgbToHex(hoverRgb[0], hoverRgb[1], hoverRgb[2]);

  const adjustedLum = relativeLuminance(
    adjustedRgb[0],
    adjustedRgb[1],
    adjustedRgb[2],
  );
  // 对比度决策：浅色背景用深炭色文字，深色背景用纯白文字
  const contrastWithWhite = (1.0 + 0.05) / (adjustedLum + 0.05);
  const contrastWithDark = (adjustedLum + 0.05) / (0.015 + 0.05);
  const primaryForeground =
    contrastWithWhite >= contrastWithDark ? "#FFFFFF" : "#111827";

  const [r, g, b] = adjustedRgb.map((v) => Math.round(v));
  const softAlpha = resolvedTheme === "dark" ? 0.18 : 0.14;
  const primarySoft = `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(softAlpha)})`;

  return {
    primary,
    primaryHover,
    primaryForeground,
    primarySoft,
    ring: primary,
  };
}

/** 将派生出的主题色变量写入文档根节点。 */
export function applyAccentToDocument(
  hexInput: string,
  resolvedTheme: "dark" | "light",
): void {
  if (typeof document === "undefined") return;
  const tokens = deriveAccentTokens(hexInput, resolvedTheme);
  const root = document.documentElement;
  root.style.setProperty("--primary", tokens.primary);
  root.style.setProperty("--primary-hover", tokens.primaryHover);
  root.style.setProperty("--primary-foreground", tokens.primaryForeground);
  root.style.setProperty("--primary-soft", tokens.primarySoft);
  root.style.setProperty("--ring", tokens.ring);
}
