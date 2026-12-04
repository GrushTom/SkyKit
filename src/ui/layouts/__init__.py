"""布局系统：页头、侧栏、设置项行、内容区。"""

from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import QFrame, QHBoxLayout, QLabel, QVBoxLayout, QWidget

from ui.components.button import Button, IconButton
from ui.icons import icon as make_icon
from ui.theme import ThemeManager


class Header(QFrame):
    """应用顶部信息栏（图标 + 标题 + 副标题 + 链接 + 主题切换 + 关闭）。"""

    def __init__(
        self,
        parent: QWidget | None = None,
        *,
        title: str = "",
        subtitle: str = "",
        icon_path: str | None = None,
        links: list[tuple[str, str, str]] | None = None,
        on_link=None,
        on_close=None,
        closable: bool = True,
    ) -> None:
        super().__init__(parent)
        self.setObjectName("AppHeader")
        theme = ThemeManager.instance()
        layout = QHBoxLayout(self)
        layout.setContentsMargins(theme.spacing(3), theme.spacing(2), theme.spacing(3), theme.spacing(2))
        layout.setSpacing(theme.spacing(3))

        self._logo = QLabel(self)
        self._logo.setObjectName("AppLogo")
        self._logo.setFixedSize(44, 44)
        self._logo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        if icon_path:
            pixmap = QPixmap(icon_path)
            if not pixmap.isNull():
                self._logo.setPixmap(
                    pixmap.scaled(
                        44,
                        44,
                        Qt.AspectRatioMode.KeepAspectRatio,
                        Qt.TransformationMode.SmoothTransformation,
                    )
                )
        if self._logo.pixmap().isNull():
            self._logo.setText("MC")
        layout.addWidget(self._logo)

        text_layout = QVBoxLayout()
        text_layout.setContentsMargins(0, 0, 0, 0)
        text_layout.setSpacing(0)
        self._title = QLabel(title, self)
        self._title.setProperty("role", "subtitle")
        self._subtitle = QLabel(subtitle, self)
        self._subtitle.setProperty("role", "caption")
        text_layout.addWidget(self._title)
        text_layout.addWidget(self._subtitle)
        layout.addLayout(text_layout)
        layout.addStretch(1)

        self._link_buttons: list[Button] = []
        for text, icon_name, url in links or []:
            button = Button(text, self, variant="ghost", size="sm", icon_name=icon_name)
            button.clicked.connect(lambda _checked=False, target=url: on_link(target) if on_link else None)
            layout.addWidget(button)
            self._link_buttons.append(button)

        self._theme_button = IconButton("moon", self, tooltip="切换深色 / 浅色主题", variant="ghost")
        self._theme_button.clicked.connect(self._toggle_theme)
        layout.addWidget(self._theme_button)

        self._close_button: Button | None = None
        if closable:
            self._close_button = Button("", self, variant="ghost", size="sm", icon_name="x", tooltip="隐藏顶部信息栏")
            self._close_button.clicked.connect(lambda: on_close() if on_close else self.hide())
            layout.addWidget(self._close_button)

    # ------------------------------------------------------------------ API
    def set_title(self, title: str) -> None:
        self._title.setText(title)

    def set_subtitle(self, subtitle: str) -> None:
        self._subtitle.setText(subtitle)

    def _toggle_theme(self) -> None:
        manager = ThemeManager.instance()
        manager.toggle()
        self._update_theme_icon()

    def _update_theme_icon(self) -> None:
        manager = ThemeManager.instance()
        self._theme_button.set_icon_name("sun" if manager.resolved_mode() == "dark" else "moon")


class PageHeader(QWidget):
    """页面标题区（标题 + 描述 + 右侧操作）。"""

    def __init__(self, title: str = "", description: str = "", parent: QWidget | None = None) -> None:
        super().__init__(parent)
        theme = ThemeManager.instance()
        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(theme.spacing(3))
        left = QVBoxLayout()
        left.setContentsMargins(0, 0, 0, 0)
        left.setSpacing(0)
        self._title = QLabel(title, self)
        self._title.setProperty("role", "title")
        self._description = QLabel(description, self)
        self._description.setProperty("role", "muted")
        self._description.setWordWrap(True)
        left.addWidget(self._title)
        left.addWidget(self._description)
        layout.addLayout(left, 1)
        self._actions = QHBoxLayout()
        self._actions.setContentsMargins(0, 0, 0, 0)
        self._actions.setSpacing(theme.spacing(2))
        layout.addLayout(self._actions)

    def add_action(self, widget: QWidget) -> None:
        self._actions.addWidget(widget)


class Sidebar(QFrame):
    """左侧设置面板容器（固定宽度、可滚动、内容区留白）。"""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        theme = ThemeManager.instance()
        self.setObjectName("Sidebar")
        self.setMinimumWidth(theme.layout("sidebar_min_width"))
        self.setMaximumWidth(theme.layout("sidebar_width"))
        self._layout = QVBoxLayout(self)
        pad = theme.layout("content_padding")
        self._layout.setContentsMargins(pad, pad, pad, pad)
        self._layout.setSpacing(theme.spacing(3))

    def layout(self) -> QVBoxLayout:  # type: ignore[override]
        return self._layout

    def add(self, widget: QWidget, stretch: int = 0) -> None:
        self._layout.addWidget(widget, stretch)


class SettingsLayout:
    """设置项布局工具：生成「标签 + 控件」行。"""

    @staticmethod
    def form_row(text: str, widget: QWidget, label_width: int = 84) -> QWidget:
        theme = ThemeManager.instance()
        row = QWidget()
        layout = QHBoxLayout(row)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(theme.spacing(2))
        label = QLabel(text, row)
        label.setProperty("role", "muted")
        label.setFixedWidth(label_width)
        layout.addWidget(label)
        layout.addWidget(widget, 1)
        return row

    @staticmethod
    def section_title(text: str) -> QLabel:
        label = QLabel(text)
        label.setProperty("role", "section")
        return label

    @staticmethod
    def hint(text: str) -> QLabel:
        label = QLabel(text)
        label.setProperty("role", "caption")
        label.setWordWrap(True)
        return label


class AppShell(QWidget):
    """应用外壳：Header + 内容区（内容区由外部注入，保证布局可自定义）。"""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("Page")
        theme = ThemeManager.instance()
        self._layout = QVBoxLayout(self)
        self._layout.setContentsMargins(0, 0, 0, 0)
        self._layout.setSpacing(0)
        self.header: Header | None = None
        self._content = QWidget(self)
        self._content.setObjectName("Transparent")
        self._content_layout = QVBoxLayout(self._content)
        pad = theme.layout("content_padding")
        self._content_layout.setContentsMargins(pad, pad, pad, pad)
        self._content_layout.setSpacing(theme.spacing(3))
        self._layout.addWidget(self._content, 1)

    def set_header(self, header: Header) -> None:
        self.header = header
        self._layout.insertWidget(0, header)

    def content_layout(self) -> QVBoxLayout:
        return self._content_layout
