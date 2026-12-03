"""左侧设置面板。

本模块只负责界面与用户输入的收集，不做图片解码、不做文件 IO：

- 对外信号：import_requested / file_dropped / kind_changed / face_size_changed /
  settings_changed / generate_requested
- 对外方法：apply_settings / update_settings / set_image_info / set_detected_kind /
  clear_image / set_busy / current_kind / current_face_size / current_sky

全局深色主题 QSS 由主窗口统一设置；这里只给控件起 objectName
（DropArea / ImagePreview / PrimaryButton / Card / SectionTitle / HintLabel /
 DangerLabel），不设置全局样式。
"""

from __future__ import annotations

import os
from dataclasses import fields, replace

from PySide6.QtCore import QSize, Qt, QTime, Signal
from PySide6.QtGui import QColor, QFontMetrics, QPalette, QPixmap
from PySide6.QtWidgets import (
    QAbstractSpinBox,
    QComboBox,
    QDoubleSpinBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QScrollArea,
    QSizePolicy,
    QTimeEdit,
    QVBoxLayout,
    QWidget,
)

from fluent_blue import Button, Card, PrimaryButton, Switch

from models.settings import (
    BLEND_MODES,
    BLEND_MODE_LABELS_ZH,
    DEFAULT_FACE_SIZE,
    FACE_SIZES,
    IMAGE_KIND_CHOICES,
    IMAGE_KIND_LABELS_ZH,
    ImageKind,
    PackSettings,
    SkyProperties,
)

__all__ = ["SettingsPanel"]

#: 当前 models.settings.SkyProperties 的字段名集合。
#: 说明：并行开发中该模型去掉了 use_fade（OptiFine 要求始终写入四个淡入淡出时间），
#: 这里做兼容——字段存在时完全按契约读写，缺失时「昼夜淡入淡出」开关只控制
#: 时间框是否可编辑，update_settings 仍照常写入四个时间。
SKY_FIELD_NAMES: frozenset[str] = frozenset(f.name for f in fields(SkyProperties))
SKY_SUPPORTS_USE_FADE: bool = "use_fade" in SKY_FIELD_NAMES

#: 允许导入的图片后缀（小写比较）
IMAGE_SUFFIXES: tuple[str, ...] = (".png", ".jpg", ".jpeg", ".webp")

#: 缩略图目标尺寸（等比缩放后放进固定高 180 的标签里）
PREVIEW_SIZE = QSize(300, 180)

#: 面板固定宽度
PANEL_WIDTH = 360

#: 时间框默认值（与 SkyProperties 的默认值保持一致）
DEFAULT_TIMES: dict[str, str] = {
    "start_fade_in": "06:00",
    "end_fade_in": "07:00",
    "start_fade_out": "18:00",
    "end_fade_out": "19:00",
}


# ---------------------------------------------------------------------------
# 小工具
# ---------------------------------------------------------------------------


def _is_supported_image(path: str) -> bool:
    """判断路径是否为支持的图片后缀（大小写不敏感）。"""
    return os.path.splitext(str(path))[1].lower() in IMAGE_SUFFIXES


def _first_local_file(mime) -> str | None:
    """从 QMimeData 里取第一条本地文件路径。"""
    if mime is None or not mime.hasUrls():
        return None
    for url in mime.urls():
        if url.isLocalFile():
            path = url.toLocalFile()
            if path:
                return path
    return None


def _repolish(widget: QWidget) -> None:
    """动态属性变化后重新应用样式（无 QSS 时也不报错）。"""
    style = widget.style()
    style.unpolish(widget)
    style.polish(widget)
    widget.update()


def _parse_time(text: str, fallback: str) -> QTime:
    """把 "HH:mm" 文本解析成 QTime，失败时退回默认值。"""
    value = str(text or "").strip()
    for fmt in ("HH:mm", "H:mm", "HH:mm:ss", "H:mm:ss"):
        parsed = QTime.fromString(value, fmt)
        if parsed.isValid():
            return parsed
    parsed = QTime.fromString(fallback, "HH:mm")
    return parsed if parsed.isValid() else QTime(0, 0)


# ---------------------------------------------------------------------------
# 面板
# ---------------------------------------------------------------------------


class SettingsPanel(QWidget):
    """左侧设置面板（导入区 + 功能设置 + 天空参数 + 制作按钮）。"""

    #: 用户点「选择图片」
    import_requested = Signal()
    #: 用户点「调整图片…」（打开原尺寸查看 / 比例框选页）
    adjust_requested = Signal()
    #: 用户在面板内拖入图片文件（绝对路径）
    file_dropped = Signal(str)
    #: 用户手动改了图片类型下拉（ImageKind.value 字符串）
    kind_changed = Signal(str)
    #: 用户改了单面分辨率
    face_size_changed = Signal(int)
    #: 天空参数任一项变化
    settings_changed = Signal()
    #: 用户点「制作图片」
    generate_requested = Signal()

    # ------------------------------------------------------------------
    # 构造
    # ------------------------------------------------------------------

    def __init__(self, settings: PackSettings | None = None, parent: QWidget | None = None) -> None:
        super().__init__(parent)

        self._settings: PackSettings = settings if settings is not None else PackSettings()
        self._has_image: bool = False
        self._busy: bool = False
        self._updating: bool = False
        self._drag_active: bool = False
        self._file_name: str = ""

        self._build_ui()
        self._connect_signals()

        # 初始化控件值（内部会 blockSignals，不会发出任何信号）
        self.apply_settings(self._settings)
        self.set_image_info()

    # ------------------------------------------------------------------
    # 界面搭建
    # ------------------------------------------------------------------

    def _build_ui(self) -> None:
        self.setObjectName("SettingsPanel")
        self.setFixedWidth(PANEL_WIDTH)
        self.setSizePolicy(QSizePolicy.Policy.Fixed, QSizePolicy.Policy.Expanding)
        self.setAcceptDrops(True)

        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        # 整个面板放进滚动区，小窗口下可以滚动
        self._scroll = QScrollArea(self)
        self._scroll.setObjectName("SettingsScroll")
        self._scroll.setWidgetResizable(True)
        self._scroll.setFrameShape(QFrame.Shape.NoFrame)
        self._scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        # 让拖拽事件冒泡到面板本身
        self._scroll.setAcceptDrops(False)
        self._scroll.viewport().setAcceptDrops(False)
        root.addWidget(self._scroll)

        content = QWidget()
        content.setObjectName("SettingsContent")
        content.setAcceptDrops(False)
        self._content_layout = QVBoxLayout(content)
        self._content_layout.setContentsMargins(12, 12, 12, 14)
        self._content_layout.setSpacing(12)
        self._scroll.setWidget(content)

        self._content_layout.addWidget(self._build_import_card())
        self._content_layout.addWidget(self._build_function_card())
        self._content_layout.addWidget(self._build_sky_card())
        self._content_layout.addWidget(self._build_generate_button())
        self._content_layout.addStretch(1)

    # -- 通用小构件 -----------------------------------------------------

    @staticmethod
    def _make_card(title: str = "", object_name: str = "Card") -> tuple[QWidget, QVBoxLayout]:
        """创建一个分组卡片，返回 (卡片, 竖向布局)。

        有标题时使用 Fluent Blue 的 ``Card``（由设计系统统一绘制背景/圆角/标题），
        没有标题（导入区）时保留可拖拽高亮的 QFrame。
        """
        if title:
            card = Card(title=title)
            card.setObjectName(object_name)
            return card, card.content_layout()

        card = QFrame()
        card.setObjectName(object_name)
        card.setFrameShape(QFrame.Shape.NoFrame)
        layout = QVBoxLayout(card)
        layout.setContentsMargins(12, 10, 12, 12)
        layout.setSpacing(8)
        return card, layout

    @staticmethod
    def _make_row(text: str, widget: QWidget, label_width: int = 86) -> QHBoxLayout:
        """一行「标签 + 控件」。"""
        row = QHBoxLayout()
        row.setContentsMargins(0, 0, 0, 0)
        row.setSpacing(8)
        label = QLabel(text)
        label.setMinimumWidth(label_width)
        label.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
        row.addWidget(label)
        row.addWidget(widget, 1)
        return row

    @staticmethod
    def _make_hint(text: str) -> QLabel:
        hint = QLabel(text)
        hint.setObjectName("HintLabel")
        hint.setWordWrap(True)
        return hint

    def _make_time_edit(self, name: str, value: str) -> QTimeEdit:
        edit = QTimeEdit()
        edit.setObjectName(name)
        edit.setDisplayFormat("HH:mm")
        edit.setButtonSymbols(QAbstractSpinBox.ButtonSymbols.NoButtons)
        edit.setTime(_parse_time(value, DEFAULT_TIMES.get(name, "00:00")))
        edit.setAlignment(Qt.AlignmentFlag.AlignCenter)
        edit.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        return edit

    # -- 1. 导入区 ------------------------------------------------------

    def _build_import_card(self) -> QWidget:
        card, layout = self._make_card("", object_name="DropArea")
        self._drop_area = card

        self._drop_title = QLabel("拖入图片或点击选择")
        self._drop_title.setObjectName("DropTitle")
        self._drop_title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._drop_title.setWordWrap(True)
        font = self._drop_title.font()
        if font.pointSize() > 0:
            font.setPointSize(font.pointSize() + 3)
        else:
            font.setPixelSize(max(font.pixelSize(), 16) + 4)
        font.setBold(True)
        self._drop_title.setFont(font)

        self._drop_subtitle = QLabel("支持 PNG / JPG / JPEG / WebP")
        self._drop_subtitle.setObjectName("HintLabel")
        self._drop_subtitle.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._drop_subtitle.setWordWrap(True)

        self._import_button = Button("选择图片", variant="outline")
        self._import_button.setObjectName("importButton")
        self._import_button.setToolTip("选择要转换的图片文件")

        self._adjust_button = Button("调整图片…", variant="secondary")
        self._adjust_button.setObjectName("adjustButton")
        self._adjust_button.setEnabled(False)
        self._adjust_button.setToolTip(
            "以原尺寸查看图片，拖框选择需要的区域，或一键缩放成正确比例"
        )

        import_row = QHBoxLayout()
        import_row.setContentsMargins(0, 0, 0, 0)
        import_row.setSpacing(8)
        import_row.addWidget(self._import_button, 3)
        import_row.addWidget(self._adjust_button, 2)

        self._preview = QLabel("尚未导入图片")
        self._preview.setObjectName("ImagePreview")
        self._preview.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._preview.setFixedHeight(PREVIEW_SIZE.height())
        self._preview.setMinimumWidth(PREVIEW_SIZE.width())
        self._preview.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        self._preview.setWordWrap(True)
        self._preview.setScaledContents(False)
        # 缩略图区域的深色底：QSS 若给 #ImagePreview 设了背景会覆盖这里，只作兜底
        self._preview.setAutoFillBackground(True)
        preview_palette = self._preview.palette()
        preview_palette.setColor(QPalette.ColorRole.Window, QColor(18, 20, 24))
        preview_palette.setColor(QPalette.ColorRole.WindowText, QColor(150, 155, 165))
        self._preview.setPalette(preview_palette)

        self._file_name_label = QLabel()
        self._file_name_label.setObjectName("FileNameLabel")
        self._file_name_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._file_name_label.setWordWrap(False)
        self._file_name_label.setVisible(False)

        self._size_label = QLabel()
        self._size_label.setObjectName("sizeLabel")
        self._size_label.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self._ratio_label = QLabel()
        self._ratio_label.setObjectName("ratioLabel")
        self._ratio_label.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self._kind_label = QLabel()
        self._kind_label.setObjectName("kindLabel")
        self._kind_label.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self._hint_label = QLabel()
        self._hint_label.setObjectName("HintLabel")
        self._hint_label.setWordWrap(True)
        self._hint_label.setVisible(False)

        layout.addWidget(self._drop_title)
        layout.addWidget(self._drop_subtitle)
        layout.addLayout(import_row)
        layout.addWidget(self._preview)
        layout.addWidget(self._file_name_label)
        layout.addWidget(self._size_label)
        layout.addWidget(self._ratio_label)
        layout.addWidget(self._kind_label)
        layout.addWidget(self._hint_label)

        for label in (self._size_label, self._ratio_label, self._kind_label):
            label.setVisible(False)

        return card

    # -- 2. 功能设置 ----------------------------------------------------

    def _build_function_card(self) -> QWidget:
        card, layout = self._make_card("功能设置")

        self._kind_combo = QComboBox()
        self._kind_combo.setObjectName("kindCombo")
        self._kind_combo.setSizeAdjustPolicy(
            QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon
        )
        self._kind_combo.setMinimumContentsLength(8)
        self._kind_combo.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        for kind in IMAGE_KIND_CHOICES:
            self._kind_combo.addItem(IMAGE_KIND_LABELS_ZH[kind.value], kind.value)
        self._kind_combo.setCurrentIndex(0)

        self._face_size_combo = QComboBox()
        self._face_size_combo.setObjectName("faceSizeCombo")
        self._face_size_combo.setSizeAdjustPolicy(
            QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon
        )
        self._face_size_combo.setMinimumContentsLength(8)
        self._face_size_combo.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        for size in FACE_SIZES:
            self._face_size_combo.addItem(f"{size} × {size}", size)
        self._face_size_combo.setCurrentIndex(max(0, self._face_size_combo.findData(DEFAULT_FACE_SIZE)))

        layout.addLayout(self._make_row("图片类型", self._kind_combo))
        layout.addLayout(self._make_row("单面像素大小", self._face_size_combo))
        layout.addWidget(self._make_hint("六个面会分别缩放到该尺寸，总图尺寸 = 3×单面 × 2×单面"))

        return card

    # -- 3. 天空参数 ----------------------------------------------------

    def _build_sky_card(self) -> QWidget:
        card, layout = self._make_card("天空参数（OptiFine）")

        self._blend_combo = QComboBox()
        self._blend_combo.setObjectName("blendCombo")
        self._blend_combo.setSizeAdjustPolicy(
            QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon
        )
        self._blend_combo.setMinimumContentsLength(8)
        self._blend_combo.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)
        for mode in BLEND_MODES:
            self._blend_combo.addItem(BLEND_MODE_LABELS_ZH.get(mode, mode), mode)
        add_index = self._blend_combo.findData("add")
        self._blend_combo.setCurrentIndex(add_index if add_index >= 0 else 0)

        self._rotate_check = Switch("跟随太阳旋转")
        self._rotate_check.setObjectName("rotateCheck")
        self._rotate_check.setChecked(True)

        self._speed_spin = QDoubleSpinBox()
        self._speed_spin.setObjectName("speedSpin")
        self._speed_spin.setRange(0.0, 16.0)
        self._speed_spin.setSingleStep(0.1)
        self._speed_spin.setDecimals(1)
        self._speed_spin.setValue(1.0)
        self._speed_spin.setAlignment(Qt.AlignmentFlag.AlignRight)
        self._speed_spin.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)

        self._fade_check = Switch("昼夜淡入淡出")
        self._fade_check.setObjectName("fadeCheck")
        self._fade_check.setChecked(True)

        self._start_in = self._make_time_edit("startFadeInEdit", DEFAULT_TIMES["start_fade_in"])
        self._end_in = self._make_time_edit("endFadeInEdit", DEFAULT_TIMES["end_fade_in"])
        self._start_out = self._make_time_edit("startFadeOutEdit", DEFAULT_TIMES["start_fade_out"])
        self._end_out = self._make_time_edit("endFadeOutEdit", DEFAULT_TIMES["end_fade_out"])
        self._time_edits: list[QTimeEdit] = [
            self._start_in,
            self._end_in,
            self._start_out,
            self._end_out,
        ]

        time_grid = QGridLayout()
        time_grid.setContentsMargins(0, 0, 0, 0)
        time_grid.setHorizontalSpacing(8)
        time_grid.setVerticalSpacing(6)
        rows: tuple[tuple[str, QTimeEdit], ...] = (
            ("日出开始", self._start_in),
            ("日出完成", self._end_in),
            ("日落开始", self._start_out),
            ("日落完成", self._end_out),
        )
        for row, (label_text, edit) in enumerate(rows):
            time_label = QLabel(label_text)
            time_label.setMinimumWidth(64)
            time_label.setAlignment(
                Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter
            )
            time_grid.addWidget(time_label, row, 0)
            time_grid.addWidget(edit, row, 1)
        time_grid.setColumnStretch(1, 1)

        # 天空参数总开关：关闭时隐藏下面的详细参数（参数值仍会写入资源包）
        self._sky_toggle = Switch("显示天空参数")
        self._sky_toggle.setObjectName("skyToggle")
        self._sky_toggle.setChecked(True)
        self._sky_toggle.setToolTip("关闭后隐藏天空参数；资源包仍按当前参数生成（默认值开箱可用）")

        self._sky_details = QWidget()
        details_layout = QVBoxLayout(self._sky_details)
        details_layout.setContentsMargins(0, 0, 0, 0)
        details_layout.setSpacing(8)
        details_layout.addLayout(self._make_row("混合模式", self._blend_combo))
        details_layout.addWidget(self._rotate_check)
        details_layout.addLayout(self._make_row("旋转速度", self._speed_spin))
        details_layout.addWidget(self._fade_check)
        details_layout.addLayout(time_grid)
        details_layout.addWidget(self._make_hint(self._fade_hint_text()))

        layout.addWidget(self._sky_toggle)
        layout.addWidget(self._sky_details)

        return card

    # -- 4. 制作按钮 ----------------------------------------------------

    def _build_generate_button(self) -> QWidget:
        self._generate_button = PrimaryButton("制作图片", size="large", full_width=True)
        self._generate_button.setObjectName("PrimaryButton")
        self._generate_button.setProperty("primary", True)
        self._generate_button.setEnabled(False)
        return self._generate_button

    # ------------------------------------------------------------------
    # 信号连接
    # ------------------------------------------------------------------

    def _connect_signals(self) -> None:
        self._import_button.clicked.connect(self._on_import_clicked)
        self._adjust_button.clicked.connect(self._on_adjust_clicked)
        self._generate_button.clicked.connect(self._on_generate_clicked)

        self._kind_combo.currentIndexChanged.connect(self._on_kind_index_changed)
        self._face_size_combo.currentIndexChanged.connect(self._on_face_size_index_changed)

        self._blend_combo.currentIndexChanged.connect(self._on_sky_changed)
        self._sky_toggle.toggled.connect(self._on_sky_toggle_toggled)
        self._rotate_check.toggled.connect(self._on_sky_changed)
        self._speed_spin.valueChanged.connect(self._on_sky_changed)
        self._fade_check.toggled.connect(self._on_fade_toggled)
        for edit in self._time_edits:
            edit.timeChanged.connect(self._on_sky_changed)

    # ------------------------------------------------------------------
    # 槽
    # ------------------------------------------------------------------

    def _on_import_clicked(self) -> None:
        if self._busy:
            return
        self.import_requested.emit()

    def _on_adjust_clicked(self) -> None:
        if self._busy or not self._has_image:
            return
        self.adjust_requested.emit()

    def _on_generate_clicked(self) -> None:
        if self._busy or not self._has_image:
            return
        self.generate_requested.emit()

    def _on_kind_index_changed(self, index: int) -> None:
        if self._updating:
            return
        value = self._kind_combo.itemData(index)
        if value is None:
            return
        self.kind_changed.emit(str(value))

    def _on_face_size_index_changed(self, index: int) -> None:
        if self._updating:
            return
        value = self._face_size_combo.itemData(index)
        if value is None:
            return
        self.face_size_changed.emit(int(value))

    def _on_sky_changed(self, *_args) -> None:
        if self._updating:
            return
        self.settings_changed.emit()

    def _on_fade_toggled(self, _checked: bool) -> None:
        self._apply_fade_enabled()
        if self._updating:
            return
        self.settings_changed.emit()

    def _on_sky_toggle_toggled(self, _checked: bool) -> None:
        self._apply_sky_details_visible()
        if self._updating:
            return
        self.settings_changed.emit()

    def _apply_sky_details_visible(self) -> None:
        if hasattr(self, "_sky_details"):
            self._sky_details.setVisible(self._sky_toggle.isChecked())

    # -- 供主窗口保存/恢复布局 ------------------------------------------

    def sky_details_visible(self) -> bool:
        toggle = getattr(self, "_sky_toggle", None)
        return bool(toggle is not None and toggle.isChecked())

    def set_sky_details_visible(self, visible: bool) -> None:
        toggle = getattr(self, "_sky_toggle", None)
        if toggle is None:
            return
        toggle.blockSignals(True)
        try:
            toggle.setChecked(bool(visible))
        finally:
            toggle.blockSignals(False)
        self._apply_sky_details_visible()

    # ------------------------------------------------------------------
    # 数据流
    # ------------------------------------------------------------------

    def apply_settings(self, settings: PackSettings) -> None:
        """用模型值刷新控件（期间不触发任何信号）。"""
        if settings is None:  # 防御性：契约要求传 PackSettings
            return
        self._settings = settings
        sky = settings.sky if isinstance(settings.sky, SkyProperties) else SkyProperties()

        blocked_widgets = self._blockable_widgets()
        previous_states = [widget.blockSignals(True) for widget in blocked_widgets]
        self._updating = True
        try:
            kind_value = settings.kind.value if isinstance(settings.kind, ImageKind) else str(settings.kind)
            self._select_combo_data(self._kind_combo, kind_value)
            self._select_combo_data(self._face_size_combo, int(settings.face_size))
            self._select_combo_data(self._blend_combo, str(sky.blend))
            self._rotate_check.setChecked(bool(sky.rotate))
            self._speed_spin.setValue(float(sky.speed))
            self._fade_check.setChecked(bool(getattr(sky, "use_fade", True)))
            self._start_in.setTime(_parse_time(sky.start_fade_in, DEFAULT_TIMES["start_fade_in"]))
            self._end_in.setTime(_parse_time(sky.end_fade_in, DEFAULT_TIMES["end_fade_in"]))
            self._start_out.setTime(_parse_time(sky.start_fade_out, DEFAULT_TIMES["start_fade_out"]))
            self._end_out.setTime(_parse_time(sky.end_fade_out, DEFAULT_TIMES["end_fade_out"]))
        finally:
            self._updating = False
            for widget, previous in zip(blocked_widgets, previous_states):
                widget.blockSignals(previous)
            self._apply_fade_enabled()
            self._update_generate_button()

    def update_settings(self, settings: PackSettings) -> PackSettings:
        """把界面当前值写回副本（kind / face_size / sky 以界面为准）。"""
        sky = SkyProperties(source=settings.sky.source, **self._sky_editable_kwargs())
        return replace(
            settings,
            kind=self.current_kind(),
            face_size=self.current_face_size(),
            sky=sky,
        )

    # -- 便捷读取 -------------------------------------------------------

    def current_kind(self) -> ImageKind:
        data = self._kind_combo.currentData()
        try:
            return ImageKind(str(data)) if data is not None else ImageKind.AUTO
        except ValueError:
            return ImageKind.AUTO

    def current_face_size(self) -> int:
        data = self._face_size_combo.currentData()
        try:
            return int(data)
        except (TypeError, ValueError):
            return DEFAULT_FACE_SIZE

    def current_sky(self) -> SkyProperties:
        base_sky = self._settings.sky if isinstance(self._settings, PackSettings) else SkyProperties()
        return SkyProperties(source=base_sky.source, **self._sky_editable_kwargs())

    # ------------------------------------------------------------------
    # 图片信息
    # ------------------------------------------------------------------

    def set_image_info(
        self,
        file_name: str = "",
        width: int = 0,
        height: int = 0,
        kind_text: str = "",
        thumbnail: QPixmap | None = None,
        hint: str = "",
    ) -> None:
        """刷新缩略图 / 文件名 / 尺寸 / 比例 / 类型 / 可选提示行。"""
        try:
            width = int(width)
            height = int(height)
        except (TypeError, ValueError):
            width, height = 0, 0
        has_image = width > 0 and height > 0
        self._has_image = has_image

        if has_image:
            if thumbnail is not None and not thumbnail.isNull():
                scaled = thumbnail.scaled(
                    PREVIEW_SIZE,
                    Qt.AspectRatioMode.KeepAspectRatio,
                    Qt.TransformationMode.SmoothTransformation,
                )
                self._preview.setPixmap(scaled)
                self._preview.setText("")
            else:
                self._preview.clear()
                self._preview.setText("（无缩略图）")

            self._set_file_name(str(file_name) if file_name else "未命名图片")
            self._size_label.setText(f"尺寸：{width}×{height}")
            self._ratio_label.setText(f"比例：{width / height:.2f}:1")
            self._kind_label.setText(f"类型：{kind_text}" if kind_text else "类型：未识别")
            for label in (
                self._file_name_label,
                self._size_label,
                self._ratio_label,
                self._kind_label,
            ):
                label.setVisible(True)
        else:
            self._preview.clear()
            self._preview.setText("尚未导入图片")
            self._file_name = ""
            self._file_name_label.setText("")
            self._file_name_label.setToolTip("")
            for label in (
                self._file_name_label,
                self._size_label,
                self._ratio_label,
                self._kind_label,
            ):
                label.setText("")
                label.setVisible(False)

        self._show_hint(hint)
        self._update_generate_button()

    def set_detected_kind(self, kind_value: str) -> None:
        """更新类型下拉到检测结果，但不发 kind_changed。"""
        index = self._kind_combo.findData(str(kind_value))
        if index < 0:
            return
        self._kind_combo.blockSignals(True)
        try:
            self._kind_combo.setCurrentIndex(index)
        finally:
            self._kind_combo.blockSignals(False)

    def clear_image(self) -> None:
        """清空导入区，回到「尚未导入图片」占位状态。"""
        self._has_image = False
        self.set_image_info()

    def set_busy(self, busy: bool) -> None:
        """转换中：禁用一切输入与制作按钮；结束后按是否有图片恢复。"""
        self._busy = bool(busy)
        interactive = not self._busy
        for widget in (
            self._import_button,
            self._adjust_button,
            self._kind_combo,
            self._face_size_combo,
            self._blend_combo,
            self._sky_toggle,
            self._rotate_check,
            self._speed_spin,
            self._fade_check,
        ):
            widget.setEnabled(interactive)
        self._apply_fade_enabled()
        self._generate_button.setText("处理中…" if self._busy else "制作图片")
        self._update_generate_button()

    # ------------------------------------------------------------------
    # 拖拽
    # ------------------------------------------------------------------

    def dragEnterEvent(self, event) -> None:  # noqa: N802 (Qt 命名)
        path = _first_local_file(event.mimeData())
        if path is None:
            event.ignore()
            return
        event.acceptProposedAction()
        # 高亮边框：动态属性 + 重新 polish，QSS 有对应选择器就生效
        self._set_drag_active(True)

    def dragMoveEvent(self, event) -> None:  # noqa: N802
        if _first_local_file(event.mimeData()) is None:
            event.ignore()
            return
        event.acceptProposedAction()

    def dragLeaveEvent(self, event) -> None:  # noqa: N802
        self._set_drag_active(False)
        super().dragLeaveEvent(event)

    def dropEvent(self, event) -> None:  # noqa: N802
        self._set_drag_active(False)
        path = _first_local_file(event.mimeData())
        if path is None:
            event.ignore()
            return
        event.acceptProposedAction()
        if _is_supported_image(path):
            self._show_hint("")
            # Qt 在 Windows 上给出 "C:/dir/a.png" 形式，归一化成系统分隔符后再交给主窗口
            self.file_dropped.emit(os.path.normpath(path))
        else:
            # 不弹窗：用提示行说明原因，已有图片保留不清空
            name = os.path.basename(path) or path
            self._show_hint(f"不支持的文件格式：{name}", error=True)
            if not self._has_image:
                self._preview.clear()
                self._preview.setText("尚未导入图片")

    def _set_drag_active(self, active: bool) -> None:
        active = bool(active)
        if self._drag_active == active:
            return
        self._drag_active = active
        self._drop_area.setProperty("dragActive", active)
        _repolish(self._drop_area)

    # ------------------------------------------------------------------
    # 内部辅助
    # ------------------------------------------------------------------

    def _blockable_widgets(self) -> list[QWidget]:
        """apply_settings 期间需要屏蔽信号的全部输入控件。"""
        return [
            self._kind_combo,
            self._face_size_combo,
            self._blend_combo,
            self._rotate_check,
            self._speed_spin,
            self._fade_check,
            *self._time_edits,
        ]

    @staticmethod
    def _select_combo_data(combo: QComboBox, data) -> None:
        index = combo.findData(data)
        if index >= 0:
            combo.setCurrentIndex(index)

    def _current_blend(self) -> str:
        data = self._blend_combo.currentData()
        mode = str(data) if data is not None else "add"
        return mode if mode in BLEND_MODES else "add"

    def _sky_editable_kwargs(self) -> dict[str, object]:
        """按界面当前值构造 SkyProperties 的关键字参数（自动适配 use_fade 字段）。"""
        kwargs: dict[str, object] = {
            "blend": self._current_blend(),
            "rotate": self._rotate_check.isChecked(),
            "speed": float(self._speed_spin.value()),
            "start_fade_in": self._start_in.time().toString("HH:mm"),
            "end_fade_in": self._end_in.time().toString("HH:mm"),
            "start_fade_out": self._start_out.time().toString("HH:mm"),
            "end_fade_out": self._end_out.time().toString("HH:mm"),
        }
        if SKY_SUPPORTS_USE_FADE:
            kwargs["use_fade"] = self._fade_check.isChecked()
        return kwargs

    @staticmethod
    def _fade_hint_text() -> str:
        if SKY_SUPPORTS_USE_FADE:
            return "关闭淡入淡出后天空全天可见"
        # 模型没有 use_fade 字段：OptiFine 需要始终写入四个时间
        return "OptiFine 需要淡入淡出时间：取消勾选只会锁定上面的时间框"

    def _apply_fade_enabled(self) -> None:
        enabled = self._fade_check.isChecked() and not self._busy
        for edit in self._time_edits:
            edit.setEnabled(enabled)

    def _update_generate_button(self) -> None:
        self._generate_button.setEnabled(self._has_image and not self._busy)
        self._adjust_button.setEnabled(self._has_image and not self._busy)

    def _set_file_name(self, name: str) -> None:
        self._file_name = str(name)
        self._file_name_label.setToolTip(self._file_name)
        self._apply_elided_file_name()

    def _apply_elided_file_name(self) -> None:
        if not self._file_name:
            self._file_name_label.setText("")
            return
        available = self._file_name_label.width()
        if available < 80:
            available = PREVIEW_SIZE.width()
        metrics = QFontMetrics(self._file_name_label.font())
        self._file_name_label.setText(
            metrics.elidedText(self._file_name, Qt.TextElideMode.ElideMiddle, available)
        )

    def _show_hint(self, text: str = "", error: bool = False) -> None:
        text = str(text or "").strip()
        target_name = "DangerLabel" if (text and error) else "HintLabel"
        if self._hint_label.objectName() != target_name:
            self._hint_label.setObjectName(target_name)
            _repolish(self._hint_label)
        self._hint_label.setText(text)
        self._hint_label.setVisible(bool(text))

    # ------------------------------------------------------------------
    # 事件
    # ------------------------------------------------------------------

    def resizeEvent(self, event) -> None:  # noqa: N802
        super().resizeEvent(event)
        if self._file_name:
            self._apply_elided_file_name()
