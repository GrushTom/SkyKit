"""主题管理器：切换深/浅主题、持久化、提供 Token 查询。"""

from __future__ import annotations

from PySide6.QtCore import QObject, QSettings, Signal
from PySide6.QtGui import QColor, QGuiApplication, QPalette
from PySide6.QtWidgets import QApplication

from .styles import build_stylesheet
from .tokens import LAYOUT, PALETTES, RADIUS, SPACING, FONT_SIZE

_ORG = "GrushTom"
_APP = "MCSkyPackTool"
_THEME_KEY = "ui/theme"


class ThemeManager(QObject):
    """全局主题单例。

    用法::

        ThemeManager.instance().set_mode("dark")
        ThemeManager.instance().color("primary")   # -> "#e4e4e7"
    """

    theme_changed = Signal(str)

    _instance: "ThemeManager | None" = None

    def __init__(self) -> None:
        super().__init__()
        self._mode = "dark"
        self._settings = QSettings(_ORG, _APP)
        self._palette = PALETTES["dark"]

    # ------------------------------------------------------------------ 单例
    @classmethod
    def instance(cls) -> "ThemeManager":
        if cls._instance is None:
            cls._instance = ThemeManager()
        return cls._instance

    # ------------------------------------------------------------------ 查询
    @property
    def mode(self) -> str:
        return self._mode

    def resolved_mode(self) -> str:
        """把 system 解析为实际使用的 dark/light。"""
        if self._mode == "system":
            app = QGuiApplication.instance()
            if app is not None:
                window = app.palette().color(QPalette.ColorRole.Window)
                return "dark" if window.lightness() < 128 else "light"
            return "dark"
        return self._mode

    def tokens(self) -> dict[str, str]:
        return dict(self._palette)

    def color(self, name: str) -> str:
        try:
            return self._palette[name]
        except KeyError as exc:
            raise KeyError(f"未知主题 token：{name!r}（可用：{', '.join(sorted(self._palette))}）") from exc

    def qcolor(self, name: str) -> QColor:
        return QColor(self.color(name))

    def spacing(self, step: str | int) -> int:
        key = str(step)
        if key not in SPACING:
            raise KeyError(f"未知间距 token：{key!r}")
        return SPACING[key]

    def radius(self, name: str) -> int:
        if name not in RADIUS:
            raise KeyError(f"未知圆角 token：{name!r}")
        return RADIUS[name]

    def font_size(self, name: str) -> int:
        if name not in FONT_SIZE:
            raise KeyError(f"未知字号 token：{name!r}")
        return FONT_SIZE[name]

    def layout(self, name: str) -> int:
        if name not in LAYOUT:
            raise KeyError(f"未知布局 token：{name!r}")
        return LAYOUT[name]

    # ------------------------------------------------------------------ 切换
    def set_mode(self, mode: str) -> None:
        if mode not in ("dark", "light", "system"):
            raise ValueError(f"未知主题模式：{mode!r}")
        actual = self._resolve(mode)
        self._mode = mode
        self._palette = PALETTES[actual]
        self._apply()
        self._settings.setValue(_THEME_KEY, mode)
        self.theme_changed.emit(actual)

    def toggle(self) -> None:
        """在深色 / 浅色之间切换（忽略 system）。"""
        self.set_mode("light" if self.resolved_mode() == "dark" else "dark")

    def load_state(self) -> None:
        mode = self._settings.value(_THEME_KEY, "dark")
        if not isinstance(mode, str):
            mode = "dark"
        if mode not in ("dark", "light", "system"):
            mode = "dark"
        actual = self._resolve(mode)
        self._mode = mode
        self._palette = PALETTES[actual]
        self._apply()

    def apply_to_app(self, app: QApplication | None = None) -> None:
        """把当前主题写入 QApplication（样式表 + 调色板）。"""
        app = app or QApplication.instance()  # type: ignore[assignment]
        if app is None:
            return
        app.setStyle("Fusion")
        app.setStyleSheet(build_stylesheet(self._palette))
        self._apply_palette(app)

    # ------------------------------------------------------------------ 内部
    @staticmethod
    def _resolve(mode: str) -> str:
        if mode != "system":
            return mode
        app = QGuiApplication.instance()
        if app is None:
            return "dark"
        window = app.palette().color(QPalette.ColorRole.Window)
        return "dark" if window.lightness() < 128 else "light"

    def _apply(self) -> None:
        app = QApplication.instance()
        if app is None:
            return
        app.setStyle("Fusion")
        app.setStyleSheet(build_stylesheet(self._palette))
        self._apply_palette(app)

    def _apply_palette(self, app: QApplication) -> None:
        p = self._palette

        def c(name: str) -> QColor:
            return QColor(p[name])

        palette = QPalette()
        palette.setColor(QPalette.ColorRole.Window, c("background"))
        palette.setColor(QPalette.ColorRole.WindowText, c("foreground"))
        palette.setColor(QPalette.ColorRole.Base, c("input"))
        palette.setColor(QPalette.ColorRole.AlternateBase, c("card"))
        palette.setColor(QPalette.ColorRole.Text, c("input_foreground"))
        palette.setColor(QPalette.ColorRole.Button, c("secondary"))
        palette.setColor(QPalette.ColorRole.ButtonText, c("secondary_foreground"))
        palette.setColor(QPalette.ColorRole.ToolTipBase, c("popover"))
        palette.setColor(QPalette.ColorRole.ToolTipText, c("popover_foreground"))
        palette.setColor(QPalette.ColorRole.Highlight, c("accent"))
        palette.setColor(QPalette.ColorRole.HighlightedText, c("accent_foreground"))
        palette.setColor(QPalette.ColorRole.PlaceholderText, c("muted_foreground"))
        palette.setColor(QPalette.ColorRole.Link, c("ring"))
        palette.setColor(QPalette.ColorGroup.Disabled, QPalette.ColorRole.Text, c("muted_foreground"))
        palette.setColor(QPalette.ColorGroup.Disabled, QPalette.ColorRole.WindowText, c("muted_foreground"))
        palette.setColor(QPalette.ColorGroup.Disabled, QPalette.ColorRole.ButtonText, c("muted_foreground"))
        app.setPalette(palette)
