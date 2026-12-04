"""shadcn/ui 风格设计 Token。

所有颜色 / 尺寸 / 字体都从这里取，组件与页面禁止硬编码。
命名遵循 shadcn/ui（CSS variables）语义：background、foreground、card、primary、muted、border、ring ……
"""

from __future__ import annotations

from typing import Final

#: 深色主题（默认）
DARK: Final[dict[str, str]] = {
    "background": "#0b0f17",
    "foreground": "#f4f4f5",
    "card": "#111827",
    "card_foreground": "#f4f4f5",
    "popover": "#161d2b",
    "popover_foreground": "#f4f4f5",
    "primary": "#e4e4e7",
    "primary_foreground": "#0b0f17",
    "primary_hover": "#fafafa",
    "secondary": "#1b2432",
    "secondary_foreground": "#e4e4e7",
    "secondary_hover": "#232e40",
    "muted": "#1a2230",
    "muted_foreground": "#94a3b8",
    "accent": "#223047",
    "accent_foreground": "#f4f4f5",
    "destructive": "#ef4444",
    "destructive_foreground": "#fef2f2",
    "destructive_hover": "#dc2626",
    "border": "#243041",
    "border_strong": "#334155",
    "input": "#0f1622",
    "input_foreground": "#f4f4f5",
    "ring": "#38bdf8",
    "success": "#22c55e",
    "warning": "#f59e0b",
    "overlay": "rgba(0, 0, 0, 0.55)",
    "shadow": "rgba(0, 0, 0, 0.45)",
}

#: 浅色主题
LIGHT: Final[dict[str, str]] = {
    "background": "#f8fafc",
    "foreground": "#0f172a",
    "card": "#ffffff",
    "card_foreground": "#0f172a",
    "popover": "#ffffff",
    "popover_foreground": "#0f172a",
    "primary": "#0f172a",
    "primary_foreground": "#f8fafc",
    "primary_hover": "#1e293b",
    "secondary": "#f1f5f9",
    "secondary_foreground": "#0f172a",
    "secondary_hover": "#e2e8f0",
    "muted": "#f1f5f9",
    "muted_foreground": "#64748b",
    "accent": "#e2e8f0",
    "accent_foreground": "#0f172a",
    "destructive": "#dc2626",
    "destructive_foreground": "#fef2f2",
    "destructive_hover": "#b91c1c",
    "border": "#e2e8f0",
    "border_strong": "#cbd5e1",
    "input": "#ffffff",
    "input_foreground": "#0f172a",
    "ring": "#0ea5e9",
    "success": "#16a34a",
    "warning": "#d97706",
    "overlay": "rgba(15, 23, 42, 0.35)",
    "shadow": "rgba(15, 23, 42, 0.12)",
}

#: 主题名 -> 调色板
PALETTES: Final[dict[str, dict[str, str]]] = {"dark": DARK, "light": LIGHT}

#: shadcn 规范要求的核心颜色 token（测试用）
CORE_COLOR_TOKENS: Final[tuple[str, ...]] = (
    "background",
    "foreground",
    "card",
    "card_foreground",
    "popover",
    "popover_foreground",
    "primary",
    "primary_foreground",
    "secondary",
    "secondary_foreground",
    "muted",
    "muted_foreground",
    "accent",
    "accent_foreground",
    "destructive",
    "destructive_foreground",
    "border",
    "input",
    "ring",
)

#: 间距（4 的倍数）
SPACING: Final[dict[str, int]] = {
    "0": 0,
    "1": 4,
    "2": 8,
    "3": 12,
    "4": 16,
    "5": 20,
    "6": 24,
    "8": 32,
}

#: 圆角
RADIUS: Final[dict[str, int]] = {"sm": 6, "md": 8, "lg": 12, "full": 999}

#: 控件高度
CONTROL_HEIGHT: Final[dict[str, int]] = {"sm": 28, "md": 32, "lg": 40}

#: 布局尺寸
LAYOUT: Final[dict[str, int]] = {
    "header_height": 56,
    "sidebar_width": 380,
    "sidebar_min_width": 320,
    "content_padding": 16,
}

#: 字体
FONT_FAMILY: Final[str] = '"Microsoft YaHei UI", "Segoe UI", "PingFang SC", sans-serif'
FONT_SIZE: Final[dict[str, int]] = {"xs": 11, "sm": 12, "base": 13, "lg": 15, "xl": 18, "2xl": 22}
FONT_WEIGHT: Final[dict[str, int]] = {"normal": 400, "medium": 500, "semibold": 600}
LINE_HEIGHT: Final[float] = 1.5
