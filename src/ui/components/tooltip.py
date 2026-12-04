"""工具提示组件（shadcn/ui Tooltip）。

实现方式：给目标控件安装事件过滤器，鼠标进入后延迟弹出无边框气泡；
气泡是一个 ``QLabel``（objectName ``Tooltip``、role ``caption``），
外观由全局 QSS 的 ``QLabel#Tooltip`` 统一定义，组件内不写任何样式表。

用法::

    from ui.components.tooltip import Tooltip

    Tooltip.attach(button, "保存当前设置")      # 类方法，返回实例
    tooltip = Tooltip(widget, "说明文字", 300)  # 或直接实例化
"""

from __future__ import annotations

from PySide6.QtCore import QEvent, QObject, QPoint, Qt, QTimer
from PySide6.QtGui import QGuiApplication
from PySide6.QtWidgets import QLabel, QWidget


class Tooltip(QObject):
    """挂载在控件上的悬停提示。

    :param widget: 触发提示的目标控件
    :param text: 提示文字
    :param delay_ms: 鼠标停留多久后弹出（毫秒）
    :param parent: QObject 父对象，默认挂到目标控件上
    """

    #: 挂在目标控件上的属性名，用于 attach 时复用/替换旧实例
    _OWNER_ATTR = "_shadcn_tooltip"

    def __init__(
        self,
        widget: QWidget,
        text: str,
        delay_ms: int = 400,
        parent: QObject | None = None,
    ) -> None:
        super().__init__(parent if parent is not None else widget)
        self._widget: QWidget | None = widget
        self._text = text
        self._delay_ms = max(0, int(delay_ms))
        self._bubble: QLabel | None = None

        self._timer = QTimer(self)
        self._timer.setSingleShot(True)
        self._timer.setInterval(self._delay_ms)
        self._timer.timeout.connect(self._popup)

        widget.installEventFilter(self)

    # ------------------------------------------------------------------ 配置
    @property
    def text(self) -> str:
        """当前提示文字。"""
        return self._text

    @property
    def delay_ms(self) -> int:
        """当前弹出延迟（毫秒）。"""
        return self._delay_ms

    def set_text(self, text: str) -> None:
        """更新提示文字；气泡正在显示时同步刷新其内容与位置。"""
        self._text = text
        if not text:
            self._hide()
            return
        if self._bubble is not None and self._bubble.isVisible():
            self._bubble.setText(text)
            self._bubble.adjustSize()
            self._bubble.move(self._bubble_position())

    def set_delay(self, delay_ms: int) -> None:
        """更新悬停延迟。"""
        self._delay_ms = max(0, int(delay_ms))
        self._timer.setInterval(self._delay_ms)

    def is_visible(self) -> bool:
        """气泡当前是否可见。"""
        return self._bubble is not None and self._bubble.isVisible()

    # ------------------------------------------------------------------ 生命周期
    @classmethod
    def attach(cls, widget: QWidget, text: str, delay_ms: int = 400) -> "Tooltip":
        """给控件挂载提示（重复调用会替换旧提示）。"""
        previous = getattr(widget, cls._OWNER_ATTR, None)
        if isinstance(previous, Tooltip):
            previous.detach()
        tooltip = cls(widget, text, delay_ms)
        setattr(widget, cls._OWNER_ATTR, tooltip)
        return tooltip

    def detach(self) -> None:
        """移除事件过滤器并销毁气泡（可重复调用）。"""
        self._timer.stop()
        widget = self._widget
        if widget is not None:
            try:
                widget.removeEventFilter(self)
            except RuntimeError:  # 目标控件已被 Qt 销毁
                pass
            if getattr(widget, self._OWNER_ATTR, None) is self:
                try:
                    delattr(widget, self._OWNER_ATTR)
                except AttributeError:
                    pass
        self._destroy_bubble()
        self._widget = None
        self.deleteLater()

    # ------------------------------------------------------------------ 内部
    def _ensure_bubble(self) -> QLabel | None:
        """惰性创建气泡（顶层 ToolTip 窗口，父对象仍是目标控件）。"""
        if self._bubble is not None:
            return self._bubble
        widget = self._widget
        if widget is None:
            return None
        bubble = QLabel(widget)
        bubble.setObjectName("Tooltip")
        bubble.setProperty("role", "caption")
        bubble.setWordWrap(True)
        bubble.setMaximumWidth(360)
        bubble.setTextFormat(Qt.TextFormat.PlainText)
        bubble.setWindowFlags(Qt.WindowType.ToolTip | Qt.WindowType.FramelessWindowHint)
        bubble.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        bubble.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        bubble.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        self._bubble = bubble
        return bubble

    def _popup(self) -> None:
        """定时器到期：显示气泡。"""
        widget = self._widget
        if widget is None or not self._text or not widget.isVisible():
            return
        bubble = self._ensure_bubble()
        if bubble is None:
            return
        bubble.setText(self._text)
        bubble.adjustSize()
        bubble.move(self._bubble_position())
        bubble.show()
        bubble.raise_()

    def _bubble_position(self) -> QPoint:
        """计算气泡的全局坐标：默认贴在控件下方，并夹在屏幕可用区域内。"""
        widget = self._widget
        bubble = self._bubble
        if widget is None or bubble is None:
            return QPoint(0, 0)

        top_left = widget.mapToGlobal(QPoint(0, 0))
        anchor = widget.mapToGlobal(QPoint(widget.width() // 2, widget.height()))
        x = anchor.x() - bubble.width() // 2
        y = anchor.y() + 8

        screen = QGuiApplication.screenAt(anchor) or QGuiApplication.primaryScreen()
        if screen is not None:
            area = screen.availableGeometry()
            x = max(area.left() + 4, min(x, area.right() - bubble.width() - 4))
            if y + bubble.height() > area.bottom() - 4:
                y = top_left.y() - bubble.height() - 8
            y = max(area.top() + 4, min(y, area.bottom() - bubble.height() - 4))
        return QPoint(x, y)

    def _hide(self) -> None:
        """隐藏气泡（保留对象以便下次复用）。"""
        self._timer.stop()
        if self._bubble is not None:
            self._bubble.hide()

    def _destroy_bubble(self) -> None:
        """销毁气泡对象。"""
        if self._bubble is not None:
            self._bubble.hide()
            self._bubble.deleteLater()
            self._bubble = None

    # ------------------------------------------------------------------ 事件
    def eventFilter(self, watched: QObject, event: QEvent) -> bool:
        """监听目标控件的进入 / 离开 / 隐藏 / 点击等事件。"""
        if watched is not self._widget:
            return super().eventFilter(watched, event)

        event_type = event.type()
        if event_type in (QEvent.Type.Enter, QEvent.Type.HoverEnter):
            self._timer.start(self._delay_ms)
        elif event_type in (
            QEvent.Type.Leave,
            QEvent.Type.HoverLeave,
            QEvent.Type.Hide,
            QEvent.Type.MouseButtonPress,
            QEvent.Type.Wheel,
            QEvent.Type.WindowDeactivate,
        ):
            self._hide()
        elif event_type == QEvent.Type.ToolTip:
            return True  # 屏蔽原生 QToolTip，统一使用自绘气泡
        elif event_type == QEvent.Type.Destroy:
            # 控件即将销毁：气泡会随父控件一起销毁，不再访问其包装对象
            self._timer.stop()
            self._bubble = None
            self._widget = None
            return False
        return super().eventFilter(watched, event)


def attach(widget: QWidget, text: str, delay_ms: int = 400) -> Tooltip:
    """便捷函数：给控件挂载悬停提示。"""
    return Tooltip.attach(widget, text, delay_ms)


__all__ = ["Tooltip", "attach"]
