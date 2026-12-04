"""分隔条与进度条。"""

from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QFrame, QProgressBar, QSizePolicy, QWidget


class Separator(QFrame):
    """1px 分隔线。"""

    def __init__(self, parent: QWidget | None = None, *, horizontal: bool = True) -> None:
        super().__init__(parent)
        self.setObjectName("Separator")
        if horizontal:
            self.setFixedHeight(1)
            self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        else:
            self.setFixedWidth(1)
            self.setSizePolicy(QSizePolicy.Policy.Fixed, QSizePolicy.Policy.Expanding)


class Progress(QProgressBar):
    """shadcn 风格进度条。"""

    def __init__(self, parent: QWidget | None = None, *, value: int = 0, maximum: int = 100) -> None:
        super().__init__(parent)
        self.setRange(0, maximum)
        self.setValue(value)
        self.setTextVisible(False)
        self.setFixedHeight(6)
        self.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)

    def set_progress(self, value: int) -> None:
        self.setValue(max(self.minimum(), min(self.maximum(), int(value))))
