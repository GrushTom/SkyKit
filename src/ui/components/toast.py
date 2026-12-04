"""Toast 浮层提示（shadcn/ui Toast）。

Toast 显示在父控件右上角，通过 ``QGraphicsOpacityEffect`` + ``QPropertyAnimation``
淡入淡出，显示完毕后自动销毁；多条提示纵向堆叠、互不覆盖。

外观完全来自全局 QSS 的 ``QFrame#Toast``：成功 / 错误通过 ``toastKind``
动态属性区分描边色，组件内不写任何样式表。

用法::

    from ui.components.toast import toast

    toast(parent, "导出成功", "success")
"""

from __future__ import annotations

from PySide6.QtCore import QEasingCurve, QEvent, QObject, QPropertyAnimation, QTimer, Qt, Signal
from PySide6.QtWidgets import (
    QFrame,
    QGraphicsOpacityEffect,
    QHBoxLayout,
    QLabel,
    QWidget,
)

from ui.icons import icon as make_icon
from ui.theme import ThemeManager

#: 支持的 Toast 类型
KINDS: tuple[str, ...] = ("default", "success", "error")

_FADE_IN_MS = 160
_FADE_OUT_MS = 220

#: kind -> 语义 role（供全局 QSS / 无障碍使用）
_ROLE_BY_KIND: dict[str, str] = {"default": "caption", "success": "success", "error": "danger"}

#: kind -> (图标名, 颜色 token)
_ICON_BY_KIND: dict[str, tuple[str, str]] = {
    "default": ("sparkles", "foreground"),
    "success": ("check", "success"),
    "error": ("x", "destructive"),
}


class Toast(QFrame):
    """单条 Toast 浮层（一般由 :class:`ToastManager` 创建）。"""

    #: 淡出并销毁前发出，携带自身引用
    closed = Signal(object)

    def __init__(
        self,
        parent: QWidget,
        text: str,
        kind: str = "default",
        duration_ms: int = 2600,
    ) -> None:
        if kind not in KINDS:
            raise ValueError(f"未知 Toast 类型：{kind!r}（可用：{KINDS}）")
        super().__init__(parent)
        self.setObjectName("Toast")
        self.setProperty("toastKind", kind)
        self.setProperty("role", _ROLE_BY_KIND[kind])
        self.setAttribute(Qt.WidgetAttribute.WA_StyledBackground, True)
        self.setMaximumWidth(400)

        theme = ThemeManager.instance()
        layout = QHBoxLayout(self)
        layout.setContentsMargins(theme.spacing(3), theme.spacing(2), theme.spacing(3), theme.spacing(2))
        layout.setSpacing(theme.spacing(2))

        icon_name, color_token = _ICON_BY_KIND[kind]
        self._icon = QLabel(self)
        self._icon.setPixmap(make_icon(icon_name, color=theme.color(color_token), size=16).pixmap(16, 16))
        self._icon.setFixedSize(16, 16)
        self._icon.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self._label = QLabel(text, self)
        self._label.setWordWrap(True)
        self._label.setMaximumWidth(320)

        layout.addWidget(self._icon, 0, Qt.AlignmentFlag.AlignTop)
        layout.addWidget(self._label, 1)

        self._duration_ms = max(0, int(duration_ms))
        self._dismissing = False

        self._effect = QGraphicsOpacityEffect(self)
        self._effect.setOpacity(0.0)
        self.setGraphicsEffect(self._effect)

        self._fade_in = QPropertyAnimation(self._effect, b"opacity", self)
        self._fade_in.setDuration(_FADE_IN_MS)
        self._fade_in.setStartValue(0.0)
        self._fade_in.setEndValue(1.0)
        self._fade_in.setEasingCurve(QEasingCurve.Type.OutCubic)
        self._fade_in.finished.connect(self._on_fade_in_finished)

        self._fade_out = QPropertyAnimation(self._effect, b"opacity", self)
        self._fade_out.setDuration(_FADE_OUT_MS)
        self._fade_out.setStartValue(1.0)
        self._fade_out.setEndValue(0.0)
        self._fade_out.setEasingCurve(QEasingCurve.Type.InCubic)
        self._fade_out.finished.connect(self._finish)

        self._hold_timer = QTimer(self)
        self._hold_timer.setSingleShot(True)
        self._hold_timer.timeout.connect(self.dismiss)

    # ------------------------------------------------------------------ API
    @property
    def text(self) -> str:
        """提示文字。"""
        return self._label.text()

    def set_text(self, text: str) -> None:
        """更新提示文字。"""
        self._label.setText(text)
        self.adjustSize()

    def start(self) -> None:
        """显示并开始淡入计时。"""
        self.adjustSize()
        self.show()
        self.raise_()
        self._fade_in.start()

    def dismiss(self) -> None:
        """立即开始淡出（可重复调用）。"""
        if self._dismissing:
            return
        self._dismissing = True
        self._hold_timer.stop()
        self._fade_in.stop()
        self._fade_out.setStartValue(float(self._effect.opacity()))
        self._fade_out.start()

    # ------------------------------------------------------------------ 内部
    def _on_fade_in_finished(self) -> None:
        hold = max(300, self._duration_ms - _FADE_IN_MS - _FADE_OUT_MS)
        self._hold_timer.start(hold)

    def _finish(self) -> None:
        self.hide()
        self.closed.emit(self)
        self.deleteLater()


class ToastManager(QObject):
    """Toast 的堆叠、定位与清理（进程内单例，类方法可直接调用）。"""

    _instance: "ToastManager | None" = None

    def __init__(self) -> None:
        super().__init__()
        self._toasts: list[Toast] = []
        self._parents: list[QWidget] = []

    # ------------------------------------------------------------------ 单例
    @classmethod
    def instance(cls) -> "ToastManager":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    @classmethod
    def show_message(
        cls,
        parent: QWidget,
        text: str,
        kind: str = "default",
        duration_ms: int = 2600,
    ) -> Toast:
        """在 parent 右上角显示一条 Toast，返回实例（无需保存，会自动销毁）。"""
        return cls.instance().show(parent, text, kind=kind, duration_ms=duration_ms)

    # ------------------------------------------------------------------ 实例 API
    def show(
        self,
        parent: QWidget,
        text: str,
        kind: str = "default",
        duration_ms: int = 2600,
    ) -> Toast:
        """创建并立即显示一条 Toast。"""
        if parent is None:
            raise ValueError("Toast 需要父控件以确定显示位置")
        toast = Toast(parent, text, kind=kind, duration_ms=duration_ms)
        toast.closed.connect(self._on_closed)
        toast.destroyed.connect(lambda *_: self._forget(toast))
        self._toasts.append(toast)
        if parent not in self._parents:
            parent.installEventFilter(self)
            self._parents.append(parent)
        toast.start()
        self._relayout(parent)
        return toast

    def active_toasts(self) -> tuple[Toast, ...]:
        """当前仍在显示（含淡出中）的 Toast。"""
        return tuple(self._toasts)

    def dismiss_all(self) -> int:
        """让所有 Toast 进入淡出，返回处理数量。"""
        toasts = list(self._toasts)
        for toast in toasts:
            toast.dismiss()
        return len(toasts)

    # ------------------------------------------------------------------ 内部
    def _relayout(self, parent: QWidget | None) -> None:
        """把某个父控件上的 Toast 从右上角向下依次排列。"""
        if parent is None:
            return
        theme = ThemeManager.instance()
        margin = theme.spacing(4)
        gap = theme.spacing(2)
        y = margin
        for toast in [item for item in self._toasts if item.parentWidget() is parent]:
            toast.adjustSize()
            x = parent.width() - toast.width() - margin
            toast.move(max(margin, x), y)
            toast.raise_()
            y += toast.height() + gap

    def _on_closed(self, toast: Toast) -> None:
        parent = toast.parentWidget()
        self._forget(toast)
        self._relayout(parent)

    def _forget(self, toast: Toast) -> None:
        """从活动列表中移除（closed 或 destroyed 时调用，均需幂等）。"""
        if toast in self._toasts:
            self._toasts.remove(toast)
        for parent in list(self._parents):
            if not any(item.parentWidget() is parent for item in self._toasts):
                try:
                    parent.removeEventFilter(self)
                except RuntimeError:
                    pass
                self._parents.remove(parent)

    # ------------------------------------------------------------------ 事件
    def eventFilter(self, watched: QObject, event: QEvent) -> bool:
        """父控件尺寸变化时重新排列 Toast。"""
        if event.type() in (QEvent.Type.Resize, QEvent.Type.Show) and watched in self._parents:
            self._relayout(watched)  # type: ignore[arg-type]
        return super().eventFilter(watched, event)


def toast(parent: QWidget, text: str, kind: str = "default") -> Toast:
    """便捷函数：在 parent 右上角显示一条 Toast。"""
    return ToastManager.show_message(parent, text, kind=kind)


__all__ = ["KINDS", "Toast", "ToastManager", "toast"]
