"""图片调整服务（比例裁剪 / 整图拉伸）。

几何计算全部复用 ``core.image_adjust``（取整、不放大等语义保持不变），
服务层只做加载/落盘/参数换算。
"""

from __future__ import annotations

from pathlib import Path

from ..core.image_adjust import (
    apply_crop,
    apply_stretch,
    largest_centered_crop,
    target_size_for,
)
from ..core.image_loader import load_image
from ..errors import TaskCancelled, invalid_argument, translate_image_error
from ..utils.image_utils import ImageError, save_png
from .results import AdjustResult


def suggested_crop(
    width: int,
    height: int,
    aspect: float,
) -> dict[str, object]:
    """按目标宽高比给出居中最大选区，并附建议输出尺寸。"""
    if width <= 0 or height <= 0:
        raise invalid_argument(f"图片尺寸无效：{width}×{height}")
    if aspect <= 0:
        raise invalid_argument(f"目标宽高比无效：{aspect}")
    box = largest_centered_crop(width, height, aspect)
    return {
        "box": list(box),
        "aspect": aspect,
        "width": box[2] - box[0],
        "height": box[3] - box[1],
    }


def crop_to_file(
    source: str | Path,
    output: str | Path,
    box: tuple[int, int, int, int] | list[int],
    *,
    target_size: tuple[int, int] | list[int] | None = None,
    allow_upscale: bool = False,
) -> AdjustResult:
    """按选区裁剪（可同时缩放到目标尺寸）并保存 PNG。"""
    try:
        box_tuple = tuple(int(value) for value in box)
        if len(box_tuple) != 4:
            raise invalid_argument("选区必须是 (left, top, right, bottom) 四个整数")
        target = tuple(int(value) for value in target_size) if target_size else None
        loaded = load_image(source)
        adjusted = apply_crop(
            loaded.image,
            box_tuple,
            target,
            allow_upscale=allow_upscale,
        )
        saved = save_png(adjusted, output)
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc, default="EXPORT_FAILED") from exc
    return AdjustResult(
        source=str(Path(loaded.path) if loaded.path else Path(str(source))),
        output=str(saved),
        width=adjusted.width,
        height=adjusted.height,
        mode="crop",
    )


def stretch_to_file(
    source: str | Path,
    output: str | Path,
    target_size: tuple[int, int] | list[int],
) -> AdjustResult:
    """把整张图非等比拉伸到目标尺寸并保存 PNG（可能变形，与旧 GUI 语义一致）。"""
    try:
        pair = tuple(int(value) for value in target_size)
        if len(pair) != 2 or pair[0] <= 0 or pair[1] <= 0:
            raise invalid_argument("目标尺寸必须是两个正整数 (width, height)")
        loaded = load_image(source)
        adjusted = apply_stretch(loaded.image, pair)
        saved = save_png(adjusted, output)
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc, default="EXPORT_FAILED") from exc
    return AdjustResult(
        source=str(Path(loaded.path) if loaded.path else Path(str(source))),
        output=str(saved),
        width=adjusted.width,
        height=adjusted.height,
        mode="stretch",
    )


def target_size_for_aspect(aspect: float, face_size: int) -> dict[str, int]:
    """按宽高比与单面分辨率计算建议输出尺寸。"""
    try:
        width, height = target_size_for(aspect, face_size)
    except ImageError as exc:  # pragma: no cover - target_size_for 抛 ImageError
        raise translate_image_error(exc) from exc
    return {"width": width, "height": height}
