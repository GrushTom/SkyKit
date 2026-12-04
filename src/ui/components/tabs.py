"""标签页组件（shadcn/ui Tabs，基于 QTabWidget）。"""

from __future__ import annotations

from PySide6.QtWidgets import QTabWidget, QWidget


class Tabs(QTabWidget):
    """shadcn 风格标签页（下划线选中态，样式见全局 QSS）。"""

    def __init__(self, parent: QWidget | None = None, *, closable: bool = False) -> None:
        super().__init__(parent)
        self.setTabsClosable(closable)
        self.setDocumentMode(True)

    def add_tab(self, widget: QWidget, text: str, *, tooltip: str = "") -> int:
        index = self.addTab(widget, text)
        if tooltip:
            self.setTabToolTip(index, tooltip)
        return index
