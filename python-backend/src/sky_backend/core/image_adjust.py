"""图片比例调整：计算目标比例、居中裁剪框、裁剪缩放。

这些函数不依赖 Qt，方便单元测试；界面层（``ui/image_editor.py``）只负责
展示图片与编辑选择框，真正的像素处理都在这里完成。
"""

from __future__ import annotations

from PIL import Image

from ..models.settings import ImageKind
from ..utils.image_utils import ImageError, ensure_rgb, resize_lanczos

#: 360 度全景图（等距柱状投影）的目标宽高比
ASPECT_EQUIRECTANGULAR = 2.0
#: 立方体贴图 / 3×2 六等分图片的目标宽高比
ASPECT_CUBEMAP = 1.5
#: 选框的最小边长（像素）
MIN_SELECTION_SIDE = 8

#: 目标宽高比 -> 输出尺寸的网格（相对单面分辨率）
_TARGET_GRID: dict[float, tuple[int, int]] = {
    ASPECT_EQUIRECTANGULAR: (4, 2),
    ASPECT_CUBEMAP: (3, 2),
}


def aspect_for_kind(kind: ImageKind, detected: ImageKind | None = None) -> float:
    """按图片类型给出转换要求的目标宽高比。

    - 360° 全景：2:1
    - 立方体贴图 / 普通 3×2 六等分：3:2
    - 自动检测：优先采用检测结果，无法确定时按 3:2（最常见的天空盒输入）
    """
    if kind is ImageKind.EQUIRECTANGULAR:
        return ASPECT_EQUIRECTANGULAR
    if kind in (ImageKind.CUBEMAP, ImageKind.PLAIN):
        return ASPECT_CUBEMAP
    if detected is ImageKind.EQUIRECTANGULAR:
        return ASPECT_EQUIRECTANGULAR
    return ASPECT_CUBEMAP


def target_size_for(aspect: float, face_size: int) -> tuple[int, int]:
    """按目标比例与单面分辨率，给出建议的输入图片尺寸。

    2:1 全景取 ``(4×单面, 2×单面)``：每 90° 恰好对应单面像素数，采样无损；
    3:2 图片取 ``(3×单面, 2×单面)``：六个格子正好都是单面大小。
    """
    if face_size <= 0:
        raise ImageError("单面分辨率必须为正整数")
    key = _match_aspect_key(aspect)
    cols, rows = _TARGET_GRID[key]
    return cols * face_size, rows * face_size


def _match_aspect_key(aspect: float) -> float:
    for key in _TARGET_GRID:
        if abs(aspect - key) <= 0.01:
            return key
    raise ImageError(f"不支持的目标宽高比：{aspect}")


def ratio_matches(width: int, height: int, aspect: float, tolerance: float = 0.01) -> bool:
    """判断图片宽高比是否满足目标比例（相对误差 tolerance）。"""
    if width <= 0 or height <= 0:
        return False
    return abs(width / height - aspect) / aspect <= tolerance


def largest_centered_crop(width: int, height: int, aspect: float) -> tuple[int, int, int, int]:
    """在 ``width×height`` 的图片内，取最大的、居中的、符合比例的裁剪框。

    返回 ``(left, top, right, bottom)``（右下开区间），可直接用于 ``Image.crop``。
    """
    if width <= 0 or height <= 0:
        raise ImageError("图片尺寸无效")
    if aspect <= 0:
        raise ImageError("目标宽高比必须为正数")
    if width / height > aspect:
        crop_h = height
        crop_w = min(width, max(1, int(round(height * aspect))))
    else:
        crop_w = width
        crop_h = min(height, max(1, int(round(width / aspect))))
    left = (width - crop_w) // 2
    top = (height - crop_h) // 2
    return left, top, left + crop_w, top + crop_h


def normalize_crop(
    box: tuple[int, int, int, int],
    image_size: tuple[int, int],
    aspect: float,
) -> tuple[int, int, int, int]:
    """把任意选择框夹取到图片范围内，并尽量调整为符合比例的形状。"""
    width, height = image_size
    if width <= 0 or height <= 0:
        raise ImageError("图片尺寸无效")
    left, top, right, bottom = (int(round(value)) for value in box)
    if right < left:
        left, right = right, left
    if bottom < top:
        top, bottom = bottom, top
    left = max(0, min(left, width - 1))
    top = max(0, min(top, height - 1))
    right = max(left + 1, min(right, width))
    bottom = max(top + 1, min(bottom, height))
    crop_w = right - left
    crop_h = bottom - top
    if crop_w / crop_h > aspect:
        crop_w = max(1, int(round(crop_h * aspect)))
    else:
        crop_h = max(1, int(round(crop_w / aspect)))
    crop_w = min(crop_w, width)
    crop_h = min(crop_h, height)
    center_x = (left + right) / 2.0
    center_y = (top + bottom) / 2.0
    new_left = int(round(center_x - crop_w / 2.0))
    new_top = int(round(center_y - crop_h / 2.0))
    new_left = max(0, min(new_left, width - crop_w))
    new_top = max(0, min(new_top, height - crop_h))
    return new_left, new_top, new_left + crop_w, new_top + crop_h


def box_size(box: tuple[int, int, int, int]) -> tuple[int, int]:
    left, top, right, bottom = box
    return right - left, bottom - top


def selection_too_small(box: tuple[int, int, int, int], min_side: int = MIN_SELECTION_SIDE) -> str | None:
    """选择框太小则返回中文提示，否则返回 None。"""
    width, height = box_size(box)
    if width < min_side or height < min_side:
        return f"选择框太小（{width}×{height}），请至少选择 {min_side}×{min_side} 像素的区域"
    return None


def apply_crop(
    image: Image.Image,
    box: tuple[int, int, int, int],
    target_size: tuple[int, int] | None = None,
    *,
    allow_upscale: bool = False,
) -> Image.Image:
    """按选择框裁剪图片；提供了 ``target_size`` 时缩放到该尺寸。

    默认不放大：只有裁剪结果比目标尺寸大时才降采样（避免把小图拉糊）；
    用户明确「一键缩放」时由调用方传 ``allow_upscale=True``。
    """
    if image is None:
        raise ImageError("图片为空")
    problem = selection_too_small(box)
    if problem:
        raise ImageError(problem)
    left, top, right, bottom = (int(round(value)) for value in box)
    width, height = image.size
    if left < 0 or top < 0 or right > width or bottom > height or right <= left or bottom <= top:
        raise ImageError(f"选择框超出图片范围：{box}（图片 {width}×{height}）")
    cropped = ensure_rgb(image.crop((left, top, right, bottom)))
    if target_size is None:
        return cropped
    target_w, target_h = int(target_size[0]), int(target_size[1])
    if target_w <= 0 or target_h <= 0:
        raise ImageError("目标尺寸必须为正整数")
    should_resize = allow_upscale or (cropped.width >= target_w and cropped.height >= target_h)
    if should_resize and cropped.size != (target_w, target_h):
        cropped = resize_lanczos(cropped, (target_w, target_h))
    return cropped


def apply_stretch(image: Image.Image, target_size: tuple[int, int]) -> Image.Image:
    """把整张图片非等比缩放到目标尺寸（一键缩放，可能产生变形）。"""
    if image is None:
        raise ImageError("图片为空")
    target_w, target_h = int(target_size[0]), int(target_size[1])
    if target_w <= 0 or target_h <= 0:
        raise ImageError("目标尺寸必须为正整数")
    rgb = ensure_rgb(image)
    if rgb.size == (target_w, target_h):
        return rgb
    return resize_lanczos(rgb, (target_w, target_h))


def describe_box(box: tuple[int, int, int, int], aspect: float | None = None) -> str:
    """把选择框描述成中文文本，例如 ``3072×2048（比例 1.50:1）``。"""
    width, height = box_size(box)
    if aspect is None or height <= 0:
        return f"{width}×{height}"
    return f"{width}×{height}（比例 {width / height:.2f}:1，要求 {aspect:.2f}:1）"
