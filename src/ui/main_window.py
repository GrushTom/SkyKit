"""主窗口：三栏布局、后台线程、结果展示与资源包导出。"""

from __future__ import annotations

import os
import sys
import traceback
from pathlib import Path
from typing import Any, Callable, Optional

from PIL import Image
from PySide6.QtCore import QSettings, QSize, Qt, QThread, QTimer, QUrl, Signal
from PySide6.QtGui import (
    QAction,
    QColor,
    QDesktopServices,
    QFont,
    QIcon,
    QImage,
    QKeySequence,
    QPixmap,
)
from PySide6.QtWidgets import (
    QApplication,
    QComboBox,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QProgressBar,
    QScrollArea,
    QSizePolicy,
    QSlider,
    QSplitter,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from fluent_blue import Button, Card, PrimaryButton, Switch, ThemeManager

from core.image_adjust import aspect_for_kind, ratio_matches
from core.image_detector import DetectionResult, detect_image
from core.image_loader import LoadedImage, load_image, load_pil
from core.optifine_converter import ConversionResult, convert_image
from core.pack_builder import (
    BuildResult,
    PackPlan,
    build_pack,
    cts_face_preview_text,
    export_cts_faces,
    plan_pack,
)
from models.settings import (
    DEFAULT_FACE_SIZE,
    FACE_LABELS_ZH,
    MC_VERSIONS,
    ImageKind,
    PackSettings,
    pack_format_for,
)
from ui.image_editor import ImageEditorWidget
from ui.preview_widget import PreviewWidget
from ui.settings_panel import SettingsPanel
from utils.image_utils import ImageError, human_size
from utils.validation import sanitize_file_stem, sanitize_pack_name, validate_pack_name

APP_TITLE = "MC 天空材质包工具"
APP_VERSION = "1.3.0"

#: 项目主页 / 反馈渠道
PROJECT_URL = "https://github.com/GrushTom/mcSkyOverlayMaker"
QQ_GROUP_URL = "https://qm.qq.com/q/P1frZn0QUg"
BLOG_URL = "https://blog.grushtom.com/"
BILIBILI_URL = "https://space.bilibili.com/306384186"


def assets_dir() -> Path:
    """返回资源目录（源码运行 / PyInstaller 打包后都可用）。"""
    bundled = getattr(sys, "_MEIPASS", None)
    if bundled:
        candidate = Path(bundled) / "assets"
        if candidate.is_dir():
            return candidate
    return Path(__file__).resolve().parents[2] / "assets"


def app_icon_path() -> Path:
    return assets_dir() / "icons" / "app_icon.png"


def app_icon() -> QIcon:
    path = app_icon_path()
    return QIcon(str(path)) if path.is_file() else QIcon()

#: 预览背景选项（与 preview.js 的 BG_MODES 对应）
PREVIEW_BACKGROUNDS: tuple[tuple[str, str], ...] = (
    ("checker", "棋盘格"),
    ("black", "纯黑"),
    ("gradient", "渐变"),
)


def _aspect_ratio_label(aspect: float) -> str:
    if abs(aspect - 2.0) < 1e-6:
        return "2:1（360° 全景）"
    if abs(aspect - 1.5) < 1e-6:
        return "3:2（立方体贴图 / 普通 3×2）"
    return f"{aspect:.2f}:1"


def aspect_mismatch_hint(width: int, height: int, kind: ImageKind) -> str:
    """根据目标类型生成中文比例提示（符合时返回正向说明）。"""
    if width <= 0 or height <= 0:
        return ""
    aspect = aspect_for_kind(kind)
    if ratio_matches(width, height, aspect):
        return f"宽高比符合要求（{_aspect_ratio_label(aspect)}）。"
    return (
        f"当前比例 {width / height:.2f}:1，不符合 {_aspect_ratio_label(aspect)} 的要求；"
        "可点左侧「调整图片…」在原尺寸视图中框选，或一键缩放成正确比例。"
    )


# ---------------------------------------------------------------------------
# 后台线程
# ---------------------------------------------------------------------------


class LoadWorker(QThread):
    """后台读取图片并识别类型。"""

    loaded = Signal(object, object)  # LoadedImage, DetectionResult
    failed = Signal(str)

    def __init__(self, path: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._path = path

    def run(self) -> None:  # noqa: D401 - QThread 入口
        try:
            loaded = load_image(self._path)
            detection = detect_image(loaded)
        except ImageError as exc:
            self.failed.emit(str(exc))
            return
        except Exception as exc:  # noqa: BLE001 - 兜底，界面上要显示原因
            self.failed.emit(f"读取图片时发生意外错误：{exc}")
            return
        self.loaded.emit(loaded, detection)


class ConvertWorker(QThread):
    """后台执行图片转换（避免阻塞界面）。"""

    progress_changed = Signal(int, str)
    converted = Signal(object)  # ConversionResult
    failed = Signal(str)

    def __init__(
        self,
        loaded: LoadedImage,
        settings: PackSettings,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._loaded = loaded
        self._settings = settings

    def run(self) -> None:  # noqa: D401
        def progress(value: int, message: str) -> None:
            if self.isInterruptionRequested():
                return
            self.progress_changed.emit(int(value), str(message))

        try:
            result = convert_image(self._loaded, self._settings, progress=progress)
        except ImageError as exc:
            self.failed.emit(str(exc))
            return
        except MemoryError:
            self.failed.emit("内存不足：请先缩小图片，或改用较小的单面分辨率后重试。")
            return
        except Exception as exc:  # noqa: BLE001
            detail = traceback.format_exc(limit=3)
            self.failed.emit(f"转换失败：{exc}\n{detail}")
            return
        self.converted.emit(result)


class ExportWorker(QThread):
    """后台生成资源包目录与 ZIP。"""

    progress_changed = Signal(int, str)
    exported = Signal(object)  # BuildResult
    failed = Signal(str)

    def __init__(
        self,
        result: ConversionResult,
        settings: PackSettings,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._result = result
        self._settings = settings

    def run(self) -> None:  # noqa: D401
        def progress(value: int, message: str) -> None:
            if self.isInterruptionRequested():
                return
            self.progress_changed.emit(int(value), str(message))

        try:
            build = build_pack(self._result.faces, self._settings, progress=progress)
        except ImageError as exc:
            self.failed.emit(str(exc))
            return
        except OSError as exc:
            self.failed.emit(f"写入文件失败：{exc}")
            return
        except Exception as exc:  # noqa: BLE001
            detail = traceback.format_exc(limit=3)
            self.failed.emit(f"生成资源包失败：{exc}\n{detail}")
            return
        self.exported.emit(build)


# ---------------------------------------------------------------------------
# 工具函数
# ---------------------------------------------------------------------------


def pil_to_pixmap(image: Image.Image, max_size: int = 320) -> QPixmap:
    """PIL 图片 -> QPixmap（先按最大边长缩放，保持比例）。"""
    preview = image.copy()
    preview.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
    if preview.mode not in ("RGB", "RGBA"):
        preview = preview.convert("RGBA")
    mode = "RGBA" if preview.mode == "RGBA" else "RGB"
    fmt = QImage.Format.Format_RGBA8888 if mode == "RGBA" else QImage.Format.Format_RGB888
    data = preview.tobytes("raw", mode)
    qimage = QImage(data, preview.width, preview.height, preview.width * len(mode), fmt)
    return QPixmap.fromImage(qimage.copy())


def default_output_dir() -> Path:
    """默认导出目录：优先「文档/MCSkyPack」，失败时退回当前目录下的 output。"""
    try:
        docs = Path.home() / "Documents"
        if docs.is_dir():
            return docs / "MCSkyPack"
    except OSError:
        pass
    return Path.cwd() / "output"


# ---------------------------------------------------------------------------
# 主窗口
# ---------------------------------------------------------------------------


class MainWindow(QMainWindow):
    """三栏式主界面。"""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._loaded: LoadedImage | None = None
        self._original_loaded: LoadedImage | None = None
        self._edited_image: Image.Image | None = None
        self._detection: DetectionResult | None = None
        self._result: ConversionResult | None = None
        self._plan: PackPlan | None = None
        self._worker: QThread | None = None
        self._busy = False

        self._settings = PackSettings()
        self._settings.sync_pack_format()
        self._settings.output_dir = str(default_output_dir())

        self.setWindowTitle(f"{APP_TITLE} v{APP_VERSION}")
        self.setWindowIcon(app_icon())
        self.setMinimumSize(QSize(1180, 760))
        self.resize(QSize(1500, 940))
        self.setAcceptDrops(True)
        self._ui_store = QSettings("GrushTom", "MCSkyPackTool")

        self._build_ui()
        self._build_actions()
        self._connect_signals()
        self._apply_theme()
        self._restore_ui_state()
        self._update_preview_options()
        self._refresh_export_state()

    # ------------------------------------------------------------------
    # 界面搭建
    # ------------------------------------------------------------------

    def _build_ui(self) -> None:
        central = QWidget(self)
        root = QVBoxLayout(central)
        root.setContentsMargins(12, 10, 12, 8)
        root.setSpacing(10)

        # 顶部信息栏：图标 + 标题 + 项目链接 + 关闭按钮（可在「视图」菜单重新显示）
        self._banner = self._build_banner(central)
        root.addWidget(self._banner)

        splitter = QSplitter(Qt.Orientation.Horizontal, central)
        self._splitter = splitter
        splitter.setChildrenCollapsible(False)
        splitter.setHandleWidth(8)

        self._panel = SettingsPanel(self._settings, splitter)
        self._preview = PreviewWidget(splitter)
        self._center_widget = self._build_center_panel(splitter)
        self._right_widget = self._build_right_panel(splitter)

        splitter.addWidget(self._panel)
        splitter.addWidget(self._center_widget)
        splitter.addWidget(self._right_widget)
        splitter.setStretchFactor(0, 0)
        splitter.setStretchFactor(1, 1)
        splitter.setStretchFactor(2, 0)
        splitter.setSizes([400, 700, 420])
        root.addWidget(splitter, 1)

        # 底部状态栏
        status = self.statusBar()
        status.setSizeGripEnabled(True)
        self._status_label = QLabel("就绪：拖入图片或点击「选择图片」开始")
        self._status_label.setObjectName("StatusLabel")
        self._progress = QProgressBar()
        self._progress.setObjectName("StatusProgress")
        self._progress.setRange(0, 100)
        self._progress.setValue(0)
        self._progress.setTextVisible(True)
        self._progress.setFixedWidth(220)
        self._progress.setVisible(False)
        status.addWidget(self._status_label, 1)
        status.addPermanentWidget(self._progress)

        self.setCentralWidget(central)

    def _build_banner(self, parent: QWidget) -> QWidget:
        banner = QFrame(parent)
        banner.setObjectName("AppBanner")
        layout = QHBoxLayout(banner)
        layout.setContentsMargins(14, 10, 12, 10)
        layout.setSpacing(12)

        logo = QLabel()
        logo.setObjectName("AppLogo")
        pixmap = QPixmap(str(app_icon_path()))
        if not pixmap.isNull():
            logo.setPixmap(
                pixmap.scaled(
                    52,
                    52,
                    Qt.AspectRatioMode.KeepAspectRatio,
                    Qt.TransformationMode.SmoothTransformation,
                )
            )
        else:  # pragma: no cover - 图标缺失时的兜底
            logo.setText("MC")
        layout.addWidget(logo)

        titles = QVBoxLayout()
        titles.setContentsMargins(0, 0, 0, 0)
        titles.setSpacing(2)
        app_title = QLabel(APP_TITLE)
        app_title.setObjectName("AppTitle")
        subtitle = QLabel("Fluent Blue 界面 · 1.8.9 兼容 · CTS 六面导出 · 布局可自定义")
        subtitle.setObjectName("AppSubtitle")
        titles.addWidget(app_title)
        titles.addWidget(subtitle)
        layout.addLayout(titles, 1)

        for text, url, tip, icon in (
            ("GitHub", PROJECT_URL, "打开 GitHub 项目主页", "code"),
            ("QQ 群", QQ_GROUP_URL, "加入 QQ 交流群", "message"),
            ("博客", BLOG_URL, "打开作者博客", "globe"),
            ("B站", BILIBILI_URL, "打开 B 站主页", "play"),
        ):
            link = Button(text, variant="ghost", size="small", icon=icon)
            link.setToolTip(tip)
            link.clicked.connect(
                lambda _checked=False, target=url: self._open_url(target)
            )
            layout.addWidget(link)

        self._banner_close_button = Button("×", variant="ghost", size="small")
        self._banner_close_button.setToolTip("隐藏顶部信息栏（可在「视图」菜单重新打开）")
        self._banner_close_button.clicked.connect(lambda: self._set_banner_visible(False))
        layout.addWidget(self._banner_close_button)
        return banner

    def _open_url(self, url: str) -> None:
        QDesktopServices.openUrl(QUrl(url))

    # ------------------------------------------------------------------
    # 布局自定义（显示/隐藏各区域）
    # ------------------------------------------------------------------

    def _set_banner_visible(self, visible: bool) -> None:
        self._banner.setVisible(bool(visible))
        if hasattr(self, "_act_banner"):
            self._act_banner.blockSignals(True)
            try:
                self._act_banner.setChecked(bool(visible))
            finally:
                self._act_banner.blockSignals(False)

    def _set_panel_visible(self, name: str, visible: bool) -> None:
        widget = {
            "left": self._panel,
            "center": self._center_widget,
            "right": self._right_widget,
        }.get(name)
        if widget is None:
            return
        widget.setVisible(bool(visible))
        action = getattr(self, f"_act_panel_{name}", None)
        if action is not None:
            action.blockSignals(True)
            try:
                action.setChecked(bool(visible))
            finally:
                action.blockSignals(False)
        if visible:
            self._restore_splitter_sizes()

    def _restore_splitter_sizes(self) -> None:
        sizes = self._splitter.sizes()
        if not any(sizes):
            self._splitter.setSizes([400, 700, 420])

    def _restore_ui_state(self) -> None:
        store = self._ui_store
        store.beginGroup("ui")
        try:
            banner_visible = store.value("banner_visible", True, type=bool)
            left_visible = store.value("panel_left_visible", True, type=bool)
            center_visible = store.value("panel_center_visible", True, type=bool)
            right_visible = store.value("panel_right_visible", True, type=bool)
            sky_visible = store.value("sky_details_visible", True, type=bool)
            sizes = store.value("splitter_sizes", None)
            geometry = store.value("window_geometry", None)
        finally:
            store.endGroup()

        self._set_banner_visible(banner_visible)
        self._set_panel_visible("left", left_visible)
        self._set_panel_visible("center", center_visible)
        self._set_panel_visible("right", right_visible)
        self._panel.set_sky_details_visible(sky_visible)
        if sizes is not None:
            try:
                restored = [int(value) for value in sizes]
            except (TypeError, ValueError):
                restored = []
            if len(restored) == 3 and sum(restored) > 0:
                self._splitter.setSizes(restored)
        if geometry is not None:
            self.restoreGeometry(geometry)

    def _save_ui_state(self) -> None:
        store = self._ui_store
        store.beginGroup("ui")
        try:
            store.setValue("banner_visible", self._banner.isVisible())
            store.setValue("panel_left_visible", self._panel.isVisible())
            store.setValue("panel_center_visible", self._center_widget.isVisible())
            store.setValue("panel_right_visible", self._right_widget.isVisible())
            store.setValue("sky_details_visible", self._panel.sky_details_visible())
            store.setValue("splitter_sizes", self._splitter.sizes())
            store.setValue("window_geometry", self.saveGeometry())
        finally:
            store.endGroup()

    def _build_center_panel(self, parent: QWidget) -> QWidget:
        container = QWidget(parent)
        layout = QVBoxLayout(container)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)

        self._center_tabs = QTabWidget(container)
        self._center_tabs.setObjectName("CenterTabs")

        # ---- 3D 预览页 ----
        preview_page = QWidget()
        preview_layout = QVBoxLayout(preview_page)
        preview_layout.setContentsMargins(0, 0, 0, 0)
        preview_layout.setSpacing(8)

        header = QHBoxLayout()
        hint = QLabel("拖动旋转视角 · 滚轮缩放 · 显示的始终是转换后的立方体贴图")
        hint.setObjectName("HintLabel")
        header.addStretch(1)
        header.addWidget(hint)
        preview_layout.addLayout(header)

        self._preview.setMinimumHeight(360)
        self._preview.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
        preview_layout.addWidget(self._preview, 1)
        preview_layout.addWidget(self._build_preview_toolbar(preview_page))

        # ---- 图片调整页 ----
        self._editor = ImageEditorWidget()
        self._editor.setMinimumHeight(420)

        self._center_tabs.addTab(preview_page, "3D 预览")
        self._center_tabs.addTab(self._editor, "图片调整")
        layout.addWidget(self._center_tabs, 1)
        return container

    def _build_preview_toolbar(self, parent: QWidget) -> QWidget:
        bar = QFrame(parent)
        bar.setObjectName("Toolbar")
        outer = QVBoxLayout(bar)
        outer.setContentsMargins(10, 6, 10, 6)
        outer.setSpacing(6)

        # 第一行：视角与显示选项
        row1 = QHBoxLayout()
        row1.setSpacing(10)
        self._reset_view_button = Button("重置视角", variant="outline", size="small")
        row1.addWidget(self._reset_view_button)

        self._auto_rotate_check = Switch("自动旋转")
        self._seams_check = Switch("显示接缝")
        self._labels_check = Switch("方向标识", checked=True)
        for widget in (self._auto_rotate_check, self._seams_check, self._labels_check):
            row1.addWidget(widget)
        row1.addStretch(1)
        outer.addLayout(row1)

        # 第二行：亮度 / 背景 / 天空旋转
        row2 = QHBoxLayout()
        row2.setSpacing(8)
        row2.addWidget(QLabel("亮度"))
        self._brightness_slider = QSlider(Qt.Orientation.Horizontal)
        self._brightness_slider.setRange(20, 300)
        self._brightness_slider.setValue(100)
        self._brightness_slider.setFixedWidth(110)
        self._brightness_slider.setToolTip("调整预览亮度（不改变导出的贴图）")
        row2.addWidget(self._brightness_slider)

        row2.addSpacing(6)
        row2.addWidget(QLabel("背景"))
        self._background_combo = QComboBox()
        for value, label in PREVIEW_BACKGROUNDS:
            self._background_combo.addItem(label, value)
        row2.addWidget(self._background_combo)

        row2.addSpacing(6)
        row2.addWidget(QLabel("天空旋转"))
        self._sky_rotation_slider = QSlider(Qt.Orientation.Horizontal)
        self._sky_rotation_slider.setRange(0, 360)
        self._sky_rotation_slider.setValue(0)
        self._sky_rotation_slider.setFixedWidth(110)
        self._sky_rotation_slider.setToolTip("手动旋转整片天空，预览不同朝向")
        row2.addWidget(self._sky_rotation_slider)
        row2.addStretch(1)
        outer.addLayout(row2)
        return bar

    def _build_right_panel(self, parent: QWidget) -> QWidget:
        scroll = QScrollArea(parent)
        scroll.setObjectName("RightScroll")
        scroll.setWidgetResizable(True)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        scroll.setMinimumWidth(380)

        content = QWidget()
        layout = QVBoxLayout(content)
        layout.setContentsMargins(0, 0, 4, 0)
        layout.setSpacing(10)

        layout.addWidget(self._build_result_card(content))
        layout.addWidget(self._build_seam_card(content))
        layout.addWidget(self._build_export_card(content))
        layout.addWidget(self._build_log_card(content))
        layout.addStretch(1)

        scroll.setWidget(content)
        return scroll

    def _build_result_card(self, parent: QWidget) -> QWidget:
        card, layout = self._make_card("转换结果", parent)
        self._result_preview = QLabel("尚未生成\n拖入图片后会自动转换")
        self._result_preview.setObjectName("ImagePreview")
        self._result_preview.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._result_preview.setMinimumHeight(150)
        self._result_preview.setPixmap(QPixmap())
        layout.addWidget(self._result_preview)

        self._result_info = QLabel("天空贴图：—")
        self._result_info.setObjectName("InfoLabel")
        self._result_info.setWordWrap(True)
        layout.addWidget(self._result_info)

        faces_wrap = QWidget()
        faces_layout = QVBoxLayout(faces_wrap)
        faces_layout.setContentsMargins(0, 0, 0, 0)
        faces_layout.setSpacing(2)
        self._faces_labels: dict[str, QLabel] = {}
        for face in FACE_LABELS_ZH:
            label = QLabel(f"{face}：—")
            label.setObjectName("TinyLabel")
            faces_layout.addWidget(label)
            self._faces_labels[face] = label
        layout.addWidget(faces_wrap)
        return card

    def _build_seam_card(self, parent: QWidget) -> QWidget:
        card, layout = self._make_card("接缝检查", parent)
        self._seam_score_label = QLabel("尚未检查")
        self._seam_score_label.setObjectName("InfoLabel")
        self._seam_score_label.setWordWrap(True)
        layout.addWidget(self._seam_score_label)

        self._seam_list = QListWidget()
        self._seam_list.setObjectName("SeamList")
        self._seam_list.setMinimumHeight(96)
        self._seam_list.setMaximumHeight(150)
        self._seam_list.setAlternatingRowColors(True)
        layout.addWidget(self._seam_list)
        return card

    def _build_export_card(self, parent: QWidget) -> QWidget:
        card, layout = self._make_card("导出设置", parent)

        name_row = QHBoxLayout()
        name_row.addWidget(QLabel("资源包名"))
        self._pack_name_edit = QLineEdit(self._settings.pack_name)
        self._pack_name_edit.setPlaceholderText("例如 MySkyPack")
        name_row.addWidget(self._pack_name_edit, 1)
        layout.addLayout(name_row)

        version_row = QHBoxLayout()
        version_row.addWidget(QLabel("MC 版本  "))
        self._mc_version_combo = QComboBox()
        for version, pack_format in MC_VERSIONS:
            self._mc_version_combo.addItem(f"{version}（pack_format {pack_format}）", version)
        index = self._mc_version_combo.findData(self._settings.mc_version)
        self._mc_version_combo.setCurrentIndex(max(0, index))
        version_row.addWidget(self._mc_version_combo, 1)
        layout.addLayout(version_row)

        out_row = QHBoxLayout()
        out_row.addWidget(QLabel("输出目录"))
        self._output_edit = QLineEdit(self._settings.output_dir)
        self._output_edit.setPlaceholderText("选择资源包输出目录")
        out_row.addWidget(self._output_edit, 1)
        self._browse_button = Button("浏览…", variant="outline", size="small")
        out_row.addWidget(self._browse_button)
        layout.addLayout(out_row)

        self._export_zip_check = Switch("打包为 ZIP（可直接放进 resourcepacks）")
        self._export_zip_check.setChecked(True)
        self._export_faces_check = Switch("同时导出六面独立 PNG（仅非 ZIP 模式）")
        self._export_faces_check.setChecked(True)
        layout.addWidget(self._export_zip_check)
        layout.addWidget(self._export_faces_check)

        cts_row = QHBoxLayout()
        self._cts_faces_button = Button("按 CTS 方位导出六面", variant="outline", size="small")
        self._cts_faces_button.setToolTip(
            "按 CubeTheSphere 的方位命名，把当前结果的六面图单独导出到输出目录：\n"
            "bottom / top / back / left / front / right\n"
            "文件名形如 xxxx_bottom.png … xxxx_right.png（与游戏内显示一致）。"
        )
        self._cts_faces_button.setEnabled(False)
        cts_row.addWidget(self._cts_faces_button, 1)
        layout.addLayout(cts_row)

        self._cts_faces_hint = QLabel("CTS 六面图文件名：—")
        self._cts_faces_hint.setObjectName("TinyLabel")
        self._cts_faces_hint.setWordWrap(True)
        layout.addWidget(self._cts_faces_hint)

        self._estimate_label = QLabel("预计输出：—")
        self._estimate_label.setObjectName("HintLabel")
        self._estimate_label.setWordWrap(True)
        layout.addWidget(self._estimate_label)

        button_row = QHBoxLayout()
        self._export_button = PrimaryButton("生成材质包", size="large")
        self._export_button.setEnabled(False)
        self._open_output_button = Button("打开输出目录", variant="outline", size="small")
        self._open_output_button.setEnabled(False)
        button_row.addWidget(self._export_button, 2)
        button_row.addWidget(self._open_output_button, 1)
        layout.addLayout(button_row)
        return card

    def _build_log_card(self, parent: QWidget) -> QWidget:
        card, layout = self._make_card("日志", parent)
        self._log_view = QPlainTextEdit()
        self._log_view.setObjectName("LogView")
        self._log_view.setReadOnly(True)
        self._log_view.setMaximumHeight(150)
        self._log_view.setPlaceholderText("操作日志会显示在这里…")
        layout.addWidget(self._log_view)
        return card

    @staticmethod
    def _make_card(title: str, parent: QWidget | None = None) -> tuple[QWidget, QVBoxLayout]:
        if title:
            card = Card(parent, title=title)
            return card, card.content_layout()
        card = QFrame(parent)
        card.setObjectName("Card")
        layout = QVBoxLayout(card)
        layout.setContentsMargins(12, 10, 12, 12)
        layout.setSpacing(8)
        return card, layout

    # ------------------------------------------------------------------
    # 菜单与动作
    # ------------------------------------------------------------------

    def _build_actions(self) -> None:
        menu = self.menuBar()

        file_menu = menu.addMenu("文件(&F)")
        import_action = QAction("导入图片…", self)
        import_action.setShortcut(QKeySequence.StandardKey.Open)
        import_action.triggered.connect(self._choose_image)
        file_menu.addAction(import_action)

        self._export_action = QAction("生成材质包…", self)
        self._export_action.setShortcut("Ctrl+S")
        self._export_action.setEnabled(False)
        self._export_action.triggered.connect(self._start_export)
        file_menu.addAction(self._export_action)

        file_menu.addSeparator()
        self._quit_action = QAction("退出", self)
        self._quit_action.setShortcut(QKeySequence.StandardKey.Quit)
        self._quit_action.triggered.connect(self.close)
        file_menu.addAction(self._quit_action)

        # ---- 视图：自由显示/隐藏各区域，布局可恢复 ----
        view_menu = menu.addMenu("视图(&V)")

        self._act_banner = QAction("顶部信息栏", self, checkable=True)
        self._act_banner.setChecked(True)
        self._act_banner.toggled.connect(self._set_banner_visible)
        view_menu.addAction(self._act_banner)

        view_menu.addSeparator()
        self._act_panel_left = QAction("左侧设置面板", self, checkable=True)
        self._act_panel_center = QAction("中间预览区", self, checkable=True)
        self._act_panel_right = QAction("右侧结果面板", self, checkable=True)
        for name, action in (
            ("left", self._act_panel_left),
            ("center", self._act_panel_center),
            ("right", self._act_panel_right),
        ):
            action.setChecked(True)
            action.toggled.connect(
                lambda checked, panel=name: self._set_panel_visible(panel, checked)
            )
            view_menu.addAction(action)

        view_menu.addSeparator()
        self._act_sky_details = QAction("显示天空参数详情", self, checkable=True)
        self._act_sky_details.setChecked(True)
        self._act_sky_details.toggled.connect(self._panel.set_sky_details_visible)
        view_menu.addAction(self._act_sky_details)

        reset_action = QAction("恢复默认布局", self)
        reset_action.triggered.connect(self._reset_layout)
        view_menu.addAction(reset_action)

        view_menu.addSeparator()
        self._act_theme_dark = QAction("深色主题", self, checkable=True)
        self._act_theme_dark.setChecked(True)
        self._act_theme_dark.triggered.connect(lambda: self._switch_theme("dark"))
        view_menu.addAction(self._act_theme_dark)
        self._act_theme_light = QAction("浅色主题", self, checkable=True)
        self._act_theme_light.triggered.connect(lambda: self._switch_theme("light"))
        view_menu.addAction(self._act_theme_light)

        help_menu = menu.addMenu("帮助(&H)")
        about_action = QAction("关于", self)
        about_action.triggered.connect(self._show_about)
        help_menu.addAction(about_action)
        help_menu.addSeparator()
        for text, url in (
            ("GitHub 项目主页", PROJECT_URL),
            ("QQ 交流群", QQ_GROUP_URL),
            ("作者博客", BLOG_URL),
            ("B 站主页", BILIBILI_URL),
        ):
            link_action = QAction(text, self)
            link_action.triggered.connect(
                lambda _checked=False, target=url: self._open_url(target)
            )
            help_menu.addAction(link_action)

    def _switch_theme(self, theme: str) -> None:
        ThemeManager.set_theme(theme)
        if hasattr(self, "_act_theme_dark"):
            self._act_theme_dark.setChecked(theme == "dark")
            self._act_theme_light.setChecked(theme == "light")
        self._status(f"已切换为{('深色' if theme == 'dark' else '浅色')}主题")

    def _reset_layout(self) -> None:
        for action, panel in (
            (self._act_banner, None),
            (self._act_panel_left, "left"),
            (self._act_panel_center, "center"),
            (self._act_panel_right, "right"),
        ):
            action.setChecked(True)
            if panel is None:
                self._set_banner_visible(True)
            else:
                self._set_panel_visible(panel, True)
        self._act_sky_details.setChecked(True)
        self._panel.set_sky_details_visible(True)
        self._splitter.setSizes([400, 700, 420])
        self._status("已恢复默认布局")

    # ------------------------------------------------------------------
    # 信号连接
    # ------------------------------------------------------------------

    def _connect_signals(self) -> None:
        self._panel.import_requested.connect(self._choose_image)
        self._panel.adjust_requested.connect(self._open_image_editor)
        self._panel.file_dropped.connect(self._start_load)
        self._panel.generate_requested.connect(self._start_convert)
        self._panel.face_size_changed.connect(lambda _size: self._on_panel_changed())
        self._panel.kind_changed.connect(lambda _kind: self._on_panel_changed())
        self._panel.settings_changed.connect(self._on_panel_changed)

        self._preview.ready.connect(self._on_preview_ready)
        self._preview.error.connect(self._on_preview_error)

        self._editor.edit_applied.connect(self._on_image_edited)
        self._editor.revert_requested.connect(self._on_revert_image)
        self._editor.back_requested.connect(lambda: self._center_tabs.setCurrentIndex(0))

        self._reset_view_button.clicked.connect(self._preview.reset_view)
        self._auto_rotate_check.toggled.connect(self._on_preview_option_changed)
        self._seams_check.toggled.connect(self._on_preview_option_changed)
        self._labels_check.toggled.connect(self._on_preview_option_changed)
        self._brightness_slider.valueChanged.connect(self._on_preview_option_changed)
        self._background_combo.currentIndexChanged.connect(self._on_preview_option_changed)
        self._sky_rotation_slider.valueChanged.connect(self._on_sky_rotation_changed)

        self._browse_button.clicked.connect(self._choose_output_dir)
        self._export_button.clicked.connect(self._start_export)
        self._cts_faces_button.clicked.connect(self._export_cts_faces)
        self._open_output_button.clicked.connect(self._open_output_dir)
        self._pack_name_edit.editingFinished.connect(self._on_export_settings_changed)
        self._mc_version_combo.currentIndexChanged.connect(self._on_export_settings_changed)
        self._output_edit.editingFinished.connect(self._on_export_settings_changed)
        self._export_zip_check.toggled.connect(self._on_export_settings_changed)
        self._export_faces_check.toggled.connect(self._on_export_settings_changed)

    # ------------------------------------------------------------------
    # 主题样式
    # ------------------------------------------------------------------

    def _apply_theme(self) -> None:
        # 使用 Fluent Blue 设计系统提供统一主题（深色默认，可在「视图」菜单切换）
        try:
            ThemeManager.set_theme("dark")
        except Exception:  # noqa: BLE001 - 主题失败时退回原生深色 QSS
            self.setStyleSheet(DARK_STYLE)
        app = QApplication.instance()
        if app is not None:
            app.setStyle("Fusion")
        palette = self.palette()
        palette.setColor(palette.ColorRole.Window, QColor("#14161a"))
        palette.setColor(palette.ColorRole.WindowText, QColor("#e6e9ef"))
        palette.setColor(palette.ColorRole.Base, QColor("#1b1f27"))
        palette.setColor(palette.ColorRole.Text, QColor("#e6e9ef"))
        palette.setColor(palette.ColorRole.Button, QColor("#242a36"))
        palette.setColor(palette.ColorRole.ButtonText, QColor("#e6e9ef"))
        palette.setColor(palette.ColorRole.Highlight, QColor("#4c8dff"))
        palette.setColor(palette.ColorRole.HighlightedText, QColor("#ffffff"))
        self.setPalette(palette)
        font = QFont("Microsoft YaHei UI", 9)
        self.setFont(font)

    # ------------------------------------------------------------------
    # 图片导入
    # ------------------------------------------------------------------

    def _choose_image(self) -> None:
        if self._busy:
            return
        start_dir = str(self._loaded.path.parent) if self._loaded and self._loaded.path else ""
        path, _ = QFileDialog.getOpenFileName(
            self,
            "选择天空图片",
            start_dir,
            "图片文件 (*.png *.jpg *.jpeg *.webp);;所有文件 (*.*)",
        )
        if path:
            self._start_load(path)

    def _start_load(self, path: str) -> None:
        if self._busy:
            self._log("正在处理上一张图片，请稍候…")
            return
        candidate = Path(path)
        if not candidate.is_file():
            self._warn(f"找不到图片文件：{path}")
            return
        self._log(f"正在读取图片：{candidate.name}")
        self._set_busy(True, f"正在读取：{candidate.name}")
        worker = LoadWorker(str(candidate), self)
        worker.loaded.connect(self._on_loaded)
        worker.failed.connect(self._on_worker_failed)
        worker.finished.connect(lambda: self._finish_worker(worker))
        self._worker = worker
        worker.start()

    def _on_loaded(self, loaded: LoadedImage, detection: DetectionResult) -> None:
        self._original_loaded = loaded
        self._edited_image = None
        self._loaded = loaded
        self._detection = detection

        target_kind = self._current_target_kind()
        self._editor.set_image(loaded.image, target_kind, self._panel.current_face_size())
        matches = self._ratio_ok(loaded.width, loaded.height, target_kind)
        hint = detection.summary_zh()
        if not matches:
            hint = f"{hint}\n{aspect_mismatch_hint(loaded.width, loaded.height, target_kind)}"

        thumbnail = pil_to_pixmap(loaded.image, 260)
        self._panel.set_image_info(
            file_name=loaded.display_name,
            width=loaded.width,
            height=loaded.height,
            kind_text=detection.kind_label,
            thumbnail=thumbnail,
            hint=hint,
        )
        if not detection.needs_user_choice:
            self._panel.set_detected_kind(detection.kind.value)
        self._log(
            f"已载入 {loaded.display_name}（{loaded.width}×{loaded.height}，"
            f"{loaded.aspect_text}）：{detection.kind_label}"
        )
        self._set_busy(False)
        if detection.needs_user_choice:
            self._center_tabs.setCurrentWidget(self._editor)
            QMessageBox.information(
                self,
                "请确认图片类型",
                "这张图片的宽高比不是 2:1（360° 全景图）也不是 3:2（立方体贴图），\n"
                "无法自动判断类型。\n\n"
                "请在左侧「图片类型」中手动选择后再点击「制作图片」。\n"
                "也可以在「图片调整」页按所选比例框选或一键缩放图片。",
            )
            self._status("请选择图片类型后点击「制作图片」")
            return
        if not matches:
            self._center_tabs.setCurrentWidget(self._editor)
            self._log(aspect_mismatch_hint(loaded.width, loaded.height, target_kind))
            self._status("图片比例不符合当前类型要求，请在「图片调整」中框选或一键缩放")
            return
        self._status("图片已载入，正在自动转换…")
        QTimer.singleShot(0, self._start_convert)

    # ------------------------------------------------------------------
    # 图片调整
    # ------------------------------------------------------------------

    def _current_target_kind(self) -> ImageKind:
        """当前用于计算目标宽高比的图片类型（AUTO 时退回自动检测结果）。"""
        kind = self._panel.current_kind()
        if kind is not ImageKind.AUTO:
            return kind
        if self._detection is not None and self._detection.kind is not ImageKind.AUTO:
            return self._detection.kind
        return ImageKind.CUBEMAP

    def _ratio_ok(self, width: int, height: int, kind: ImageKind) -> bool:
        if width <= 0 or height <= 0:
            return False
        return ratio_matches(width, height, aspect_for_kind(kind))

    def _open_image_editor(self) -> None:
        if self._loaded is None:
            self._warn("请先导入一张天空图片。")
            return
        self._editor.set_target(self._current_target_kind(), self._panel.current_face_size())
        self._center_tabs.setCurrentWidget(self._editor)
        self._status("图片调整：拖动选择框自由框选，或点「一键缩放」")

    def _on_image_edited(self, image: Image.Image) -> None:
        if self._loaded is None:
            return
        base_name = self._loaded.display_name
        if base_name.endswith("（已调整）"):
            base_name = base_name[: -len("（已调整）")]
        try:
            loaded = load_pil(image, name=f"{base_name}（已调整）")
        except ImageError as exc:
            self._warn(str(exc))
            return
        self._edited_image = loaded.image
        self._loaded = loaded
        self._detection = detect_image(loaded.image)
        target_kind = self._current_target_kind()
        self._editor.set_image(
            loaded.image, target_kind, self._panel.current_face_size(), adjusted=True
        )
        hint = f"已应用图片调整：{loaded.width}×{loaded.height}（{loaded.aspect_text}）"
        self._refresh_panel_image_info(hint)
        self._log(hint)
        self._center_tabs.setCurrentIndex(0)
        QTimer.singleShot(0, self._start_convert)

    def _on_revert_image(self) -> None:
        if self._original_loaded is None:
            return
        self._loaded = self._original_loaded
        self._edited_image = None
        self._detection = detect_image(self._original_loaded.image)
        if not self._detection.needs_user_choice:
            self._panel.set_detected_kind(self._detection.kind.value)
        target_kind = self._current_target_kind()
        self._editor.set_image(
            self._original_loaded.image,
            target_kind,
            self._panel.current_face_size(),
            adjusted=False,
        )
        hint = (
            f"已恢复原图：{self._original_loaded.width}×{self._original_loaded.height}"
            f"（{self._original_loaded.aspect_text}）"
        )
        self._refresh_panel_image_info(hint)
        self._log(hint)
        self._center_tabs.setCurrentIndex(0)
        QTimer.singleShot(0, self._start_convert)

    def _refresh_panel_image_info(self, hint: str = "") -> None:
        loaded = self._loaded
        if loaded is None:
            return
        kind_text = self._detection.kind_label if self._detection is not None else ""
        if self._edited_image is not None:
            kind_text = f"{kind_text}（已调整）"
        self._panel.set_image_info(
            file_name=loaded.display_name,
            width=loaded.width,
            height=loaded.height,
            kind_text=kind_text,
            thumbnail=pil_to_pixmap(loaded.image, 260),
            hint=hint,
        )

    # ------------------------------------------------------------------
    # 转换
    # ------------------------------------------------------------------

    def _start_convert(self) -> None:
        if self._busy:
            return
        if self._loaded is None:
            self._warn("请先导入一张天空图片。")
            return
        settings = self._collect_settings()
        kind = self._panel.current_kind()
        if kind is ImageKind.AUTO and self._detection is not None and self._detection.needs_user_choice:
            QMessageBox.warning(
                self,
                "需要先选择图片类型",
                "无法自动判断这张图片的类型，请在左侧「图片类型」中选择一项：\n"
                "· 360° 全景图（2:1）\n"
                "· 立方体贴图（3:2）\n"
                "· 普通图片（3×2 六等分）",
            )
            return
        issues = settings.validate()
        if issues:
            self._warn("设置有问题：\n" + "\n".join(issues))
            return

        self._log(
            f"开始转换：类型={kind.value}，单面分辨率={settings.face_size}px"
        )
        self._set_busy(True, "正在转换图片…")
        worker = ConvertWorker(self._loaded, settings, self)
        worker.progress_changed.connect(self._on_progress)
        worker.converted.connect(self._on_converted)
        worker.failed.connect(self._on_worker_failed)
        worker.finished.connect(lambda: self._finish_worker(worker))
        self._worker = worker
        worker.start()

    def _on_converted(self, result: ConversionResult) -> None:
        self._result = result
        self._set_busy(False)
        self._show_result(result)
        self._refresh_export_state()
        self._status(f"转换完成：{result.face_size}px × 6 面，接缝评分 {result.seam_report.score:.1f}")
        for note in result.notes:
            self._log(note)
        if self._preview is not None:
            self._preview.set_cubemap(result.faces)

    def _show_result(self, result: ConversionResult) -> None:
        self._result_preview.setPixmap(pil_to_pixmap(result.sky_texture, 340))
        self._result_info.setText(
            f"天空贴图：{result.sky_texture.width}×{result.sky_texture.height}（3×2 六面）\n"
            f"单面分辨率：{result.face_size}×{result.face_size}"
        )
        for face in FACE_LABELS_ZH:
            image = result.faces.get(face)
            label = self._faces_labels.get(face)
            if label is not None:
                label.setText(
                    f"{FACE_LABELS_ZH[face]}：{image.width}×{image.height}" if image else f"{FACE_LABELS_ZH[face]}：—"
                )

        report = result.seam_report
        self._seam_score_label.setText(
            f"综合评分：{report.score:.1f}/100\n{report.summary_zh()}"
        )
        self._seam_list.clear()
        if not report.edges:
            self._seam_list.addItem(QListWidgetItem("没有可检查的接缝"))
        else:
            for edge in report.edges[:8]:
                if edge.mean_diff < 0.5:
                    continue
                item = QListWidgetItem(
                    f"{FACE_LABELS_ZH.get(edge.face_a, edge.face_a)}（{edge.edge_a}）↔ "
                    f"{FACE_LABELS_ZH.get(edge.face_b, edge.face_b)}（{edge.edge_b}）："
                    f"平均色差 {edge.mean_diff:.1f}"
                )
                self._seam_list.addItem(item)
        self._refresh_estimate()

    # ------------------------------------------------------------------
    # 导出
    # ------------------------------------------------------------------

    def _choose_output_dir(self) -> None:
        current = self._output_edit.text().strip() or str(default_output_dir())
        directory = QFileDialog.getExistingDirectory(self, "选择输出目录", current)
        if directory:
            self._output_edit.setText(directory)
            self._on_export_settings_changed()

    def _on_export_settings_changed(self) -> None:
        self._refresh_export_state()
        self._refresh_estimate()

    def _refresh_export_state(self) -> None:
        has_result = self._result is not None
        self._export_button.setEnabled(has_result and not self._busy)
        self._export_action.setEnabled(has_result and not self._busy)
        self._cts_faces_button.setEnabled(has_result and not self._busy)
        self._open_output_button.setEnabled(bool(self._output_edit.text().strip()))
        self._update_cts_faces_hint()

    def _source_stem(self) -> str:
        """当前图片来源文件名（去掉扩展名与“已调整”后缀），用于六面图命名。"""
        loaded = self._loaded
        if loaded is None:
            return "sky"
        if loaded.path is not None:
            name = loaded.path.stem
        else:
            name = Path(loaded.display_name).stem
        for suffix in ("（已调整）", "(已调整)"):
            if name.endswith(suffix):
                name = name[: -len(suffix)]
                break
        return sanitize_file_stem(name)

    def _update_cts_faces_hint(self) -> None:
        stem = self._source_stem()
        self._cts_faces_hint.setText(f"CTS 六面图文件名：\n{cts_face_preview_text(stem)}")

    def _export_cts_faces(self) -> None:
        """按 CTS 方位命名（bottom/top/back/left/front/right）导出六面图。"""
        if self._busy:
            return
        if self._result is None:
            self._warn("请先点击「制作图片」生成结果，然后再导出六面图。")
            return
        settings = self._collect_settings()
        output = settings.output_dir.strip() or str(default_output_dir())
        stem = self._source_stem()
        try:
            written = export_cts_faces(self._result.faces, output, stem)
        except ImageError as exc:
            self._warn(str(exc))
            return

        self._log(f"已按 CTS 方位导出 {len(written)} 张六面图到：{output}")
        for path in written:
            self._log(f"  {path.name}")
        self._status(f"六面图已导出到 {output}")

        box = QMessageBox(self)
        box.setWindowTitle("六面图导出成功")
        box.setIcon(QMessageBox.Icon.Information)
        lines = [
            "已按 CubeTheSphere 方位命名导出 6 张图片：",
            "",
        ]
        lines.extend(path.name for path in written)
        lines.append("")
        lines.append(f"输出目录：{output}")
        lines.append("方位对应：bottom=底面，top=顶面，back=后面(+X)，left=左面(+Z)，")
        lines.append("front=前面(-X)，right=右面(-Z)，与游戏内显示一致。")
        box.setText("\n".join(lines))
        open_button = box.addButton("打开输出目录", QMessageBox.ButtonRole.ActionRole)
        box.addButton("关闭", QMessageBox.ButtonRole.AcceptRole)
        box.exec()
        if box.clickedButton() is open_button:
            self._open_path(Path(output))

    def _start_export(self) -> None:
        if self._busy:
            return
        if self._result is None:
            self._warn("请先点击「制作图片」生成结果，然后再导出资源包。")
            return
        settings = self._collect_settings()
        raw_name = self._pack_name_edit.text().strip() or settings.pack_name
        issues = settings.validate()
        issues.extend(validate_pack_name(raw_name))
        if issues:
            self._warn("导出设置有问题：\n" + "\n".join(issues))
            return

        try:
            plan = plan_pack(self._result.faces, settings)
        except ImageError as exc:
            self._warn(str(exc))
            return
        self._plan = plan

        detail = (
            f"资源包名称：{settings.pack_name}\n"
            f"MC 版本：{settings.mc_version}（pack_format {settings.pack_format}）\n"
            f"单面分辨率：{settings.face_size}×{settings.face_size}\n"
            f"天空贴图尺寸：{plan.texture_text}\n"
            f"输出目录：{plan.pack_dir.parent}\n"
            f"输出方式：{'仅生成 ZIP，不保留源文件' if plan.zip_only else '保留资源包文件夹'}\n"
            f"预计 ZIP 大小：约 {plan.estimated_zip_text}\n\n"
            f"确定开始生成吗？"
        )
        if QMessageBox.question(self, "确认导出", detail) != QMessageBox.StandardButton.Yes:
            self._status("已取消导出")
            return

        self._log(f"开始生成资源包：{settings.pack_name}（{settings.mc_version}）")
        self._set_busy(True, "正在生成资源包…")
        worker = ExportWorker(self._result, settings, self)
        worker.progress_changed.connect(self._on_progress)
        worker.exported.connect(self._on_exported)
        worker.failed.connect(self._on_worker_failed)
        worker.finished.connect(lambda: self._finish_worker(worker))
        self._worker = worker
        worker.start()

    def _on_exported(self, build: BuildResult) -> None:
        self._set_busy(False)
        self._log(build.summary_zh())
        for warning in build.warnings:
            self._log(f"警告：{warning}")
        self._status(f"资源包已生成：{build.zip_path if build.zip_only else build.pack_dir}")

        box = QMessageBox(self)
        box.setWindowTitle("资源包生成成功")
        box.setIcon(QMessageBox.Icon.Information)
        lines: list[str] = []
        if build.zip_only:
            lines.append(f"输出目录：{build.pack_dir}")
            lines.append("已按设置只保留 ZIP，未在磁盘上保留资源包源文件。")
        else:
            lines.append(f"资源包目录：{build.pack_dir}")
        if build.zip_path is not None:
            lines.append(f"ZIP 文件：{build.zip_path}（{build.zip_size_text}）")
        lines.append(f"pack_format：{build.pack_format}，单面 {build.face_size}px")
        lines.append("")
        lines.append("把 ZIP（或资源包文件夹）放进 .minecraft/resourcepacks，")
        lines.append("在游戏「资源包」中启用即可；天空效果依赖 OptiFine。")
        if build.warnings:
            lines.append("")
            lines.append("注意：")
            lines.extend(build.warnings)
        box.setText("\n".join(lines))
        open_button = box.addButton("打开输出目录", QMessageBox.ButtonRole.ActionRole)
        box.addButton("关闭", QMessageBox.ButtonRole.AcceptRole)
        box.exec()
        if box.clickedButton() is open_button:
            self._open_path(build.pack_dir if build.zip_only else build.pack_dir.parent)
        self._open_output_button.setEnabled(True)
        self._refresh_estimate()

    def _open_output_dir(self) -> None:
        directory = self._output_edit.text().strip()
        if not directory:
            self._warn("请先设置输出目录。")
            return
        self._open_path(Path(directory))

    def _open_path(self, path: Path | str) -> None:
        target = Path(path)
        if not target.exists():
            self._warn(f"目录不存在：{target}")
            return
        try:
            if sys.platform.startswith("win"):
                os.startfile(str(target))  # type: ignore[attr-defined]
            elif sys.platform == "darwin":
                os.system(f'open "{target}"')
            else:
                os.system(f'xdg-open "{target}"')
        except OSError as exc:
            self._warn(f"无法打开目录：{exc}")

    # ------------------------------------------------------------------
    # 设置收集与预览
    # ------------------------------------------------------------------

    def _collect_settings(self) -> PackSettings:
        """把左侧面板 + 右侧导出设置合并成 PackSettings。"""
        try:
            base = self._panel.update_settings(self._settings)
        except (TypeError, ValueError) as exc:
            self._log(f"读取界面设置失败：{exc}")
            base = self._settings
        version = self._mc_version_combo.currentData() or base.mc_version
        pack_name = sanitize_pack_name(self._pack_name_edit.text().strip() or base.pack_name)
        settings = base.replace(
            pack_name=pack_name,
            mc_version=str(version),
            pack_format=pack_format_for(str(version)),
            output_dir=self._output_edit.text().strip(),
            export_zip=self._export_zip_check.isChecked(),
            export_faces=self._export_faces_check.isChecked(),
            source_stem=self._source_stem(),
        )
        self._settings = settings
        return settings

    def _on_panel_changed(self) -> None:
        settings = self._panel.update_settings(self._settings)
        self._settings = settings
        self._editor.set_target(self._current_target_kind(), settings.face_size)
        self._log(
            f"设置已更新：类型={settings.kind.value}，分辨率={settings.face_size}px"
        )
        if self._result is not None and self._result.face_size != settings.face_size:
            self._log("单面分辨率已改变，点击「制作图片」重新生成后即可按新分辨率导出。")
        self._refresh_export_state()

    def _on_preview_ready(self) -> None:
        self._log("3D 预览已就绪")
        if self._result is not None:
            self._preview.set_cubemap(self._result.faces)
        self._update_preview_options()

    def _on_preview_error(self, message: str) -> None:
        self._log(f"预览提示：{message}")

    def _on_preview_option_changed(self, *_args: Any) -> None:
        self._update_preview_options()

    def _update_preview_options(self) -> None:
        if self._preview is None:
            return
        self._preview.set_options(
            brightness=self._brightness_slider.value() / 100.0,
            background=self._background_combo.currentData() or "checker",
            showSeams=self._seams_check.isChecked(),
            showLabels=self._labels_check.isChecked(),
            autoRotate=self._auto_rotate_check.isChecked(),
        )
        self._sky_rotation_slider.setEnabled(not self._auto_rotate_check.isChecked())

    def _on_sky_rotation_changed(self, value: int) -> None:
        self._preview.set_sky_rotation(float(value))

    def _refresh_estimate(self) -> None:
        if self._result is None:
            self._estimate_label.setText("预计输出：—")
            return
        try:
            settings = self._collect_settings()
            plan = plan_pack(self._result.faces, settings)
        except ImageError as exc:
            self._estimate_label.setText(f"预计输出：—（{exc}）")
            return
        self._estimate_label.setText(
            f"预计输出：{plan.texture_text} 贴图，ZIP 约 {plan.estimated_zip_text}\n"
            f"输出方式：{'仅保留 ZIP（不保留源文件）' if plan.zip_only else '保留资源包文件夹'}\n"
            f"输出到：{plan.pack_dir.parent}"
        )

    # ------------------------------------------------------------------
    # 通用状态 / 日志
    # ------------------------------------------------------------------

    def _set_busy(self, busy: bool, message: str = "") -> None:
        self._busy = busy
        if hasattr(self._panel, "set_busy"):
            self._panel.set_busy(busy)
        if hasattr(self, "_editor") and self._editor is not None:
            self._editor.set_busy(busy)
        self._progress.setVisible(busy)
        if busy:
            self._progress.setValue(0)
            if message:
                self._status(message)
        else:
            self._progress.setValue(100)
        self._refresh_export_state()

    def _on_progress(self, value: int, message: str) -> None:
        self._progress.setValue(max(0, min(100, int(value))))
        if message:
            self._status(message)

    def _finish_worker(self, worker: QThread) -> None:
        if self._worker is worker:
            self._worker = None
        self._set_busy(False)
        worker.deleteLater()

    def _on_worker_failed(self, message: str) -> None:
        self._set_busy(False)
        self._log(f"失败：{message}")
        self._progress.setVisible(False)
        self._warn(message)
        self._status("操作失败，请查看提示或日志")

    def _status(self, message: str) -> None:
        self._status_label.setText(message)

    def _warn(self, message: str) -> None:
        self._log(f"提示：{message}")
        QMessageBox.warning(self, "提示", message)

    def _log(self, message: str) -> None:
        text = str(message)
        for line in text.splitlines():
            if not line.strip():
                continue
            self._log_view.appendPlainText(line)
            self._log_view.verticalScrollBar().setValue(
                self._log_view.verticalScrollBar().maximum()
            )

    def _show_about(self) -> None:
        QMessageBox.about(
            self,
            f"关于 {APP_TITLE}",
            f"<b>{APP_TITLE} v{APP_VERSION}</b><br><br>"
            "把任意图片转换为 Minecraft Java + OptiFine 自定义天空材质包。<br>"
            "支持 360° 全景图、立方体贴图、普通 3×2 图片，自动处理六面朝向与接缝。<br>"
            "支持 OptiFine 现代布局与 Minecraft 1.8.9 旧版 mcpatcher 布局。<br>"
            "导入后可在「图片调整」页以原尺寸查看、按比例框选或一键缩放。<br><br>"
            "技术栈：PySide6 / Fluent Blue / Pillow / NumPy / three.js。<br><br>"
            f"GitHub：<a href=\"{PROJECT_URL}\">{PROJECT_URL}</a><br>"
            f"QQ 群：<a href=\"{QQ_GROUP_URL}\">{QQ_GROUP_URL}</a><br>"
            f"博客：<a href=\"{BLOG_URL}\">{BLOG_URL}</a><br>"
            f"B 站：<a href=\"{BILIBILI_URL}\">{BILIBILI_URL}</a>",
        )

    # ------------------------------------------------------------------
    # 拖拽（整个窗口都可拖入）
    # ------------------------------------------------------------------

    def dragEnterEvent(self, event: Any) -> None:  # noqa: N802 - Qt 虚函数
        if event.mimeData().hasUrls():
            for url in event.mimeData().urls():
                if url.isLocalFile():
                    event.acceptProposedAction()
                    return
        event.ignore()

    def dragMoveEvent(self, event: Any) -> None:  # noqa: N802
        if event.mimeData().hasUrls():
            event.acceptProposedAction()

    def dropEvent(self, event: Any) -> None:  # noqa: N802
        for url in event.mimeData().urls():
            if url.isLocalFile():
                self._start_load(url.toLocalFile())
                event.acceptProposedAction()
                return
        event.ignore()

    # ------------------------------------------------------------------

    def closeEvent(self, event: Any) -> None:  # noqa: N802
        try:
            self._save_ui_state()
        except Exception:  # noqa: BLE001 - 保存失败不影响关闭
            pass
        if self._busy and self._worker is not None and self._worker.isRunning():
            answer = QMessageBox.question(
                self,
                "正在处理",
                "当前还在处理图片，确定要退出吗？",
            )
            if answer != QMessageBox.StandardButton.Yes:
                event.ignore()
                return
            self._worker.requestInterruption()
            self._worker.wait(2000)
        try:
            if self._preview is not None:
                self._preview.shutdown()
        except Exception:  # noqa: BLE001 - 关闭时不再报错打扰用户
            pass
        super().closeEvent(event)


# ---------------------------------------------------------------------------
# 深色主题
# ---------------------------------------------------------------------------

DARK_STYLE = """
QMainWindow, QDialog { background: #14161a; }
QWidget { color: #e6e9ef; font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif; font-size: 13px; }
QMenuBar { background: #171a20; border-bottom: 1px solid #262c38; }
QMenuBar::item { padding: 5px 10px; background: transparent; }
QMenuBar::item:selected { background: #242a36; border-radius: 4px; }
QMenu { background: #1b1f27; border: 1px solid #2c3242; padding: 4px; }
QMenu::item { padding: 6px 24px 6px 16px; border-radius: 4px; }
QMenu::item:selected { background: #2b3446; }

QStatusBar { background: #171a20; border-top: 1px solid #262c38; color: #9aa4b8; }
QStatusBar QLabel { color: #9aa4b8; }

QSplitter::handle { background: transparent; }
QSplitter::handle:hover { background: #2c3242; }

#Card { background: #1b1f27; border: 1px solid #262c38; border-radius: 10px; }
#CardTitle { color: #c8d0e0; font-weight: 600; font-size: 13px; padding-bottom: 2px; }
#SectionTitle { color: #eef2fa; font-weight: 600; font-size: 15px; }
#HintLabel { color: #8b95a8; font-size: 12px; }
#InfoLabel { color: #b9c2d4; font-size: 12px; }
#TinyLabel { color: #8b95a8; font-size: 11px; }
#StatusLabel { color: #9aa4b8; padding-left: 4px; }
#ImagePreview {
  background: #10131a; border: 1px dashed #313a4d; border-radius: 8px;
  color: #6b768c;
}
QFrame#Toolbar { background: #1b1f27; border: 1px solid #262c38; border-radius: 8px; }

QTabWidget#CenterTabs::pane { border: none; }
QTabWidget#CenterTabs > QTabBar::tab {
  background: #1b1f27; border: 1px solid #262c38; border-bottom: none;
  border-top-left-radius: 8px; border-top-right-radius: 8px;
  padding: 6px 18px; margin-right: 4px; color: #9aa4b8;
}
QTabWidget#CenterTabs > QTabBar::tab:selected { background: #232a37; color: #eef2fa; }
QTabWidget#CenterTabs > QTabBar::tab:hover { color: #e6e9ef; }

#AspectCropView { border: 1px solid #262c38; border-radius: 8px; background: #10131a; }
#adjustButton { padding: 5px 8px; font-size: 12px; }

QPushButton {
  background: #262d3b; border: 1px solid #313a4d; border-radius: 7px;
  padding: 7px 14px; color: #e6e9ef;
}
QPushButton:hover { background: #2e3646; border-color: #3d4a61; }
QPushButton:pressed { background: #232a37; }
QPushButton:disabled { background: #1d222c; color: #5d6678; border-color: #262c38; }
#SmallButton { padding: 5px 10px; font-size: 12px; }
#PrimaryButton {
  background: #3b6fd4; border: 1px solid #4c8dff; border-radius: 9px;
  font-weight: 600; font-size: 15px; color: #ffffff;
}
#PrimaryButton:hover { background: #4c82e6; }
#PrimaryButton:pressed { background: #3362bd; }
#PrimaryButton:disabled { background: #232a37; color: #5d6678; border-color: #2c3242; }

QLineEdit, QComboBox, QDoubleSpinBox, QSpinBox, QTimeEdit {
  background: #10131a; border: 1px solid #2c3242; border-radius: 6px;
  padding: 5px 8px; color: #e6e9ef; selection-background-color: #3b6fd4;
}
QLineEdit:focus, QComboBox:focus, QTimeEdit:focus { border-color: #4c8dff; }
QComboBox::drop-down { border: none; width: 20px; }
QComboBox QAbstractItemView {
  background: #1b1f27; border: 1px solid #2c3242; selection-background-color: #2b3446;
  outline: none;
}

QCheckBox { spacing: 6px; color: #cfd6e4; }
QCheckBox::indicator {
  width: 15px; height: 15px; border-radius: 4px;
  border: 1px solid #3d4a61; background: #10131a;
}
QCheckBox::indicator:checked { background: #4c8dff; border-color: #4c8dff; }

QSlider::groove:horizontal { height: 4px; background: #2c3242; border-radius: 2px; }
QSlider::sub-page:horizontal { background: #4c8dff; border-radius: 2px; }
QSlider::handle:horizontal {
  width: 13px; height: 13px; margin: -5px 0; border-radius: 7px;
  background: #dfe6f5; border: 1px solid #4c8dff;
}

QListWidget, QPlainTextEdit {
  background: #10131a; border: 1px solid #2c3242; border-radius: 6px;
  color: #cbd3e1; selection-background-color: #2b3446;
}
QListWidget::item { padding: 4px 6px; }
QListWidget::item:alternate { background: #141822; }

QProgressBar {
  background: #1d222c; border: 1px solid #2c3242; border-radius: 6px;
  text-align: center; color: #cbd3e1; max-height: 16px;
}
QProgressBar::chunk { background: #4c8dff; border-radius: 5px; }

QScrollArea { background: transparent; border: none; }
QScrollBar:vertical { background: transparent; width: 10px; margin: 2px; }
QScrollBar::handle:vertical { background: #333d4f; border-radius: 5px; min-height: 24px; }
QScrollBar::handle:vertical:hover { background: #42506a; }
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical { height: 0; }
QScrollBar:horizontal { background: transparent; height: 10px; }
QScrollBar::handle:horizontal { background: #333d4f; border-radius: 5px; min-width: 24px; }
QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal { width: 0; }

QToolTip {
  background: #1b1f27; color: #e6e9ef; border: 1px solid #3d4a61;
  border-radius: 4px; padding: 4px 6px;
}
"""


def run(argv: list[str] | None = None) -> int:
    """启动应用（供 main.py 与测试调用）。"""
    app = QApplication.instance()
    if app is None:
        app = QApplication(argv if argv is not None else sys.argv)
    app.setApplicationName("MCSkyPackTool")
    app.setApplicationDisplayName(APP_TITLE)
    app.setApplicationVersion(APP_VERSION)
    app.setWindowIcon(app_icon())
    try:
        ThemeManager.set_theme("dark")
    except Exception:  # noqa: BLE001 - 主题初始化失败不阻断启动
        pass
    window = MainWindow()
    window.show()
    return app.exec()


__all__ = ["MainWindow", "run", "LoadWorker", "ConvertWorker", "ExportWorker", "default_output_dir"]
