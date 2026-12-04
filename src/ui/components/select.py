"""下拉选择组件（shadcn/ui Select，基于 QComboBox）。"""

from __future__ import annotations

from typing import Any

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import QComboBox, QWidget


class Select(QComboBox):
    """shadcn 风格下拉框。

    options 支持 ``["a", "b"]`` 或 ``[("显示文本", value), ...]``。
    """

    value_changed = Signal(object)

    def __init__(
        self,
        options: list[Any] | None = None,
        parent: QWidget | None = None,
        *,
        placeholder: str = "",
        value: Any = None,
        disabled: bool = False,
        tooltip: str | None = None,
    ) -> None:
        super().__init__(parent)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        if placeholder:
            self.setPlaceholderText(placeholder)
        self.set_options(options or [])
        if value is not None:
            self.set_value(value)
        self.setEnabled(not disabled)
        if tooltip:
            self.setToolTip(tooltip)
        self.currentIndexChanged.connect(self._emit_value_changed)

    # ------------------------------------------------------------------ 数据
    def set_options(self, options: list[Any]) -> None:
        current = self.value()
        self.blockSignals(True)
        try:
            self.clear()
            for option in options:
                if isinstance(option, tuple) and len(option) == 2:
                    label, value = option
                    self.addItem(str(label), value)
                elif isinstance(option, dict):
                    self.addItem(str(option.get("label", "")), option.get("value"))
                else:
                    self.addItem(str(option), option)
        finally:
            self.blockSignals(False)
        if current is not None and self.findData(current) >= 0:
            self.set_value(current)

    def value(self) -> Any:
        return self.currentData()

    def set_value(self, value: Any) -> None:
        index = self.findData(value)
        if index < 0:
            raise ValueError(f"下拉框中不存在取值：{value!r}")
        self.setCurrentIndex(index)

    def text_value(self) -> str:
        return self.currentText()

    def paintEvent(self, event) -> None:  # noqa: N802
        super().paintEvent(event)
        from PySide6.QtCore import QRectF, Qt
        from PySide6.QtGui import QPainter

        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        manager = __import__("ui.theme", fromlist=["ThemeManager"]).ThemeManager.instance()
        icon = __import__("ui.icons", fromlist=["pixmap"]).pixmap("chevron-down", manager.color("muted_foreground"), 14)
        size = icon.width() / icon.devicePixelRatio()
        x = self.width() - size - 10
        y = (self.height() - size) / 2
        if not self.isEnabled():
            painter.setOpacity(0.45)
        painter.drawPixmap(int(x), int(y), icon)
        painter.end()

    def _emit_value_changed(self) -> None:
        self.value_changed.emit(self.currentData())
