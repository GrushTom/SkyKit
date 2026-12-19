"""协议方法处理器：严格校验参数后调用既有 services。

这些处理器不包含任何算法逻辑；所有图像语义都来自 ``sky_backend.services``
（其本身复用未修改的 ``core`` 实现）。
"""

from __future__ import annotations

import threading
from typing import Any, Callable

from .. import __version__
from ..errors import TaskCancelled, invalid_argument
from ..models.settings import ImageKind
from ..services import (
    RANDOM_IMAGE_SOURCES,
    RECOLOR_MODES,
    build_pack_from_file,
    category_support,
    convert_to_directory,
    crop_to_file,
    export_cts_faces_from_file,
    compose_layers,
    fetch_random_image,
    inspect_image,
    plan_pack_from_file,
    recolor_image,
    stretch_to_file,
)
from .spec import (
    METHODS,
    PROTOCOL_VERSION,
    get_bool,
    get_box,
    get_face_size,
    get_str,
    get_size,
    parse_sky,
    reject_unknown,
)


class TaskContext:
    """传给处理器的任务上下文：进度安全下发 + 协作取消检查。"""

    def __init__(
        self,
        task_id: str,
        *,
        stage: str,
        emit_progress: Callable[[str, str, int, str], None],
        cancel_event: threading.Event,
    ) -> None:
        self.task_id = task_id
        self.stage = stage
        self._emit = emit_progress
        self._cancel = cancel_event

    def check_cancelled(self) -> None:
        if self._cancel.is_set():
            raise TaskCancelled()

    def progress(self, percent: int, message: str) -> None:
        self.check_cancelled()
        self._emit(self.task_id, self.stage, percent, message)


_STAGES = {
    "convert_image": "convert",
    "plan_pack": "plan",
    "build_pack": "pack",
    "export_faces": "export",
    "adjust_image": "adjust",
    "random_image_fetch": "random",
    "recolor_image": "recolor",
    "layers_compose": "layers",
}

_PACK_KEYS = frozenset(
    {
        "path",
        "output_dir",
        "kind",
        "face_size",
        "pack_name",
        "mc_version",
        "source_stem",
        "sky",
        "export_zip",
        "export_faces",
        "export_sky_png",
    }
)

_KIND_VALUES = tuple(item.value for item in ImageKind)


def _get_kind(params: dict[str, Any]) -> str | None:
    value = get_str(params, "kind", required=False)
    if value is None:
        return None
    if value not in _KIND_VALUES:
        raise invalid_argument(
            f"kind 无效：{value!r}", supported=list(_KIND_VALUES)
        )
    return value


def _pack_kwargs(params: dict[str, Any]) -> dict[str, Any]:
    return {
        "kind": _get_kind(params),
        "face_size": get_face_size(params),
        "pack_name": get_str(params, "pack_name", required=False, default=None),
        "mc_version": get_str(params, "mc_version", required=False, default=None),
        "source_stem": get_str(params, "source_stem", required=False, default=None),
        "export_zip": get_bool(params, "export_zip", default=True),
        "export_faces": get_bool(params, "export_faces", default=True),
        "export_sky_png": get_bool(params, "export_sky_png", default=True),
        "sky": parse_sky(params),
    }


def _drop_none(kwargs: dict[str, Any]) -> dict[str, Any]:
    """只保留显式提供的参数，让 services 使用自身默认值。"""
    return {key: value for key, value in kwargs.items() if value is not None}


# ---------------------------------------------------------------------------
# 各方法处理器
# ---------------------------------------------------------------------------


def handle_health(params: dict[str, Any], _context: TaskContext) -> dict[str, Any]:
    reject_unknown(params, frozenset())
    return {
        "service": "sky_backend",
        "version": __version__,
        "protocol_version": PROTOCOL_VERSION,
        "qt_required": False,
        "methods": list(METHODS),
        "random_image_sources": [item.to_dict() for item in RANDOM_IMAGE_SOURCES],
        "random_image_categories": category_support(),
    }


def handle_inspect_image(params: dict[str, Any], _context: TaskContext) -> dict[str, Any]:
    reject_unknown(params, frozenset({"path"}))
    path = get_str(params, "path", required=True)
    assert path is not None
    return inspect_image(path).to_dict()


def handle_convert_image(params: dict[str, Any], context: TaskContext) -> dict[str, Any]:
    reject_unknown(
        params,
        frozenset({"path", "output_dir", "kind", "face_size", "write_sky", "write_faces"}),
    )
    path = get_str(params, "path", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    assert path is not None and output_dir is not None
    result = convert_to_directory(
        path,
        output_dir,
        kind=_get_kind(params),
        face_size=get_face_size(params),
        write_sky=bool(get_bool(params, "write_sky", default=True)),
        write_faces=bool(get_bool(params, "write_faces", default=True)),
        progress=context.progress,
    )
    return result.to_dict()


def handle_adjust_image(params: dict[str, Any], context: TaskContext) -> dict[str, Any]:
    reject_unknown(
        params,
        frozenset(
            {
                "path",
                "output",
                "mode",
                "box",
                "target_width",
                "target_height",
                "allow_upscale",
            }
        ),
    )
    path = get_str(params, "path", required=True)
    output = get_str(params, "output", required=True)
    mode = get_str(params, "mode", required=True)
    assert path is not None and output is not None and mode is not None
    context.check_cancelled()
    target = get_size(params)
    box = get_box(params)

    if mode == "crop":
        if box is None:
            raise invalid_argument("crop 模式必须提供 box=[left, top, right, bottom]")
        result = crop_to_file(
            path,
            output,
            box,
            target_size=target,
            allow_upscale=bool(get_bool(params, "allow_upscale", default=False)),
        )
    elif mode == "stretch":
        if target is None:
            raise invalid_argument("stretch 模式必须提供 target_width 与 target_height")
        result = stretch_to_file(path, output, target)
    else:
        raise invalid_argument("mode 必须是 crop 或 stretch", received=mode)

    context.check_cancelled()
    return result.to_dict()


def handle_plan_pack(params: dict[str, Any], _context: TaskContext) -> dict[str, Any]:
    reject_unknown(params, _PACK_KEYS)
    path = get_str(params, "path", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    assert path is not None and output_dir is not None
    result = plan_pack_from_file(
        path,
        output_dir,
        **_drop_none(_pack_kwargs(params)),
    )
    return result.to_dict()


def handle_build_pack(params: dict[str, Any], context: TaskContext) -> dict[str, Any]:
    reject_unknown(params, _PACK_KEYS)
    path = get_str(params, "path", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    assert path is not None and output_dir is not None
    kwargs = _pack_kwargs(params)
    result = build_pack_from_file(
        path,
        output_dir,
        **_drop_none(kwargs),
        progress=context.progress,
    )
    return result.to_dict()


def handle_export_faces(params: dict[str, Any], context: TaskContext) -> dict[str, Any]:
    reject_unknown(
        params,
        frozenset({"path", "output_dir", "kind", "face_size", "source_stem"}),
    )
    path = get_str(params, "path", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    assert path is not None and output_dir is not None
    result = export_cts_faces_from_file(
        path,
        output_dir,
        kind=_get_kind(params),
        face_size=get_face_size(params),
        source_stem=get_str(params, "source_stem", required=False),
        progress=context.progress,
    )
    return result.to_dict()


def handle_random_image_fetch(
    params: dict[str, Any], context: TaskContext
) -> dict[str, Any]:
    """从白名单图源抓一张随机图片到工作目录（网络在后台线程执行）。"""
    reject_unknown(params, frozenset({"source", "category", "output_dir"}))
    source = get_str(params, "source", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    category = get_str(params, "category", required=False) or "random"
    assert source is not None and output_dir is not None
    context.check_cancelled()
    result = fetch_random_image(
        source, output_dir, category=category, progress=context.progress
    )
    context.check_cancelled()
    return result.to_dict()


def handle_recolor_image(
    params: dict[str, Any], context: TaskContext
) -> dict[str, Any]:
    """按 Recolour 引擎的原理给一张图换色，结果落在工作目录的 recolor/ 下。"""
    reject_unknown(
        params, frozenset({"source", "output_dir", "color", "mode", "strength"})
    )
    source = get_str(params, "source", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    color = get_str(params, "color", required=True)
    mode = get_str(params, "mode", required=False) or "auto"
    assert source is not None and output_dir is not None and color is not None
    if mode not in RECOLOR_MODES:
        raise invalid_argument(
            f"不支持的换色模式：{mode}", allowed=list(RECOLOR_MODES)
        )

    raw_strength = params.get("strength", 1.0)
    if isinstance(raw_strength, bool) or not isinstance(raw_strength, (int, float)):
        raise invalid_argument("strength 必须是 0 到 1 之间的数字")
    strength = float(raw_strength)
    if not 0.0 <= strength <= 1.0:
        raise invalid_argument("strength 必须在 0 到 1 之间")

    context.check_cancelled()
    try:
        result = recolor_image(
            source,
            output_dir,
            color,
            mode=mode,
            strength=strength,
            progress=context.progress,
        )
    except (FileNotFoundError, ValueError) as error:
        raise invalid_argument(str(error)) from error
    context.check_cancelled()
    return result.to_dict()


def handle_layers_compose(
    params: dict[str, Any], context: TaskContext
) -> dict[str, Any]:
    """把带透明通道的元素图层合成到 2:1 全景底图，结果落在工作目录的 layers/ 下。"""
    reject_unknown(params, frozenset({"base", "output_dir", "layers"}))
    base = get_str(params, "base", required=True)
    output_dir = get_str(params, "output_dir", required=True)
    layers = params.get("layers", [])
    assert base is not None and output_dir is not None
    if not isinstance(layers, list):
        raise invalid_argument("layers 必须是 JSON 数组")
    context.check_cancelled()
    result = compose_layers(base, output_dir, layers, progress=context.progress)
    context.check_cancelled()
    return result.to_dict()


#: 方法名 → 处理器（health / 业务方法；cancel_task/shutdown 由 server 处理）。
HANDLERS: dict[str, Callable[[dict[str, Any], TaskContext], dict[str, Any]]] = {
    "health": handle_health,
    "inspect_image": handle_inspect_image,
    "convert_image": handle_convert_image,
    "adjust_image": handle_adjust_image,
    "plan_pack": handle_plan_pack,
    "build_pack": handle_build_pack,
    "export_faces": handle_export_faces,
    "random_image_fetch": handle_random_image_fetch,
    "recolor_image": handle_recolor_image,
    "layers_compose": handle_layers_compose,
}

__all__ = [
    "HANDLERS",
    "TaskCancelled",
    "TaskContext",
]
