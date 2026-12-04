"""对话框组件（shadcn/ui Dialog）。

``Dialog`` 是一个无边框、无标题栏、带圆角阴影的模态对话框：
外层 ``QDialog`` 透明（全局 QSS 的 ``QWidget#Transparent`` 规则使其不绘制底色），
内层 ``QFrame#Card`` 负责圆角卡片外观，两者之间留出阴影空间。
标题 / 描述 / 内容 / 底部按钮四段式布局由组件提供，业务只往里塞内容。

``ConfirmDialog`` 是「确认 / 取消」双按钮的静态快捷封装。

用法::

    from ui.components.dialog import Dialog, ConfirmDialog

    dlg = Dialog(parent, "新建材质包", "填写名称后会创建一个空的 .mcsppack")
    dlg.add_content(Input(placeholder="材质包名称"))
    if dlg.exec_confirm():
        ...

    ok = ConfirmDialog.ask(parent, "删除材质包", "此操作不可撤销", destructive=True)
"""

from __future__ import annotations

from PySide6.QtCore import QPoint, Qt
from PySide6.QtGui import QColor, QGuiApplication, QShowEvent
from PySide6.QtWidgets import (
    QDialog,
    QFrame,
    QGraphicsDropShadowEffect,
    QHBoxLayout,
    QLabel,
    QVBoxLayout,
    QWidget,
)

from ui.components.button import Button
from ui.theme import ThemeManager


class Dialog(QDialog):
    """shadcn 风格对话框（无边框 + 圆角 + 阴影）。

    :param parent: 父控件，用于居中与模态归属
    :param title: 标题文字（role="title"）
    :param description: 描述文字（role="muted"），为空则整行隐藏
    """

    #: 卡片与窗口边缘之间的阴影留白（像素）
    SHADOW_MARGIN = 24

    def __init__(
        self,
        parent: QWidget | None = None,
        title: str = "",
        description: str = "",
    ) -> None:
        super().__init__(parent)
        # objectName=Transparent 命中全局 QSS 的透明规则，保证圆角外不出现矩形底色
        self.setObjectName("Transparent")
        self.setWindowFlags(
            Qt.WindowType.Dialog
            | Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowSystemMenuHint
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setModal(True)
        self.setWindowTitle(title or "对话框")

        theme = ThemeManager.instance()
        margin = self.SHADOW_MARGIN

        # ---------- 外壳：只负责给卡片留出阴影空间 ----------
        shell = QVBoxLayout(self)
        shell.setContentsMargins(margin, margin, margin, margin)
        shell.setSpacing(0)

        self._card = QFrame(self)
        self._card.setObjectName("Card")
        self._shadow = QGraphicsDropShadowEffect(self._card)
        self._shadow.setBlurRadius(36)
        self._shadow.setOffset(0, 10)
        self._card.setGraphicsEffect(self._shadow)
        shell.addWidget(self._card)

        # ---------- 卡片内部 ----------
        body = QVBoxLayout(self._card)
        body.setContentsMargins(
            theme.spacing(6), theme.spacing(5), theme.spacing(6), theme.spacing(5)
        )
        body.setSpacing(theme.spacing(4))

        self._title_label = QLabel(title, self._card)
        self._title_label.setProperty("role", "title")
        self._title_label.setWordWrap(True)
        self._title_label.setVisible(bool(title))
        body.addWidget(self._title_label)

        self._description_label = QLabel(description, self._card)
        self._description_label.setProperty("role", "muted")
        self._description_label.setWordWrap(True)
        self._description_label.setVisible(bool(description))
        body.addWidget(self._description_label)

        # 内容区：业务控件都加到这里
        content = QWidget(self._card)
        content.setObjectName("Transparent")
        self._content_layout = QVBoxLayout(content)
        self._content_layout.setContentsMargins(0, 0, 0, 0)
        self._content_layout.setSpacing(theme.spacing(3))
        body.addWidget(content)

        # 底部按钮区：右侧对齐，取消在左、确认在右
        footer = QWidget(self._card)
        footer.setObjectName("Transparent")
        self._footer_layout = QHBoxLayout(footer)
        self._footer_layout.setContentsMargins(0, 0, 0, 0)
        self._footer_layout.setSpacing(theme.spacing(2))
        self._footer_layout.addStretch(1)
        body.addWidget(footer)

        self._cancel_button = Button(
            "取消", footer, variant="outline", size="md", tooltip="关闭对话框（Esc）"
        )
        self._confirm_button = Button(
            "确定", footer, variant="default", size="md", tooltip="提交并关闭（Enter）"
        )
        self._confirm_button.setDefault(True)
        self._confirm_button.setAutoDefault(True)
        self._cancel_button.setAutoDefault(False)
        self._cancel_button.clicked.connect(self.reject)
        self._confirm_button.clicked.connect(self.accept)
        self._footer_layout.addWidget(self._cancel_button)
        self._footer_layout.addWidget(self._confirm_button)

        self.setMinimumWidth(420)
        self.setMaximumWidth(680)
        self._apply_shadow_color()

        theme.theme_changed.connect(self._on_theme_changed)
        self._confirm_button.setFocus()

    # ------------------------------------------------------------------ 配置
    def set_title(self, title: str) -> None:
        """设置标题；空字符串隐藏标题行。"""
        self._title_label.setText(title)
        self._title_label.setVisible(bool(title))
        self.setWindowTitle(title or "对话框")

    def title(self) -> str:
        """当前标题文字。"""
        return self._title_label.text()

    def set_description(self, description: str) -> None:
        """设置描述；空字符串隐藏描述行。"""
        self._description_label.setText(description)
        self._description_label.setVisible(bool(description))

    def description(self) -> str:
        """当前描述文字。"""
        return self._description_label.text()

    def set_confirm_text(self, text: str) -> None:
        """设置确认按钮文字；空字符串隐藏确认按钮。"""
        self._confirm_button.setText(text)
        self._confirm_button.setVisible(bool(text))

    def set_cancel_text(self, text: str) -> None:
        """设置取消按钮文字；空字符串隐藏取消按钮。"""
        self._cancel_button.setText(text)
        self._cancel_button.setVisible(bool(text))

    def set_confirm_variant(self, variant: str) -> None:
        """设置确认按钮样式变体（default / destructive 等）。"""
        self._confirm_button.set_variant(variant)

    def set_confirm_enabled(self, enabled: bool) -> None:
        """启用 / 禁用确认按钮（例如表单校验未通过时）。"""
        self._confirm_button.setEnabled(enabled)

    # ------------------------------------------------------------------ 布局
    def content_layout(self) -> QVBoxLayout:
        """内容区布局，可在其中 addWidget / addLayout。"""
        return self._content_layout

    def footer_layout(self) -> QHBoxLayout:
        """底部按钮区布局（取消 / 确认按钮之前的左侧区域）。"""
        return self._footer_layout

    def add_content(self, widget: QWidget, stretch: int = 0) -> None:
        """向内容区追加控件。"""
        self._content_layout.addWidget(widget, stretch)

    def add_footer_widget(self, widget: QWidget) -> None:
        """在底部按钮左侧追加控件（如「不再提示」复选框）。"""
        self._footer_layout.insertWidget(self._footer_layout.count() - 3, widget)

    def confirm_button(self) -> Button:
        """确认按钮实例（需要额外连接信号时使用）。"""
        return self._confirm_button

    def cancel_button(self) -> Button:
        """取消按钮实例。"""
        return self._cancel_button

    # ------------------------------------------------------------------ 运行
    def exec_confirm(self) -> bool:
        """以模态方式打开，返回用户是否确认（Accepted）。"""
        self._confirm_button.setFocus()
        return self.exec() == QDialog.DialogCode.Accepted

    # ------------------------------------------------------------------ 内部
    def _apply_shadow_color(self) -> None:
        """阴影颜色取自主题 token（缺失时退回半透明黑）。"""
        theme = ThemeManager.instance()
        try:
            color = theme.qcolor("shadow")
            color.setAlpha(120)
        except (KeyError, AttributeError, ValueError):
            color = QColor(0, 0, 0, 110)
        self._shadow.setColor(color)

    def _center_on_parent(self) -> None:
        """相对父窗口居中；没有父窗口时居中到当前屏幕。"""
        parent = self.parentWidget()
        if parent is not None:
            reference = parent.window()
            if reference is not None and reference is not self:
                center = reference.mapToGlobal(reference.rect().center())
                self.move(center - QPoint(self.width() // 2, self.height() // 2))
                return
        screen = QGuiApplication.screenAt(self.pos()) or QGuiApplication.primaryScreen()
        if screen is None:
            return
        area = screen.availableGeometry()
        self.move(area.center() - QPoint(self.width() // 2, self.height() // 2))

    def _on_theme_changed(self, _mode: str) -> None:
        self._apply_shadow_color()
        self.update()

    # ------------------------------------------------------------------ 事件
    def showEvent(self, event: QShowEvent) -> None:
        super().showEvent(event)
        self._apply_shadow_color()
        self.adjustSize()
        self._center_on_parent()


class ConfirmDialog:
    """确认 / 取消对话框的静态快捷入口。"""

    @staticmethod
    def ask(
        parent: QWidget | None,
        title: str,
        description: str = "",
        confirm_text: str = "确定",
        cancel_text: str = "取消",
        destructive: bool = False,
    ) -> bool:
        """弹出确认框，返回用户是否点击了确认。

        :param destructive: 是否为危险操作（确认按钮使用 destructive 样式）
        """
        dialog = Dialog(parent, title=title, description=description)
        dialog.set_confirm_text(confirm_text)
        dialog.set_cancel_text(cancel_text)
        dialog.set_confirm_variant("destructive" if destructive else "default")
        dialog.setWindowModality(Qt.WindowModality.ApplicationModal)
        result = dialog.exec_confirm()
        dialog.deleteLater()
        return result


__all__ = ["Dialog", "ConfirmDialog"]
