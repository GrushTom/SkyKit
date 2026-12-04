"""输入框组件。"""

from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtGui import QValidator
from PySide6.QtWidgets import QHBoxLayout, QLineEdit, QToolButton, QWidget

from ui.icons import icon as make_icon


class Input(QLineEdit):
    """shadcn 风格输入框，支持错误态与前后缀图标。"""

    def __init__(
        self,
        text: str = "",
        parent: QWidget | None = None,
        *,
        placeholder: str = "",
        error: bool = False,
        leading_icon: str | None = None,
        tooltip: str | None = None,
    ) -> None:
        super().__init__(text, parent)
        self.setPlaceholderText(placeholder)
        if tooltip:
            self.setToolTip(tooltip)
        if leading_icon:
            self.addAction(make_icon(leading_icon), QLineEdit.ActionPosition.LeadingPosition)
        self.set_error(error)

    def set_error(self, error: bool) -> None:
        self.setProperty("error", "true" if error else "false")
        self._repolish()

    def has_error(self) -> bool:
        return self.property("error") == "true"

    def _repolish(self) -> None:
        style = self.style()
        style.unpolish(self)
        style.polish(self)


class ClearableInput(QWidget):
    """带清除按钮的输入框（封装 Input + 右侧按钮）。"""

    def __init__(
        self,
        text: str = "",
        parent: QWidget | None = None,
        *,
        placeholder: str = "",
    ) -> None:
        super().__init__(parent)
        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(4)
        self.input = Input(text, self, placeholder=placeholder)
        self._clear = QToolButton(self)
        self._clear.setIcon(make_icon("x", size=14))
        self._clear.setToolTip("清空")
        self._clear.setCursor(Qt.CursorShape.PointingHandCursor)
        self._clear.clicked.connect(self.input.clear)
        layout.addWidget(self.input, 1)
        layout.addWidget(self._clear)

    def text(self) -> str:
        return self.input.text()

    def setText(self, text: str) -> None:
        self.input.setText(text)

    def set_validator(self, validator: QValidator) -> None:
        self.input.setValidator(validator)
