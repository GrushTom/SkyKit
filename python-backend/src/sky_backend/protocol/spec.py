"""协议常量、信封结构与参数校验工具。"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from ..errors import BackendError, invalid_argument
from ..models.settings import BLEND_MODES, FACE_SIZES, SkyProperties, validate_time_text

#: 当前协议版本。任何不兼容变更都必须递增主版本。
PROTOCOL_VERSION = 1

#: 协议层错误码（与 services 错误码合并使用；不得随意重命名）。
PROTOCOL_ERROR_CODES: tuple[str, ...] = (
    "INVALID_REQUEST",
    "UNSUPPORTED_PROTOCOL_VERSION",
    "UNKNOWN_METHOD",
    "DUPLICATE_REQUEST_ID",
    "TASK_NOT_FOUND",
    "CANCELLED",
    "SHUTTING_DOWN",
)

#: 允许通过协议调用的方法（顺序用于 health 自描述）。
METHODS: tuple[str, ...] = (
    "health",
    "inspect_image",
    "convert_image",
    "adjust_image",
    "plan_pack",
    "build_pack",
    "export_faces",
    "random_image_fetch",
    "recolor_image",
    "layers_compose",
    "cancel_task",
    "shutdown",
)

#: 需要 task_id 的异步方法（其余方法同步处理，但仍会在响应中带 task_id）。
ASYNC_METHODS: tuple[str, ...] = (
    "convert_image",
    "adjust_image",
    "plan_pack",
    "build_pack",
    "export_faces",
    "random_image_fetch",
    "recolor_image",
    "layers_compose",
)


@dataclass(frozen=True)
class RequestMessage:
    request_id: str
    method: str
    params: dict[str, Any] = field(default_factory=dict)
    task_id: str | None = None


@dataclass(frozen=True)
class ResponseMessage:
    request_id: str | None
    ok: bool
    result: Any = None
    error: dict[str, Any] | None = None
    task_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "protocol_version": PROTOCOL_VERSION,
            "type": "response",
            "request_id": self.request_id,
            "ok": self.ok,
        }
        if self.task_id is not None:
            payload["task_id"] = self.task_id
        if self.ok:
            payload["result"] = self.result
        else:
            payload["error"] = self.error or {
                "code": "INTERNAL_ERROR",
                "message": "未知错误",
            }
        return payload


@dataclass(frozen=True)
class EventMessage:
    task_id: str
    event: str
    data: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "protocol_version": PROTOCOL_VERSION,
            "type": "event",
            "task_id": self.task_id,
            "event": self.event,
            "data": self.data,
        }


def parse_request(payload: Any) -> RequestMessage:
    """校验并解析一条请求消息，失败抛 :class:`BackendError`。"""
    if not isinstance(payload, dict):
        raise BackendError("INVALID_REQUEST", "请求必须是 JSON 对象")

    version = payload.get("protocol_version")
    if version != PROTOCOL_VERSION:
        raise BackendError(
            "UNSUPPORTED_PROTOCOL_VERSION",
            f"不支持的协议版本：{version!r}（本后端支持 {PROTOCOL_VERSION}）",
            {"supported": PROTOCOL_VERSION, "received": version},
        )

    message_type = payload.get("type")
    if message_type != "request":
        raise BackendError("INVALID_REQUEST", f"消息类型必须是 request，实际为 {message_type!r}")

    request_id = payload.get("request_id")
    if not isinstance(request_id, str) or not request_id.strip():
        raise BackendError("INVALID_REQUEST", "request_id 必须是非空字符串")

    method = payload.get("method")
    if not isinstance(method, str) or not method.strip():
        raise BackendError("INVALID_REQUEST", "method 必须是非空字符串")

    params = payload.get("params", {})
    if params is None:
        params = {}
    if not isinstance(params, dict):
        raise invalid_argument("params 必须是 JSON 对象")

    task_id = payload.get("task_id")
    if task_id is not None and (not isinstance(task_id, str) or not task_id.strip()):
        raise BackendError("INVALID_REQUEST", "task_id 必须是非空字符串（可省略）")

    return RequestMessage(
        request_id=request_id.strip(),
        method=method.strip(),
        params=dict(params),
        task_id=task_id.strip() if isinstance(task_id, str) else None,
    )


# ---------------------------------------------------------------------------
# 参数校验工具（协议层严格校验，未知参数一律拒绝）
# ---------------------------------------------------------------------------


def reject_unknown(params: dict[str, Any], allowed: set[str] | frozenset[str]) -> None:
    unknown = sorted(set(params) - set(allowed))
    if unknown:
        raise invalid_argument(
            f"不支持的参数：{', '.join(unknown)}",
            supported=sorted(allowed),
        )


def get_str(
    params: dict[str, Any],
    name: str,
    *,
    required: bool = True,
    default: str | None = None,
    allow_empty: bool = False,
) -> str | None:
    if name not in params:
        if required:
            raise invalid_argument(f"缺少必填参数：{name}")
        return default
    value = params[name]
    if not isinstance(value, str):
        raise invalid_argument(f"参数 {name} 必须是字符串")
    if not allow_empty and not value.strip():
        raise invalid_argument(f"参数 {name} 不能为空")
    return value if allow_empty else value.strip()


def get_int(
    params: dict[str, Any],
    name: str,
    *,
    default: int | None = None,
    required: bool = False,
    minimum: int | None = None,
    maximum: int | None = None,
) -> int | None:
    if name not in params:
        if required:
            raise invalid_argument(f"缺少必填参数：{name}")
        return default
    value = params[name]
    if isinstance(value, bool) or not isinstance(value, int):
        raise invalid_argument(f"参数 {name} 必须是整数")
    if minimum is not None and value < minimum:
        raise invalid_argument(f"参数 {name} 不能小于 {minimum}")
    if maximum is not None and value > maximum:
        raise invalid_argument(f"参数 {name} 不能大于 {maximum}")
    return value


def get_bool(
    params: dict[str, Any],
    name: str,
    *,
    default: bool | None = None,
) -> bool | None:
    if name not in params:
        return default
    value = params[name]
    if not isinstance(value, bool):
        raise invalid_argument(f"参数 {name} 必须是布尔值")
    return value


def get_face_size(params: dict[str, Any]) -> int:
    value = get_int(params, "face_size", default=1024, minimum=1)
    assert value is not None
    if value not in FACE_SIZES:
        raise invalid_argument(
            f"face_size 必须是 {', '.join(str(size) for size in FACE_SIZES)} 之一",
            received=value,
        )
    return value


def get_box(params: dict[str, Any], name: str = "box") -> tuple[int, int, int, int] | None:
    """解析选区 ``[left, top, right, bottom]``。"""
    if name not in params:
        return None
    value = params[name]
    if not isinstance(value, (list, tuple)) or len(value) != 4:
        raise invalid_argument(f"参数 {name} 必须是 [left, top, right, bottom] 四个整数")
    parts: list[int] = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, int):
            raise invalid_argument(f"参数 {name} 中的坐标必须是整数")
        parts.append(item)
    left, top, right, bottom = parts
    if left < 0 or top < 0:
        raise invalid_argument(f"参数 {name} 的 left/top 不能为负")
    if right <= left or bottom <= top:
        raise invalid_argument(f"参数 {name} 必须满足 right>left 且 bottom>top")
    return left, top, right, bottom


def get_size(params: dict[str, Any], prefix: str = "target") -> tuple[int, int] | None:
    """解析 ``target_width`` / ``target_height``（两者必须同时提供）。"""
    width_name = f"{prefix}_width"
    height_name = f"{prefix}_height"
    if width_name not in params and height_name not in params:
        return None
    if width_name not in params or height_name not in params:
        raise invalid_argument(f"{width_name} 与 {height_name} 必须同时提供")
    width = get_int(params, width_name, required=True, minimum=1)
    height = get_int(params, height_name, required=True, minimum=1)
    assert width is not None and height is not None
    return width, height


def parse_sky(params: dict[str, Any]) -> dict[str, Any] | None:
    """校验并规范化 sky 参数对象（白名单 + 取值校验）。"""
    if "sky" not in params:
        return None
    value = params["sky"]
    if value is None:
        return None
    if not isinstance(value, dict):
        raise invalid_argument("参数 sky 必须是 JSON 对象")

    allowed = {
        "blend",
        "rotate",
        "speed",
        "use_fade",
        "start_fade_in",
        "end_fade_in",
        "start_fade_out",
        "end_fade_out",
    }
    reject_unknown(value, allowed)

    overrides: dict[str, Any] = {}
    if "blend" in value:
        blend = value["blend"]
        if blend not in BLEND_MODES:
            raise invalid_argument(
                f"sky.blend 无效：{blend!r}", supported=list(BLEND_MODES)
            )
        overrides["blend"] = blend
    if "rotate" in value:
        if not isinstance(value["rotate"], bool):
            raise invalid_argument("sky.rotate 必须是布尔值")
        overrides["rotate"] = value["rotate"]
    if "use_fade" in value:
        if not isinstance(value["use_fade"], bool):
            raise invalid_argument("sky.use_fade 必须是布尔值")
        overrides["use_fade"] = value["use_fade"]
    if "speed" in value:
        speed = value["speed"]
        if isinstance(speed, bool) or not isinstance(speed, (int, float)):
            raise invalid_argument("sky.speed 必须是数字")
        if not 0.0 <= float(speed) <= 16.0:
            raise invalid_argument("sky.speed 必须在 0 到 16 之间")
        overrides["speed"] = float(speed)
    for time_field in ("start_fade_in", "end_fade_in", "start_fade_out", "end_fade_out"):
        if time_field in value:
            text = value[time_field]
            if not isinstance(text, str) or not validate_time_text(text):
                raise invalid_argument(f"sky.{time_field} 必须是 hh:mm 格式")
            overrides[time_field] = text.strip()

    merged = SkyProperties().replace(**overrides)
    issues = merged.validate()
    if issues:
        raise invalid_argument("；".join(issues))
    return overrides
