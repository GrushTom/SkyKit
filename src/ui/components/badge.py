"""徽章组件。"""

from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QLabel, QSizePolicy, QWidget

VARIANTS: tuple[str, ...] = ("default", "secondary", "outline", "success", "warning", "destructive")


class Badge(QLabel):
    """小号状态徽章（样式见全局 QSS ``QLabel#Badge``）。"""

    def __init__(self, text: str = "", parent: QWidget | None = None, *, variant: str = "default") -> None:
        super().__init__(text, parent)
        self.setObjectName("Badge")
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setSizePolicy(QSizePolicy.Policy.Maximum, QSizePolicy.Policy.Fixed)
        self.set_variant(variant)

    def set_variant(self, variant: str) -> None:
        if variant not in VARIANTS:
            raise ValueError(f"未知徽章样式：{variant!r}（可用：{VARIANTS}）")
        self.setProperty("badgeVariant", variant)
        self._repolish()

    def variant(self) -> str:
        return str(self.property("badgeVariant") or "default")

    def _repolish(self) -> None:
        style = self.style()
        style.unpolish(self)
        style.polish(self)
