"""复选框组件（shadcn/ui Checkbox，自绘以保证圆角与对勾清晰）。"""

from __future__ import annotations

from PySide6.QtCore import QRectF, QSize, Qt
from PySide6.QtGui import QColor, QPainter, QPaintEvent, QPen
from PySide6.QtWidgets import QAbstractButton, QSizePolicy, QWidget

from ui.theme import ThemeManager


class Checkbox(QAbstractButton):
    """shadcn 风格复选框：16px 圆角方框，选中时显示对勾。"""

    def __init__(
        self,
        text: str = "",
        parent: QWidget | None = None,
        *,
        checked: bool = False,
        disabled: bool = False,
        tooltip: str | None = None,
    ) -> None:
        super().__init__(parent)
        self.setText(text)
        self.setCheckable(True)
        self.setChecked(checked)
        self.setEnabled(not disabled)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        if tooltip:
            self.setToolTip(tooltip)
        self.setSizePolicy(QSizePolicy.Policy.Minimum, QSizePolicy.Policy.Fixed)
        ThemeManager.instance().theme_changed.connect(lambda _mode: self.update())
        self.toggled.connect(lambda _checked: self.update())

    def sizeHint(self) -> QSize:  # noqa: N802
        theme = ThemeManager.instance()
        box = 16
        width = box + (theme.spacing(2) if self.text() else 0)
        if self.text():
            width += self.fontMetrics().horizontalAdvance(self.text())
        return QSize(width, max(box, self.fontMetrics().height()))

    def paintEvent(self, event: QPaintEvent) -> None:  # noqa: N802
        del event
        theme = ThemeManager.instance()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        box_size = 16
        top = (self.height() - box_size) / 2
        rect = QRectF(0.5, top + 0.5, box_size - 1, box_size - 1)

        enabled = self.isEnabled()
        if not enabled:
            fill = QColor(theme.color("muted"))
            border = QColor(theme.color("border"))
            mark = QColor(theme.color("muted_foreground"))
        elif self.isChecked():
            fill = QColor(theme.color("primary"))
            border = QColor(theme.color("primary"))
            mark = QColor(theme.color("primary_foreground"))
        else:
            fill = QColor(theme.color("input"))
            border = QColor(theme.color("border_strong"))
            mark = QColor(theme.color("primary_foreground"))

        painter.setBrush(fill)
        painter.setPen(QPen(border, 1))
        painter.drawRoundedRect(rect, 4, 4)

        if self.isChecked():
            pen = QPen(mark, 2)
            pen.setCapStyle(Qt.PenCapStyle.RoundCap)
            pen.setJoinStyle(Qt.PenJoinStyle.RoundJoin)
            painter.setPen(pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawLine(QRectF(4, top + 8.5, 0, 0).topLeft(), QRectF(7, top + 11.5, 0, 0).topLeft())
            painter.drawLine(QRectF(7, top + 11.5, 0, 0).topLeft(), QRectF(12.5, top + 5, 0, 0).topLeft())

        if self.text():
            painter.setPen(QColor(theme.color("foreground") if enabled else theme.color("muted_foreground")))
            text_rect = QRectF(box_size + theme.spacing(2), 0, self.width() - box_size - theme.spacing(2), self.height())
            painter.drawText(text_rect, int(Qt.AlignmentFlag.AlignVCenter | Qt.AlignmentFlag.AlignLeft), self.text())
        painter.end()
