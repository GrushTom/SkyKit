"""ui.theme：shadcn 风格设计系统（Token + 全局 QSS + 主题管理）。"""

from __future__ import annotations

from .styles import build_stylesheet
from .theme_manager import ThemeManager
from .tokens import (
    CONTROL_HEIGHT,
    CORE_COLOR_TOKENS,
    DARK,
    FONT_FAMILY,
    FONT_SIZE,
    FONT_WEIGHT,
    LAYOUT,
    LIGHT,
    LINE_HEIGHT,
    PALETTES,
    RADIUS,
    SPACING,
)

__all__ = [
    "ThemeManager",
    "build_stylesheet",
    "DARK",
    "LIGHT",
    "PALETTES",
    "CORE_COLOR_TOKENS",
    "SPACING",
    "RADIUS",
    "CONTROL_HEIGHT",
    "LAYOUT",
    "FONT_FAMILY",
    "FONT_SIZE",
    "FONT_WEIGHT",
    "LINE_HEIGHT",
]
