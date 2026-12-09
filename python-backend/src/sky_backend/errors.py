"""服务层结构化错误。

Core 仍抛出中文 ``ImageError``；服务层在此把它转换成带稳定 ``code`` 的
:class:`BackendError`，供 CLI / 未来的 JSON Lines 协议使用。
"""

from __future__ import annotations

from typing import Any

from .utils.image_utils import ImageError

#: 稳定错误码（协议阶段可继续补充，但不得随意重命名既有值）。
ERROR_CODES: tuple[str, ...] = (
    "INVALID_ARGUMENT",
    "UNSUPPORTED_FORMAT",
    "FILE_NOT_FOUND",
    "INVALID_IMAGE",
    "IMAGE_TOO_SMALL",
    "IMAGE_TOO_LARGE",
    "CONVERSION_FAILED",
    "EXPORT_FAILED",
    "IO_ERROR",
    "INTERNAL_ERROR",
    # ---- 随机出图 ----
    "NETWORK_FAILED",
    "SOURCE_NOT_ALLOWED",
    # ---- 协议层（JSON Lines v1）----
    "INVALID_REQUEST",
    "UNSUPPORTED_PROTOCOL_VERSION",
    "UNKNOWN_METHOD",
    "DUPLICATE_REQUEST_ID",
    "TASK_NOT_FOUND",
    "CANCELLED",
    "SHUTTING_DOWN",
)


class TaskCancelled(Exception):
    """协作式取消信号（由协议层抛出；services 必须原样向上传播）。"""


class BackendError(Exception):
    """带稳定错误码与中文消息的服务层错误。"""

    def __init__(self, code: str, message: str, details: dict[str, Any] | None = None) -> None:
        if code not in ERROR_CODES:
            code = "INTERNAL_ERROR"
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.details:
            payload["details"] = self.details
        return payload

    def __str__(self) -> str:  # pragma: no cover - 仅用于日志可读性
        return f"[{self.code}] {self.message}"


def _classify_image_error(message: str) -> str:
    """按 Core 的中文错误消息归类错误码（Core 暂不改动）。"""
    if "不存在" in message:
        return "FILE_NOT_FOUND"
    if "不支持的图片格式" in message or "扩展名" in message:
        return "UNSUPPORTED_FORMAT"
    if "太小" in message:
        return "IMAGE_TOO_SMALL"
    if "过大" in message or "超出安全范围" in message:
        return "IMAGE_TOO_LARGE"
    if "无法识别" in message or "读取图片失败" in message or "图片为空" in message:
        return "INVALID_IMAGE"
    if "分辨率" in message or "参数" in message or "无效" in message or "必须" in message:
        return "INVALID_ARGUMENT"
    return "INVALID_IMAGE"


def translate_image_error(exc: Exception, *, default: str = "CONVERSION_FAILED") -> BackendError:
    """把 Core 的 ``ImageError`` 转成 ``BackendError``；其他异常归为默认码。"""
    if isinstance(exc, BackendError):
        return exc
    if isinstance(exc, ImageError):
        return BackendError(_classify_image_error(str(exc)), str(exc))
    if isinstance(exc, FileNotFoundError):
        return BackendError("FILE_NOT_FOUND", str(exc))
    if isinstance(exc, OSError):
        return BackendError("IO_ERROR", f"文件读写失败：{exc}")
    return BackendError(default, f"处理失败：{exc}", {"type": type(exc).__name__})


def invalid_argument(message: str, **details: Any) -> BackendError:
    """构造参数错误。"""
    return BackendError("INVALID_ARGUMENT", message, details or None)
