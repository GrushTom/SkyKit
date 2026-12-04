"""图片原尺寸查看、宽高比框选与一键缩放（shadcn/ui 风格设计系统）。

界面部分只负责交互；真正的裁剪 / 缩放算法在 :mod:`core.image_adjust` 中（可单独测试）。

视觉规范：
* 页面不调用 ``setStyleSheet``，文字用动态属性 ``role``（section / muted / caption /
  danger）着色；
* ``AspectCropView`` 的遮罩、选框边框、三分参考线与四角手柄全部从
  ``ThemeManager`` 取 token（overlay / ring / foreground），画布底色用
  ``drawBackground`` 以 background token 绘制（全局 QSS 未覆盖 QGraphicsView 背景）。
"""

from __future__ import annotations

from PIL import Image
from PySide6.QtCore import QPointF, QRectF, Qt, Signal
from PySide6.QtGui import QColor, QImage, QPainter, QPen, QPixmap
from PySide6.QtWidgets import (
    QFrame,
    QGraphicsPixmapItem,
    QGraphicsScene,
    QGraphicsView,
    QHBoxLayout,
    QLabel,
    QSizePolicy,
    QVBoxLayout,
    QWidget,
)

from core.image_adjust import (
    apply_crop,
    apply_stretch,
    aspect_for_kind,
    box_size,
    largest_centered_crop,
    normalize_crop,
    ratio_matches,
    selection_too_small,
    target_size_for,
)
from models.settings import ImageKind
from ui.components import Button, PrimaryButton
from ui.theme import ThemeManager
from utils.image_utils import ImageError, ensure_rgb

#: 选择框四角手柄的屏幕尺寸（像素）
HANDLE_SIZE = 10.0
#: 选择框的最小边长（图像像素）
MIN_BOX_SIDE = 8
#: 允许的缩放范围
ZOOM_MIN = 0.05
ZOOM_MAX = 12.0
#: 单击一次放大/缩小的倍率（Ctrl+滚轮按档位也是这个基数）
ZOOM_STEP = 1.2

_EDGE_CURSORS = {
    "tl": Qt.CursorShape.SizeFDiagCursor,
    "br": Qt.CursorShape.SizeFDiagCursor,
    "tr": Qt.CursorShape.SizeBDiagCursor,
    "bl": Qt.CursorShape.SizeBDiagCursor,
}


def _theme_color(name: str) -> QColor:
    """把主题 token 解析为 QColor（兼容 ``rgba(...)`` 形式的半透明色）。

    ``ThemeManager.color()`` 返回的是 CSS 字符串，而 ``QColor("rgba(...)")``
    在 Qt 中无效；半透明 token（如 overlay）必须在这里手工拆分。
    """
    value = ThemeManager.instance().color(name).strip()
    if value.startswith("rgba(") or value.startswith("rgb("):
        body = value[value.index("(") + 1 : value.rindex(")")]
        parts = [part.strip() for part in body.split(",")]
        try:
            red, green, blue = int(parts[0]), int(parts[1]), int(parts[2])
            alpha = int(round(float(parts[3]) * 255)) if len(parts) > 3 else 255
        except (ValueError, IndexError):
            return QColor()
        return QColor(red, green, blue, max(0, min(255, alpha)))
    return QColor(value)


def _repolish(widget: QWidget) -> None:
    """动态属性变化后重新应用样式（无 QSS 时也不报错）。"""
    style = widget.style()
    style.unpolish(widget)
    style.polish(widget)
    widget.update()


def pil_to_pixmap(image: Image.Image) -> QPixmap:
    """把 PIL 图片转成 QPixmap（RGB888，复制数据避免悬垂缓冲）。"""
    if image.mode != "RGB":
        image = image.convert("RGB")
    data = image.tobytes()
    qimage = QImage(
        data,
        image.width,
        image.height,
        image.width * 3,
        QImage.Format.Format_RGB888,
    ).copy()
    return QPixmap.fromImage(qimage)


class AspectCropView(QGraphicsView):
    """按固定宽高比显示选择框的图片查看器。

    - 图片以 1:1 逻辑像素显示（可滚轮 / Ctrl+滚轮缩放）
    - 选择框锁定目标宽高比，可拖动整体移动、拖四角缩放、也可在空白处拖出新框
    """

    selection_changed = Signal(object)  # (left, top, right, bottom) 或 None
    zoom_changed = Signal(float)

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setObjectName("AspectCropView")
        self._scene = QGraphicsScene(self)
        self.setScene(self._scene)
        self._pixmap_item: QGraphicsPixmapItem | None = None
        self._ratio: float = 1.5
        self._box = QRectF()
        self._image_size = (0, 0)

        self._drag_mode: str | None = None  # "move" / "resize" / "new"
        self._handle = ""
        self._drag_origin = QPointF()
        self._box_origin = QRectF()
        self._anchor = QPointF()

        self.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        self.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
        self.setDragMode(QGraphicsView.DragMode.NoDrag)
        self.setTransformationAnchor(QGraphicsView.ViewportAnchor.AnchorUnderMouse)
        self.setResizeAnchor(QGraphicsView.ViewportAnchor.AnchorViewCenter)
        self.setFrameShape(QFrame.Shape.NoFrame)
        self.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignTop)
        self.setMouseTracking(True)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
        # 主题切换后画布底色 / 遮罩颜色需要重绘
        ThemeManager.instance().theme_changed.connect(self._on_theme_changed)

    # ------------------------------------------------------------------
    # 数据
    # ------------------------------------------------------------------

    @property
    def has_image(self) -> bool:
        return self._pixmap_item is not None

    @property
    def ratio(self) -> float:
        return self._ratio

    @property
    def image_size(self) -> tuple[int, int]:
        return self._image_size

    def set_image(self, pixmap: QPixmap, ratio: float | None = None) -> None:
        self._scene.clear()
        self._pixmap_item = self._scene.addPixmap(pixmap)
        self._pixmap_item.setTransformationMode(Qt.TransformationMode.SmoothTransformation)
        width, height = pixmap.width(), pixmap.height()
        self._scene.setSceneRect(QRectF(0, 0, width, height))
        self._image_size = (width, height)
        if ratio is not None and ratio > 0:
            self._ratio = float(ratio)
        self.reset_selection()
        self.zoom_actual()

    def set_ratio(self, ratio: float) -> None:
        if ratio <= 0:
            return
        if abs(float(ratio) - self._ratio) < 1e-6:
            return
        self._ratio = float(ratio)
        self.reset_selection()

    def reset_selection(self) -> None:
        width, height = self._image_size
        if width <= 0 or height <= 0:
            self._box = QRectF()
            self._emit_selection()
            return
        left, top, right, bottom = largest_centered_crop(width, height, self._ratio)
        self._box = QRectF(left, top, right - left, bottom - top)
        self._emit_selection()

    def set_selection(self, box: tuple[int, int, int, int] | None) -> None:
        if box is None or self._image_size == (0, 0):
            self._box = QRectF()
        else:
            left, top, right, bottom = normalize_crop(box, self._image_size, self._ratio)
            self._box = QRectF(left, top, right - left, bottom - top)
        self._emit_selection()

    def selection(self) -> tuple[int, int, int, int] | None:
        if self._box.isEmpty() or self._image_size == (0, 0):
            return None
        left = int(round(self._box.left()))
        top = int(round(self._box.top()))
        right = int(round(self._box.right()))
        bottom = int(round(self._box.bottom()))
        if right - left < 1 or bottom - top < 1:
            return None
        return left, top, right, bottom

    # ------------------------------------------------------------------
    # 缩放
    # ------------------------------------------------------------------

    def zoom_percent(self) -> float:
        return float(self.transform().m11()) * 100.0

    def zoom_actual(self) -> None:
        """1 图像像素 = 1 屏幕逻辑像素（原尺寸）。"""
        self.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignTop)
        self.resetTransform()
        self._emit_zoom()

    def zoom_fit(self) -> None:
        """整张图缩放到视口内（不放大超过 100%）。"""
        width, height = self._image_size
        if width <= 0 or height <= 0:
            return
        viewport = self.viewport().size()
        scale = min(viewport.width() / width, viewport.height() / height, 1.0)
        scale = max(scale, ZOOM_MIN)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.resetTransform()
        self.scale(scale, scale)
        self._emit_zoom()

    def set_zoom(self, scale: float) -> None:
        scale = max(ZOOM_MIN, min(ZOOM_MAX, float(scale)))
        self.resetTransform()
        self.scale(scale, scale)
        self._emit_zoom()

    def zoom_in(self) -> None:
        self._zoom_by(ZOOM_STEP)

    def zoom_out(self) -> None:
        self._zoom_by(1.0 / ZOOM_STEP)

    def _zoom_by(self, factor: float) -> None:
        self.set_zoom(self.transform().m11() * factor)

    def _emit_zoom(self) -> None:
        self.zoom_changed.emit(self.zoom_percent())

    # ------------------------------------------------------------------
    # 绘制
    # ------------------------------------------------------------------

    def _on_theme_changed(self, _mode: str) -> None:
        self.viewport().update()

    def drawBackground(self, painter: QPainter, rect: QRectF) -> None:  # noqa: N802
        """用主题 background token 绘制画布底色。"""
        painter.fillRect(rect, _theme_color("background"))
        super().drawBackground(painter, rect)

    def drawForeground(self, painter: QPainter, rect: QRectF) -> None:  # noqa: N802
        super().drawForeground(painter, rect)
        if self._box.isEmpty() or self._image_size == (0, 0):
            return
        scene_rect = self.sceneRect()
        scale = max(float(self.transform().m11()), 1e-6)
        painter.save()
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(_theme_color("overlay"))
        for region in (
            QRectF(
                scene_rect.left(),
                scene_rect.top(),
                scene_rect.width(),
                self._box.top() - scene_rect.top(),
            ),
            QRectF(
                scene_rect.left(),
                self._box.bottom(),
                scene_rect.width(),
                scene_rect.bottom() - self._box.bottom(),
            ),
            QRectF(
                scene_rect.left(),
                self._box.top(),
                self._box.left() - scene_rect.left(),
                self._box.height(),
            ),
            QRectF(
                self._box.right(),
                self._box.top(),
                scene_rect.right() - self._box.right(),
                self._box.height(),
            ),
        ):
            if region.width() > 0 and region.height() > 0:
                painter.drawRect(region)

        # 选框边框（主题 ring）
        pen = QPen(_theme_color("ring"))
        pen.setWidthF(max(1.0, 2.0 / scale))
        painter.setPen(pen)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.drawRect(self._box)

        # 三分参考线（foreground + 半透明）
        guide = _theme_color("foreground")
        guide.setAlpha(80)
        pen = QPen(guide)
        pen.setWidthF(max(1.0, 1.0 / scale))
        pen.setStyle(Qt.PenStyle.DashLine)
        painter.setPen(pen)
        for fraction in (1.0 / 3.0, 2.0 / 3.0):
            x = self._box.left() + self._box.width() * fraction
            painter.drawLine(QPointF(x, self._box.top()), QPointF(x, self._box.bottom()))
            y = self._box.top() + self._box.height() * fraction
            painter.drawLine(QPointF(self._box.left(), y), QPointF(self._box.right(), y))

        # 四角手柄（主题 foreground）
        handle = HANDLE_SIZE / scale
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(_theme_color("foreground"))
        for point in self._corner_points().values():
            painter.drawRect(
                QRectF(point.x() - handle / 2.0, point.y() - handle / 2.0, handle, handle)
            )
        painter.restore()

    # ------------------------------------------------------------------
    # 鼠标
    # ------------------------------------------------------------------

    def mousePressEvent(self, event) -> None:  # noqa: N802
        if self._pixmap_item is None or event.button() != Qt.MouseButton.LeftButton:
            super().mousePressEvent(event)
            return
        pos = self.mapToScene(event.position().toPoint())
        handle = self._hit_handle(pos)
        self._drag_origin = pos
        self._box_origin = QRectF(self._box)
        if handle:
            self._drag_mode = "resize"
            self._handle = handle
        elif self._box.contains(pos):
            self._drag_mode = "move"
        else:
            self._drag_mode = "new"
            self._anchor = self._clamp_point(pos)
        self.viewport().setCursor(Qt.CursorShape.ClosedHandCursor)
        event.accept()

    def mouseMoveEvent(self, event) -> None:  # noqa: N802
        pos = self.mapToScene(event.position().toPoint())
        if self._drag_mode is not None and (event.buttons() & Qt.MouseButton.LeftButton):
            if self._drag_mode == "move":
                self._box = self._clamp_rect(
                    self._box_origin.translated(pos - self._drag_origin)
                )
            elif self._drag_mode == "new":
                self._box = self._box_from_anchor(self._anchor, pos)
            elif self._drag_mode == "resize":
                self._box = self._box_from_anchor(self._anchor, pos)
            self._emit_selection()
            self.viewport().update()
            event.accept()
            return

        handle = self._hit_handle(pos)
        if handle:
            self.viewport().setCursor(_EDGE_CURSORS[handle])
        elif self._box.contains(pos):
            self.viewport().setCursor(Qt.CursorShape.SizeAllCursor)
        else:
            self.viewport().setCursor(Qt.CursorShape.CrossCursor)
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event) -> None:  # noqa: N802
        if self._drag_mode is not None and event.button() == Qt.MouseButton.LeftButton:
            self._drag_mode = None
            self._handle = ""
            self._box = self._clamp_rect(self._box)
            self._emit_selection()
            self.viewport().setCursor(Qt.CursorShape.CrossCursor)
            event.accept()
            return
        super().mouseReleaseEvent(event)

    def wheelEvent(self, event) -> None:  # noqa: N802
        if event.modifiers() & Qt.KeyboardModifier.ControlModifier:
            steps = event.angleDelta().y() / 120.0
            if steps:
                self._zoom_by(1.2**steps)
            event.accept()
            return
        super().wheelEvent(event)

    # ------------------------------------------------------------------
    # 几何辅助
    # ------------------------------------------------------------------

    def _corner_points(self) -> dict[str, QPointF]:
        box = self._box
        return {
            "tl": QPointF(box.left(), box.top()),
            "tr": QPointF(box.right(), box.top()),
            "br": QPointF(box.right(), box.bottom()),
            "bl": QPointF(box.left(), box.bottom()),
        }

    def _hit_handle(self, pos: QPointF) -> str:
        if self._box.isEmpty():
            return ""
        scale = max(float(self.transform().m11()), 1e-6)
        tolerance = (HANDLE_SIZE * 1.4) / scale
        for name, point in self._corner_points().items():
            if abs(pos.x() - point.x()) <= tolerance and abs(pos.y() - point.y()) <= tolerance:
                return name
        return ""

    def _clamp_point(self, point: QPointF) -> QPointF:
        width, height = self._image_size
        return QPointF(
            min(max(point.x(), 0.0), float(width)),
            min(max(point.y(), 0.0), float(height)),
        )

    def _box_from_anchor(self, anchor: QPointF, pos: QPointF) -> QRectF:
        """从固定角 anchor 拖到 pos，生成锁定宽高比的矩形。"""
        dx = pos.x() - anchor.x()
        dy = pos.y() - anchor.y()
        width = max(abs(dx), float(MIN_BOX_SIDE))
        height = max(abs(dy), float(MIN_BOX_SIDE))
        if width / height > self._ratio:
            height = width / self._ratio
        else:
            width = height * self._ratio
        min_width = max(float(MIN_BOX_SIDE), MIN_BOX_SIDE * self._ratio)
        if width < min_width:
            width = min_width
            height = width / self._ratio
        left = anchor.x() - width if dx < 0 else anchor.x()
        top = anchor.y() - height if dy < 0 else anchor.y()
        return self._clamp_rect(QRectF(left, top, width, height))

    def _clamp_rect(self, box: QRectF) -> QRectF:
        width, height = self._image_size
        box_width = max(box.width(), 1.0)
        box_height = max(box.height(), 1.0)
        if box_width > width:
            box_width = float(width)
            box_height = box_width / self._ratio
        if box_height > height:
            box_height = float(height)
            box_width = box_height * self._ratio
        left = min(max(box.x(), 0.0), max(float(width) - box_width, 0.0))
        top_ = min(max(box.y(), 0.0), max(float(height) - box_height, 0.0))
        return QRectF(left, top_, box_width, box_height)

    def _emit_selection(self) -> None:
        self.selection_changed.emit(self.selection())


class ImageEditorWidget(QWidget):
    """「图片调整」页：原尺寸查看 + 比例框选 + 一键裁剪 / 缩放。"""

    #: 用户确认应用后的图片（PIL.Image，已裁剪/缩放）
    edit_applied = Signal(object)
    #: 用户点「恢复原图」
    revert_requested = Signal()
    #: 用户点「返回 3D 预览」
    back_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._image: Image.Image | None = None
        self._kind: ImageKind = ImageKind.AUTO
        self._ratio: float = 1.5
        self._face_size: int = 1024
        self._adjusted: bool = False
        self._busy: bool = False
        self._build_ui()

    # ------------------------------------------------------------------
    # 界面
    # ------------------------------------------------------------------

    def _build_ui(self) -> None:
        theme = ThemeManager.instance()
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(theme.spacing(2))

        header = QHBoxLayout()
        title = QLabel("图片调整")
        title.setProperty("role", "section")
        self._zoom_label = QLabel("缩放：—")
        self._zoom_label.setProperty("role", "caption")
        header.addWidget(title)
        header.addStretch(1)
        header.addWidget(self._zoom_label)
        root.addLayout(header)

        self._image_info = QLabel("尚未导入图片")
        self._image_info.setProperty("role", "muted")
        self._image_info.setWordWrap(True)
        root.addWidget(self._image_info)

        self._target_info = QLabel("")
        self._target_info.setProperty("role", "caption")
        self._target_info.setWordWrap(True)
        root.addWidget(self._target_info)

        self._view = AspectCropView()
        self._view.setMinimumHeight(360)
        self._view.selection_changed.connect(self._on_selection_changed)
        self._view.zoom_changed.connect(self._on_zoom_changed)

        root.addWidget(self._build_toolbar())
        root.addWidget(self._view, 1)

        self._selection_label = QLabel("")
        self._selection_label.setProperty("role", "caption")
        self._selection_label.setWordWrap(True)
        root.addWidget(self._selection_label)

        actions = QHBoxLayout()
        actions.setSpacing(theme.spacing(2))
        self._apply_button = PrimaryButton("应用调整", full_width=False)
        self._apply_button.setObjectName("applyButton")
        self._apply_button.setEnabled(False)
        self._apply_button.setToolTip("把当前选框裁剪并缩放到目标尺寸，然后作为转换输入")
        self._revert_button = Button("恢复原图", variant="outline")
        self._revert_button.setObjectName("revertButton")
        self._back_button = Button("返回 3D 预览", variant="ghost")
        self._back_button.setObjectName("backButton")
        actions.addWidget(self._apply_button)
        actions.addWidget(self._revert_button)
        actions.addWidget(self._back_button)
        actions.addStretch(1)
        root.addLayout(actions)

        self._hint_label = QLabel("")
        self._hint_label.setProperty("role", "caption")
        self._hint_label.setWordWrap(True)
        root.addWidget(self._hint_label)

        self._apply_button.clicked.connect(self._on_apply_clicked)
        self._revert_button.clicked.connect(self.revert_requested.emit)
        self._back_button.clicked.connect(self.back_requested.emit)

    def _build_toolbar(self) -> QWidget:
        theme = ThemeManager.instance()
        bar = QFrame(self)
        bar.setObjectName("Toolbar")
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(
            theme.spacing(3), theme.spacing(2), theme.spacing(3), theme.spacing(2)
        )
        layout.setSpacing(theme.spacing(2))

        def add_button(
            text: str,
            slot,
            tooltip: str = "",
            *,
            object_name: str,
            variant: str = "secondary",
        ) -> Button:
            button = Button(text, bar, variant=variant, size="sm")
            button.setObjectName(object_name)
            if tooltip:
                button.setToolTip(tooltip)
            button.clicked.connect(slot)
            layout.addWidget(button)
            return button

        self._zoom_actual_button = add_button(
            "100% 原尺寸",
            self._view.zoom_actual,
            "按图片原始像素显示（可滚动查看）",
            object_name="zoomActualButton",
            variant="ghost",
        )
        self._zoom_fit_button = add_button(
            "适应窗口",
            self._view.zoom_fit,
            "缩放整张图到窗口内",
            object_name="fitButton",
            variant="ghost",
        )
        layout.addSpacing(theme.spacing(2))
        self._reset_selection_button = add_button(
            "按比例框选",
            self._view.reset_selection,
            "把选择框恢复为居中、符合比例的最大区域",
            object_name="ratioButton",
        )
        self._crop_button = add_button(
            "一键裁剪",
            self._on_crop_clicked,
            "按当前选框裁剪，并缩放到推荐输出尺寸",
            object_name="cropButton",
        )
        self._stretch_button = add_button(
            "一键缩放",
            self._on_stretch_clicked,
            "把整张图（不裁剪）拉伸到当前要求的宽高比",
            object_name="stretchButton",
        )
        layout.addStretch(1)
        return bar

    # ------------------------------------------------------------------
    # 对外接口
    # ------------------------------------------------------------------

    def set_image(
        self,
        image: Image.Image,
        kind: ImageKind = ImageKind.AUTO,
        face_size: int = 1024,
        *,
        adjusted: bool = False,
    ) -> None:
        """载入待调整图片（调用方负责在调整后重新调用并传 adjusted=True）。"""
        self._image = ensure_rgb(image)
        self._kind = kind
        self._face_size = int(face_size)
        self._adjusted = bool(adjusted)
        self._ratio = aspect_for_kind(kind)
        self._view.set_image(pil_to_pixmap(self._image), self._ratio)
        self._apply_button.setEnabled(True)
        self._update_labels()
        self._set_hint(self._default_hint())

    def set_target(self, kind: ImageKind, face_size: int) -> None:
        """图片类型 / 单面分辨率变化时更新目标比例与输出尺寸。"""
        if self._image is None:
            self._kind = kind
            self._face_size = int(face_size)
            return
        self._kind = kind
        self._face_size = int(face_size)
        ratio = aspect_for_kind(kind)
        if abs(ratio - self._ratio) > 1e-6:
            self._ratio = ratio
            self._view.set_ratio(ratio)
        self._update_labels()
        self._set_hint(self._default_hint())

    def set_busy(self, busy: bool) -> None:
        self._busy = bool(busy)
        for button in (
            self._apply_button,
            self._crop_button,
            self._stretch_button,
            self._reset_selection_button,
        ):
            button.setEnabled(not self._busy and self._image is not None)

    def current_image(self) -> Image.Image | None:
        return self._image

    def selection(self) -> tuple[int, int, int, int] | None:
        return self._view.selection()

    def target_size(self) -> tuple[int, int]:
        return target_size_for(self._ratio, self._face_size)

    def is_adjusted(self) -> bool:
        return self._adjusted

    # ------------------------------------------------------------------
    # 槽
    # ------------------------------------------------------------------

    def _on_selection_changed(self, box: object) -> None:
        self._update_selection_label()
        self._crop_button.setEnabled(bool(box) and not self._busy)

    def _on_zoom_changed(self, percent: float) -> None:
        self._zoom_label.setText(f"缩放：{percent:.0f}%")

    def _on_apply_clicked(self) -> None:
        self._emit_cropped()

    def _on_crop_clicked(self) -> None:
        self._emit_cropped()

    def _emit_cropped(self) -> None:
        if self._image is None:
            self._set_hint("请先导入图片。", error=True)
            return
        box = self._view.selection()
        if box is None:
            self._set_hint("请先在图片上拖出一个选择框。", error=True)
            return
        problem = selection_too_small(box)
        if problem:
            self._set_hint(problem, error=True)
            return
        try:
            target = target_size_for(self._ratio, self._face_size)
            image = apply_crop(self._image, box, target)
        except ImageError as exc:
            self._set_hint(str(exc), error=True)
            return
        if image.size == target:
            note = f"已按选框裁剪并缩放到 {target[0]}×{target[1]}。"
        else:
            note = (
                f"已按选框裁剪为 {image.width}×{image.height}"
                f"（选区小于目标 {target[0]}×{target[1]}，未放大以免模糊）。"
            )
        self.edit_applied.emit(image)
        self._set_hint(note)

    def _on_stretch_clicked(self) -> None:
        if self._image is None:
            self._set_hint("请先导入图片。", error=True)
            return
        try:
            target = target_size_for(self._ratio, self._face_size)
            image = apply_stretch(self._image, target)
        except ImageError as exc:
            self._set_hint(str(exc), error=True)
            return
        self.edit_applied.emit(image)
        self._set_hint(f"已把整张图拉伸到 {target[0]}×{target[1]}（比例已符合要求）。")

    # ------------------------------------------------------------------
    # 内部辅助
    # ------------------------------------------------------------------

    def _update_labels(self) -> None:
        if self._image is None:
            self._image_info.setText("尚未导入图片")
            self._target_info.setText("")
            self._selection_label.setText("")
            return
        width, height = self._image.size
        ratio_text = f"{width / height:.2f}:1"
        try:
            out_width, out_height = target_size_for(self._ratio, self._face_size)
        except ImageError:
            out_width = out_height = 0
        state = "（已调整）" if self._adjusted else ""
        self._image_info.setText(
            f"当前图片：{width}×{height} 像素（{ratio_text}）{state}"
        )
        self._target_info.setText(
            f"目标比例：{self._ratio:.2f}:1　·　单面 {self._face_size}px　·　"
            f"建议输出：{out_width}×{out_height}"
        )
        self._update_selection_label()

    def _update_selection_label(self) -> None:
        box = self._view.selection()
        if box is None:
            self._selection_label.setText("当前选框：无")
            return
        width, height = box_size(box)
        matches = ratio_matches(width, height, self._ratio)
        suffix = "" if matches else "（比例偏差较大，建议点「按比例框选」）"
        self._selection_label.setText(
            f"当前选框：({box[0]}, {box[1]}) → ({box[2]}, {box[3]})，"
            f"大小 {width}×{height} 像素{suffix}"
        )

    def _default_hint(self) -> str:
        if self._image is None:
            return ""
        width, height = self._image.size
        if ratio_matches(width, height, self._ratio):
            return (
                "当前图片宽高比已符合要求，可直接「应用调整」，也可在图片上拖动选择框"
                "只保留需要的区域。按住 Ctrl 滚动滚轮可缩放视图。"
            )
        return (
            f"当前图片比例 {width / height:.2f}:1 不符合 {self._ratio:.2f}:1 的要求：\n"
            "· 拖动选择框（或在空白处拖出新框）自由框选，再点「应用调整」裁剪为正确比例；\n"
            "· 或点「一键缩放」把整张图拉伸为正确比例（画面会被拉伸，可能变形）。"
        )

    def _set_hint(self, text: str, error: bool = False) -> None:
        """提示行：错误态用 role="danger"，正常态 role="caption"（全局 QSS 着色）。"""
        role = "danger" if error else "caption"
        if self._hint_label.property("role") != role:
            self._hint_label.setProperty("role", role)
            _repolish(self._hint_label)
        self._hint_label.setText(text)


__all__ = ["AspectCropView", "ImageEditorWidget", "pil_to_pixmap", "HANDLE_SIZE", "MIN_BOX_SIDE"]
