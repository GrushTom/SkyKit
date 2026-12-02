# -*- coding: utf-8 -*-
"""MC 天空 3D 预览组件（QWebEngineView + three.js）。

本模块把 `assets/preview/preview.html` 嵌入 Qt 控件，提供一个「站在天空立方体内部」
的实时 3D 预览：

    widget = PreviewWidget(parent)
    widget.ready.connect(on_ready)        # 页面初始化完成（可以开始 set_cubemap）
    widget.error.connect(on_error)        # 中文错误提示（非致命错误也会走这里）
    widget.set_cubemap({"bottom": img, "top": img, ...})   # 六张 PIL.Image
    widget.set_options(brightness=1.2, background="checker", showSeams=True)
    widget.set_sky_rotation(30.0)
    widget.reset_view()
    widget.shutdown()                     # 停止加载并清理临时贴图目录

设计要点：
* 页面必须用本地文件 URL 加载（`QUrl.fromLocalFile`），不能用 `setHtml`，
  否则同目录下的 `preview.js` / `preview.css` / `three.min.js` 无法加载。
* `LocalContentCanAccessFileUrls` 必须打开，否则 file:// 页面无法读取临时贴图。
* 页面尚未加载完成时调用公开方法会把 JS 调用缓存下来，`loadFinished` 之后
  先执行 `SkyPreview.init()`，再按顺序回放缓存。
* QtWebEngine / WebGL 不可用时不会白屏或崩溃：显示中文占位提示并通过
  `error` 信号上报，应用其余功能不受影响。
"""

from __future__ import annotations

import json
import math
import os
import shutil
import sys
import tempfile
import weakref
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from PySide6.QtCore import QSize, Qt, QTimer, QUrl, Signal
from PySide6.QtGui import QColor
from PySide6.QtWidgets import QLabel, QSizePolicy, QVBoxLayout, QWidget

try:  # Pillow 是项目依赖；缺失时仍允许用文件路径设置贴图
    from PIL import Image
except Exception:  # pragma: no cover - 仅在环境缺 Pillow 时触发
    Image = None  # type: ignore[assignment]


# 六个面的固定顺序（与 preview.js 中的 FACE_ORDER 一致）
_FACE_ORDER: Tuple[str, ...] = ("bottom", "top", "east", "south", "west", "north")

# 面名 -> 中文名，用于错误提示
_FACE_CN: Dict[str, str] = {
    "bottom": "下",
    "top": "上",
    "east": "东",
    "south": "南",
    "west": "西",
    "north": "北",
}

# 控制台忽略的噪声（Chromium 找不到 favicon 时的报错，与预览无关）
_CONSOLE_IGNORE = ("favicon.ico",)


def _prepare_webengine_env() -> None:
    """在 QtWebEngine 初始化前追加 Chromium 参数。

    `--enable-unsafe-swiftshader` 允许在没有可用 GPU（或 GPU 被驱动屏蔽）时
    退回到软件 WebGL，避免预览直接不可用。用户已自行设置参数时不重复追加。
    """
    flags = os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "")
    if "--enable-unsafe-swiftshader" in flags:
        return
    os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = (flags + " --enable-unsafe-swiftshader").strip()


# 必须在导入 QtWebEngine 之前设置
_prepare_webengine_env()

try:
    from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineSettings
    from PySide6.QtWebEngineWidgets import QWebEngineView

    _HAS_WEBENGINE = True
    _WEBENGINE_IMPORT_ERROR = ""
except Exception as _exc:  # pragma: no cover - 仅在缺少 QtWebEngine 时触发
    QWebEnginePage = None  # type: ignore[assignment,misc]
    QWebEngineSettings = None  # type: ignore[assignment,misc]
    QWebEngineView = None  # type: ignore[assignment,misc]
    _HAS_WEBENGINE = False
    _WEBENGINE_IMPORT_ERROR = str(_exc)


def _preview_dir() -> Path:
    """返回包含 preview.html 的目录（支持 PyInstaller 打包与环境变量覆盖）。"""
    env = os.environ.get("MCSKY_PREVIEW_DIR")
    if env:
        candidate = Path(env).expanduser()
        if candidate.is_dir():
            return candidate

    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        candidate = Path(meipass) / "assets" / "preview"
        if candidate.is_dir():
            return candidate

    # src/ui/preview_widget.py -> <项目根>/assets/preview
    return Path(__file__).resolve().parents[2] / "assets" / "preview"


def _preview_html_path() -> Path:
    return _preview_dir() / "preview.html"


def _remove_files(paths: List[str]) -> None:
    """尽力删除临时文件（失败忽略：文件可能仍被 Chromium 读取）。"""
    for path in paths:
        try:
            os.unlink(path)
        except OSError:
            pass


def _delete_later(paths: List[str], delay_ms: int = 15000) -> None:
    """延迟删除旧一代贴图文件，避免与尚未完成的图片解码竞争。"""
    if not paths:
        return
    snapshot = list(paths)
    QTimer.singleShot(delay_ms, lambda: _remove_files(snapshot))


def _console_level_name(level: Any) -> str:
    """把 Qt 的控制台级别枚举映射成内部名称。

    注意：PySide6 的枚举是 Python enum.Enum 而不是 IntEnum，`int(level)` 会抛
    TypeError，所以必须直接和枚举成员比较，不能依赖整数值。
    """
    enum_type = getattr(QWebEnginePage, "JavaScriptConsoleMessageLevel", None) if _HAS_WEBENGINE else None
    if enum_type is not None:
        for member_name, label in (
            ("ErrorMessageLevel", "error"),
            ("WarningMessageLevel", "warning"),
            ("InfoMessageLevel", "info"),
        ):
            member = getattr(enum_type, member_name, None)
            if member is not None and level == member:
                return label

    # 兜底：字符串形式（部分版本会传入 int 或枚举名）
    text = str(level or "").lower()
    if "error" in text:
        return "error"
    if "warn" in text:
        return "warning"
    try:
        value = int(level)
    except (TypeError, ValueError):
        return "info"
    if value == 2:
        return "error"
    if value == 1:
        return "warning"
    return "info"


if _HAS_WEBENGINE:

    class _PreviewPage(QWebEnginePage):
        """把 Chromium 控制台消息转发给 PreviewWidget，便于上报中文错误。"""

        def __init__(self, owner: "PreviewWidget", parent: Optional[QWidget] = None) -> None:
            super().__init__(parent)
            self._owner_ref = weakref.ref(owner)

        def javaScriptConsoleMessage(  # noqa: N802 - Qt 虚函数名
            self,
            level: Any,
            message: str,
            line: int,
            source: str,
        ) -> None:
            owner = self._owner_ref()
            if owner is None:
                super().javaScriptConsoleMessage(level, message, line, source)
                return
            owner._handle_console(level, message, line, source)

else:  # pragma: no cover - 无 QtWebEngine 时的占位类型
    _PreviewPage = None  # type: ignore[assignment,misc]


class PreviewWidget(QWidget):
    """MC 天空 3D 预览控件。

    信号：
        ready()       预览页面初始化完成，可以安全地调用 set_cubemap / set_options
        error(str)    中文错误描述（脚本错误、贴图保存失败、WebGL 不可用等）
    """

    ready = Signal()
    error = Signal(str)

    def __init__(self, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)

        self._shutdown = False
        self._page_ready = False
        self._ready_emitted = False
        self._webgl_error_emitted = False
        self._fatal_message: Optional[str] = None

        self._view: Optional[QWebEngineView] = None
        self._page: Optional[QWebEnginePage] = None
        self._html_path: Optional[Path] = None

        # 页面未就绪时缓存的 JS 调用：(script, callback)
        self._pending: List[Tuple[str, Optional[Callable[[Any], None]]]] = []
        self._console: List[Dict[str, Any]] = []
        # 已通过 error 信号上报过的控制台错误文本（避免 three.js 批量报错刷屏）
        self._console_error_texts: set[str] = set()

        # 临时贴图目录
        self._temp_dir: Optional[str] = None
        self._files: List[str] = []
        self._generation = 0

        self.setMinimumSize(320, 200)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)

        self._fallback = QLabel(self)
        self._fallback.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._fallback.setWordWrap(True)
        self._fallback.setStyleSheet(
            "QLabel { background: #14181d; color: #cfd8e3; padding: 18px;"
            " font-size: 13px; line-height: 1.6; }"
        )
        self._fallback.hide()

        self._notice = QLabel(self)
        self._notice.setWordWrap(True)
        self._notice.setStyleSheet(
            "QLabel { background: rgba(20, 24, 30, 225); color: #ffcc66;"
            " border: 1px solid rgba(255, 204, 102, 110); border-radius: 6px;"
            " padding: 8px 10px; font-size: 12px; }"
        )
        self._notice.hide()

        self._layout = QVBoxLayout(self)
        self._layout.setContentsMargins(0, 0, 0, 0)
        self._layout.setSpacing(0)

        if not _HAS_WEBENGINE:
            message = (
                "3D 预览组件不可用（缺少 QtWebEngine）。\n"
                "天空转换、资源包生成与导出功能不受影响。"
            )
            self._fatal(message, emit=False)
            # 构造期间发信号会丢失（调用方还没连上），放到事件循环第一拍
            QTimer.singleShot(0, lambda: self.error.emit(message))
            return

        self._create_view()

    # ------------------------------------------------------------ 构建

    def _create_view(self) -> None:
        html_path = _preview_html_path()
        if not html_path.is_file():
            message = f"3D 预览资源缺失：找不到 {html_path}。"
            self._fatal(message, emit=False)
            QTimer.singleShot(0, lambda: self.error.emit(message))
            return

        try:
            view = QWebEngineView(self)
            page = _PreviewPage(self, view)
            view.setPage(page)
            view.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
            view.setMinimumSize(160, 120)
            page.setBackgroundColor(QColor(11, 14, 18))

            settings = page.settings()
            self._set_web_attribute(settings, "LocalContentCanAccessFileUrls", True)
            self._set_web_attribute(settings, "LocalContentCanAccessRemoteUrls", False)
            self._set_web_attribute(settings, "WebGLEnabled", True)
            self._set_web_attribute(settings, "JavascriptEnabled", True)
            self._set_web_attribute(settings, "Accelerated2dCanvasEnabled", True)
        except Exception as exc:  # pragma: no cover - 极少数环境创建失败
            message = f"3D 预览组件初始化失败：{exc}"
            self._fatal(message, emit=False)
            QTimer.singleShot(0, lambda: self.error.emit(message))
            return

        self._view = view
        self._page = page
        self._html_path = html_path

        self._layout.addWidget(view, 1)
        self._layout.addWidget(self._fallback, 1)

        view.loadFinished.connect(self._on_load_finished)
        try:
            page.renderProcessTerminated.connect(self._on_render_process_terminated)
        except Exception:
            pass

        # 必须使用本地文件 URL，保证同目录 js/css/three.min.js 可加载
        view.load(QUrl.fromLocalFile(str(html_path)))

    @staticmethod
    def _set_web_attribute(settings: Any, name: str, value: bool) -> None:
        """兼容 Qt6 的枚举命名（QWebEngineSettings.WebAttribute.X）。"""
        attribute = None
        web_attribute = getattr(QWebEngineSettings, "WebAttribute", None)
        if web_attribute is not None:
            attribute = getattr(web_attribute, name, None)
        if attribute is None:
            attribute = getattr(QWebEngineSettings, name, None)
        if attribute is None:
            return
        try:
            settings.setAttribute(attribute, value)
        except Exception:
            pass

    # ------------------------------------------------------------ 页面生命周期

    def _on_load_finished(self, ok: bool) -> None:
        if self._shutdown or self._page is None:
            return
        if not ok:
            self._fatal(
                "3D 预览页面加载失败，请确认 assets/preview 目录内容完整"
                "（preview.html / preview.js / preview.css / three.min.js）。"
            )
            return

        self._page_ready = True
        # 先 init()，成功后再回放缓存
        self._run_direct("window.SkyPreview ? window.SkyPreview.init() : false;", self._after_init)

    def _after_init(self, result: Any) -> None:
        if self._shutdown:
            return

        if result == "no-three":
            self._fatal(
                "3D 预览初始化失败：three.js 未能加载，"
                "请确认 assets/preview/three.min.js 存在且完整。"
            )
            return
        if not result:
            self._fatal("3D 预览初始化失败：preview.js 未正确加载。")
            return

        # result 为 true（WebGL 正常）或 'no-webgl'（降级但仍可用）
        self._drain_pending()
        if self._page is None:
            return
        self._run_direct("JSON.stringify(window.SkyPreview.getState())", self._on_state)

    def _on_state(self, raw: Any) -> None:
        state = self._parse_json(raw)
        if isinstance(state, dict) and state.get("webglOk") is False:
            self._show_webgl_notice()
            if not self._webgl_error_emitted:
                self._webgl_error_emitted = True
                self.error.emit(
                    "3D 预览不可用：当前环境无法创建 WebGL 上下文（已尝试软件渲染），"
                    "预览将只显示背景。天空转换与导出功能不受影响。"
                )

        if not self._ready_emitted and not self._shutdown:
            self._ready_emitted = True
            self.ready.emit()

    def _on_render_process_terminated(self, *_args: Any) -> None:
        if self._shutdown:
            return
        self._fatal("3D 预览进程意外退出（可能由显卡驱动或内存不足导致）。")

    def _fatal(self, message: str, emit: bool = True) -> None:
        """致命错误：显示中文占位文字，并让所有等待中的回调以 None 结束。"""
        self._fatal_message = message
        if self._view is not None:
            self._view.hide()
        self._fallback.setText(message)
        self._fallback.show()
        if self._page is not None:
            self._page_ready = False

        pending, self._pending = self._pending, []
        for _script, callback in pending:
            if callback is not None:
                QTimer.singleShot(0, lambda cb=callback: cb(None))

        if emit:
            self.error.emit(message)

    def _show_webgl_notice(self) -> None:
        self._notice.setText(
            "3D 预览不可用：无法创建 WebGL 上下文。\n"
            "可尝试更新显卡驱动，或改用其它设备。"
        )
        self._notice.show()
        self._position_notice()

    # ------------------------------------------------------------ JS 调用与缓存

    def _run_direct(self, script: str, callback: Optional[Callable[[Any], None]] = None) -> None:
        if self._page is None:
            if callback is not None:
                QTimer.singleShot(0, lambda: callback(None))
            return
        try:
            if callback is None:
                self._page.runJavaScript(script)
            else:
                self._page.runJavaScript(script, callback)
        except RuntimeError:
            # 页面对象已销毁（控件正在关闭）
            if callback is not None:
                QTimer.singleShot(0, lambda: callback(None))

    def _exec_js(self, script: str, callback: Optional[Callable[[Any], None]] = None) -> None:
        """页面就绪则立即执行，否则缓存（loadFinished 后按顺序回放）。"""
        if self._shutdown:
            if callback is not None:
                QTimer.singleShot(0, lambda: callback(None))
            return
        if self._page_ready and self._page is not None:
            self._run_direct(script, callback)
        elif self._fatal_message is not None:
            if callback is not None:
                QTimer.singleShot(0, lambda: callback(None))
        else:
            self._pending.append((script, callback))

    def _drain_pending(self) -> None:
        while self._pending and not self._shutdown:
            script, callback = self._pending.pop(0)
            self._run_direct(script, callback)

    @staticmethod
    def _parse_json(raw: Any) -> Any:
        if isinstance(raw, str):
            try:
                return json.loads(raw)
            except (TypeError, ValueError):
                return None
        return raw

    @staticmethod
    def _json_literal(payload: Any) -> str:
        text = json.dumps(payload, ensure_ascii=False)
        # 避免 U+2028 / U+2029 在旧版 JS 解析器里断行
        return text.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

    # ------------------------------------------------------------ 公开 API

    def page(self) -> Optional["QWebEnginePage"]:
        """暴露底层 QWebEnginePage（测试与高级调用用；无 QtWebEngine 时为 None）。"""
        return self._page

    def set_cubemap(self, faces: Dict[str, Any]) -> None:
        """设置六面天空贴图。

        faces 的键为 bottom/top/east/south/west/north，值为 PIL.Image.Image
        （也接受本地图片路径，便于测试）。缺失的面在渲染时用纯色占位。
        """
        if self._shutdown:
            return
        if not isinstance(faces, dict) or not faces:
            self.error.emit("设置天空贴图失败：参数必须是包含六个面的字典。")
            return

        old_files = list(self._files)
        self._files = []
        if old_files:
            _delete_later(old_files)

        self._generation += 1
        generation = self._generation

        mapping: Dict[str, str] = {}
        for name in _FACE_ORDER:
            image = faces.get(name)
            if image is None:
                continue
            try:
                mapping[name] = self._save_face(name, image, generation)
            except Exception as exc:
                self.error.emit(f"保存天空面「{_FACE_CN.get(name, name)}」失败：{exc}")

        if not mapping:
            self.error.emit("设置天空贴图失败：六个面都没有可用的图像。")
            return

        payload = self._json_literal(mapping)
        self._exec_js(f"window.SkyPreview && window.SkyPreview.setCubemap({payload});")

    def set_options(self, **options: Any) -> None:
        """更新预览选项（只处理已知键，未传入的键保持原值）。

        支持：brightness、background、showSeams、showLabels、autoRotate、
        autoRotateSpeed、fov、skyRotation。
        """
        if self._shutdown or not options:
            return
        payload = self._json_literal(options)
        self._exec_js(f"window.SkyPreview && window.SkyPreview.setOptions({payload});")

    def set_sky_rotation(self, degrees: float) -> None:
        """设置天空整组绕世界 (0,0,1)（南）轴的旋转角。"""
        if self._shutdown:
            return
        try:
            value = float(degrees)
        except (TypeError, ValueError):
            self.error.emit(f"设置天空旋转失败：{degrees!r} 不是有效角度。")
            return
        if not math.isfinite(value):
            self.error.emit("设置天空旋转失败：角度必须是有限数值。")
            return
        self._exec_js(f"window.SkyPreview && window.SkyPreview.setSkyRotation({value!r});")

    def reset_view(self) -> None:
        """恢复 yaw=0（朝北）、pitch=0、fov=80。"""
        if self._shutdown:
            return
        self._exec_js("window.SkyPreview && window.SkyPreview.resetView();")

    def sample(
        self,
        yaw: float,
        pitch: float,
        callback: Callable[[Optional[Dict[str, float]]], None],
    ) -> None:
        """CPU 采样：回调收到 {face, u, v}，失败/未就绪时为 None。

        对应 preview.js 的 SkyPreview.debugSample，不需要 WebGL 即可工作。
        """
        if not callable(callback):
            raise TypeError("callback 必须是可调用对象")
        try:
            yaw_value = float(yaw)
            pitch_value = float(pitch)
        except (TypeError, ValueError):
            QTimer.singleShot(0, lambda: callback(None))
            return
        if not (math.isfinite(yaw_value) and math.isfinite(pitch_value)):
            QTimer.singleShot(0, lambda: callback(None))
            return

        script = (
            "(function(){try{return JSON.stringify(window.SkyPreview.debugSample("
            f"{yaw_value!r}, {pitch_value!r}"
            "));}catch(e){return '';}})()"
        )

        def _done(result: Any) -> None:
            data = None
            if isinstance(result, str) and result:
                parsed = self._parse_json(result)
                if isinstance(parsed, dict):
                    data = parsed
            callback(data)

        self._exec_js(script, _done)

    def console_messages(self) -> List[Dict[str, Any]]:
        """返回收集到的控制台消息（测试辅助）。"""
        return [dict(item) for item in self._console]

    def shutdown(self) -> None:
        """停止页面加载并清理临时贴图目录（可重复调用）。"""
        if self._shutdown:
            return
        self._shutdown = True
        self._page_ready = False
        self._pending.clear()

        if self._view is not None:
            try:
                self._view.stop()
            except RuntimeError:
                pass

        if self._temp_dir:
            shutil.rmtree(self._temp_dir, ignore_errors=True)
            self._temp_dir = None
        self._files = []

    # ------------------------------------------------------------ 临时文件

    def _ensure_temp_dir(self) -> None:
        if self._temp_dir and os.path.isdir(self._temp_dir):
            return
        self._temp_dir = tempfile.mkdtemp(prefix="mcsky_preview_")

    def _save_face(self, name: str, image: Any, generation: int) -> str:
        # 允许直接传图片路径（便于测试 / 少一次重新编码）
        if isinstance(image, (str, os.PathLike)):
            path = Path(image)
            if not path.is_file():
                raise FileNotFoundError(f"图像文件不存在：{path}")
            return QUrl.fromLocalFile(str(path)).toString()

        if not hasattr(image, "save") or not hasattr(image, "mode"):
            raise TypeError("天空面必须是 PIL.Image.Image 或本地图片路径")

        self._ensure_temp_dir()
        target = Path(self._temp_dir) / f"{name}-{generation}.png"

        img = image
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA")
        img.save(str(target), format="PNG")

        self._files.append(str(target))
        # Windows 路径用 QUrl 转成 file:///D:/... 形式（正斜杠 + 百分号编码）
        return QUrl.fromLocalFile(str(target)).toString()

    # ------------------------------------------------------------ Qt 事件

    def resizeEvent(self, event: Any) -> None:  # noqa: N802 - Qt 虚函数名
        super().resizeEvent(event)
        if self._notice.isVisible():
            self._position_notice()

    def _position_notice(self) -> None:
        self._notice.setMaximumWidth(max(200, self.width() - 24))
        self._notice.adjustSize()
        self._notice.move(12, 12)
        self._notice.raise_()

    def closeEvent(self, event: Any) -> None:  # noqa: N802 - Qt 虚函数名
        self.shutdown()
        super().closeEvent(event)

    def sizeHint(self) -> QSize:  # noqa: N802 - Qt 虚函数名
        return QSize(560, 380)

    def minimumSizeHint(self) -> QSize:  # noqa: N802 - Qt 虚函数名
        return QSize(320, 200)

    # ------------------------------------------------------------ 控制台转发

    def _handle_console(self, level: Any, message: str, line: int, source: str) -> None:
        level_name = _console_level_name(level)
        self._console.append(
            {"level": level_name, "message": message, "line": line, "source": source}
        )
        if level_name != "error":
            return
        lowered = (message or "").lower()
        if any(token in lowered for token in _CONSOLE_IGNORE):
            return
        text = message if len(message) <= 300 else message[:300] + "…"
        # 同一段错误文本只上报一次：three.js 失败时会连续打印多遍相同信息
        if text in self._console_error_texts:
            return
        self._console_error_texts.add(text)
        self.error.emit(f"预览脚本错误：{text}")
