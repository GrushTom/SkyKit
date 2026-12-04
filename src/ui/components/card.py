"""卡片组件（shadcn/ui Card / CardHeader / CardTitle / CardContent / CardFooter）。"""

from __future__ import annotations

from PySide6.QtWidgets import QFrame, QLabel, QVBoxLayout, QWidget

from ui.theme import ThemeManager


class Card(QFrame):
    """卡片容器：细边框 + 圆角 + 卡片底色（样式来自全局 QSS ``QFrame#Card``）。"""

    def __init__(
        self,
        parent: QWidget | None = None,
        *,
        title: str = "",
        subtitle: str = "",
        padding: int | None = None,
        spacing: int | None = None,
    ) -> None:
        super().__init__(parent)
        self.setObjectName("Card")
        theme = ThemeManager.instance()
        self._layout = QVBoxLayout(self)
        pad = theme.spacing(3) if padding is None else padding
        self._layout.setContentsMargins(pad, pad, pad, pad)
        self._layout.setSpacing(theme.spacing(2) if spacing is None else spacing)
        self._title_label: QLabel | None = None
        self._subtitle_label: QLabel | None = None
        if title:
            self._title_label = QLabel(title, self)
            self._title_label.setProperty("role", "section")
            self._layout.addWidget(self._title_label)
        if subtitle:
            self._subtitle_label = QLabel(subtitle, self)
            self._subtitle_label.setProperty("role", "caption")
            self._subtitle_label.setWordWrap(True)
            self._layout.addWidget(self._subtitle_label)

    # ------------------------------------------------------------------ API
    def content_layout(self) -> QVBoxLayout:
        """返回卡片内容布局（追加控件用）。"""
        return self._layout

    def add(self, widget: QWidget, stretch: int = 0) -> None:
        self._layout.addWidget(widget, stretch)

    def add_layout(self, layout, stretch: int = 0) -> None:
        self._layout.addLayout(layout, stretch)

    def add_stretch(self, stretch: int = 1) -> None:
        self._layout.addStretch(stretch)

    def set_title(self, title: str) -> None:
        if self._title_label is None:
            self._title_label = QLabel(self)
            self._title_label.setProperty("role", "section")
            self._layout.insertWidget(0, self._title_label)
        self._title_label.setText(title)

    def set_subtitle(self, subtitle: str) -> None:
        if self._subtitle_label is None:
            self._subtitle_label = QLabel(self)
            self._subtitle_label.setProperty("role", "caption")
            self._subtitle_label.setWordWrap(True)
            index = 1 if self._title_label is not None else 0
            self._layout.insertWidget(index, self._subtitle_label)
        self._subtitle_label.setText(subtitle)

    def title_label(self) -> QLabel | None:
        return self._title_label


class CardHeader(QWidget):
    """卡片头部（标题 + 描述 + 右侧操作）。"""

    def __init__(self, title: str = "", description: str = "", parent: QWidget | None = None) -> None:
        super().__init__(parent)
        from PySide6.QtWidgets import QHBoxLayout

        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        self._title = QLabel(title, self)
        self._title.setProperty("role", "section")
        self._description = QLabel(description, self)
        self._description.setProperty("role", "caption")
        self._description.setWordWrap(True)
        layout.addWidget(self._title)
        layout.addWidget(self._description, 1)

    def set_title(self, text: str) -> None:
        self._title.setText(text)

    def set_description(self, text: str) -> None:
        self._description.setText(text)


class CardContent(QWidget):
    """卡片正文容器。"""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._layout = QVBoxLayout(self)
        self._layout.setContentsMargins(0, 0, 0, 0)
        self._layout.setSpacing(ThemeManager.instance().spacing(2))

    def layout(self) -> QVBoxLayout:  # type: ignore[override]
        return self._layout

    def add(self, widget: QWidget, stretch: int = 0) -> None:
        self._layout.addWidget(widget, stretch)


class CardFooter(QWidget):
    """卡片底部按钮区。"""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        from PySide6.QtWidgets import QHBoxLayout

        self._layout = QHBoxLayout(self)
        self._layout.setContentsMargins(0, 0, 0, 0)
        self._layout.setSpacing(8)
        self._layout.addStretch(1)

    def add(self, widget: QWidget) -> None:
        self._layout.addWidget(widget)
