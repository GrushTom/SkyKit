"""开关组件（shadcn/ui Switch）。

自绘：轨道 + 滑块，支持动画与主题切换。
"""

from __future__ import annotations

from PySide6.QtCore import QEasingCurve, QPropertyAnimation, QRectF, QSize, Qt, Property
from PySide6.QtGui import QColor, QPainter, QPaintEvent
from PySide6.QtWidgets import QAbstractButton, QSizePolicy, QWidget

from ui.theme import ThemeManager


class Switch(QAbstractButton):
    """shadcn 风格开关（勾选=开启）。"""

    def __init__(
        self,
        text: str = "",
        parent: QWidget | None = None,
        *,
        checked: bool = False,
        size: str = "md",
        tooltip: str | None = None,
    ) -> None:
        super().__init__(parent)
        self.setText(text)
        self.setCheckable(True)
        self.setChecked(checked)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        if tooltip:
            self.setToolTip(tooltip)
        self._size = size
        self._offset = 1.0 if checked else 0.0
        self._anim = QPropertyAnimation(self, b"offset", self)
        self._anim.setDuration(140)
        self._anim.setEasingCurve(QEasingCurve.Type.OutCubic)
        self.setSizePolicy(QSizePolicy.Policy.Minimum, QSizePolicy.Policy.Fixed)
        self.toggled.connect(self._animate)
        ThemeManager.instance().theme_changed.connect(lambda _mode: self.update())

    # ------------------------------------------------------------------ 动画
    def _animate(self, checked: bool) -> None:
        self._anim.stop()
        self._anim.setStartValue(self._offset)
        self._anim.setEndValue(1.0 if checked else 0.0)
        self._anim.start()

    def get_offset(self) -> float:
        return self._offset

    def set_offset(self, value: float) -> None:
        self._offset = max(0.0, min(1.0, float(value)))
        self.update()

    offset = Property(float, get_offset, set_offset)

    # ------------------------------------------------------------------ 绘制
    def sizeHint(self) -> QSize:  # noqa: N802
        theme = ThemeManager.instance()
        track_w = 36 if self._size != "sm" else 32
        track_h = 20 if self._size != "sm" else 18
        width = track_w + (theme.spacing(2) if self.text() else 0)
        if self.text():
            width += self.fontMetrics().horizontalAdvance(self.text())
        return QSize(width, max(track_h, self.fontMetrics().height()))

    def paintEvent(self, event: QPaintEvent) -> None:  # noqa: N802
        del event
        theme = ThemeManager.instance()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        track_w = 36 if self._size != "sm" else 32
        track_h = 20 if self._size != "sm" else 18
        top = (self.height() - track_h) / 2
        track = QRectF(0, top, track_w, track_h)

        enabled = self.isEnabled()
        if not enabled:
            track_color = QColor(theme.color("muted"))
            knob_color = QColor(theme.color("muted_foreground"))
        elif self.isChecked():
            track_color = QColor(theme.color("primary"))
            knob_color = QColor(theme.color("primary_foreground"))
        else:
            track_color = QColor(theme.color("input"))
            knob_color = QColor(theme.color("foreground"))

        # 未开启时画一圈描边，保证深色主题下也能看清轨道
        enabled_border = enabled and not self.isChecked()
        if enabled_border:
            painter.setPen(QColor(theme.color("border_strong")))
            painter.setBrush(track_color)
            painter.drawRoundedRect(track.adjusted(0.5, 0.5, -0.5, -0.5), track_h / 2, track_h / 2)
        else:
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(track_color)
            painter.drawRoundedRect(track, track_h / 2, track_h / 2)

        diameter = track_h - 4
        x = 2 + self._offset * (track_w - diameter - 4)
        painter.setBrush(knob_color)
        painter.drawEllipse(QRectF(x, top + 2, diameter, diameter))

        if self.text():
            painter.setPen(QColor(theme.color("foreground") if enabled else theme.color("muted_foreground")))
            text_rect = QRectF(track_w + theme.spacing(2), 0, self.width() - track_w - theme.spacing(2), self.height())
            painter.drawText(text_rect, int(Qt.AlignmentFlag.AlignVCenter | Qt.AlignmentFlag.AlignLeft), self.text())
        painter.end()
