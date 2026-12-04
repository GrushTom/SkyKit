"""多行输入 / 日志文本框。"""

from __future__ import annotations

from PySide6.QtGui import QTextOption
from PySide6.QtWidgets import QPlainTextEdit, QWidget


class Textarea(QPlainTextEdit):
    """shadcn 风格多行输入（只读日志用 ``read_only=True``）。"""

    def __init__(
        self,
        parent: QWidget | None = None,
        *,
        placeholder: str = "",
        read_only: bool = False,
        rows: int = 6,
        tooltip: str | None = None,
    ) -> None:
        super().__init__(parent)
        self.setPlaceholderText(placeholder)
        self.setReadOnly(read_only)
        self.setWordWrapMode(QTextOption.WrapMode.WrapAtWordBoundaryOrAnywhere)
        self.setMinimumHeight(rows * self.fontMetrics().lineSpacing() + 16)
        if tooltip:
            self.setToolTip(tooltip)

    def append_line(self, text: str) -> None:
        self.appendPlainText(text)
