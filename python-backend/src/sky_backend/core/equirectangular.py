"""等距柱状（equirectangular）全景图 -> 立方体六面。

约定（与常见 360° 全景图一致）：
- u = 0 在图片最左、u = 1 在最右；经度方向首尾相接（环绕）。
- v = 0 在图片最上（天顶）、v = 1 在最下（天底）。
- 图片水平中线（v = 0.5）对应地平线；图片水平中心（u = 0.5）对应正北（-Z）。
- 经度：u = 1/4 -> 正西，u = 1/2 -> 正北，u = 3/4 -> 正东（正东对应 +X）。
"""

from __future__ import annotations

from typing import Callable

import numpy as np
from PIL import Image

from .cubemap import face_directions
from ..models.settings import FACE_LABELS_ZH, FACE_ORDER
from ..utils.image_utils import (
    ImageError,
    ensure_rgb,
    from_numpy_rgb,
    resize_lanczos,
    sample_bilinear,
    to_numpy_rgb,
)

ProgressCallback = Callable[[int, str], None]


def directions_to_equirect_uv(directions: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """世界方向 -> 等距柱状图归一化坐标 (u, v)。

    directions: (..., 3)，不必归一化。
    """
    dirs = np.asarray(directions, dtype=np.float64)
    norms = np.linalg.norm(dirs, axis=-1, keepdims=True)
    unit = dirs / np.maximum(norms, 1e-12)
    x = unit[..., 0]
    y = unit[..., 1]
    z = unit[..., 2]
    lon = np.arctan2(x, -z)  # 北 = 0, 东 = +pi/2
    u = lon / (2.0 * np.pi) + 0.5
    elevation = np.arcsin(np.clip(y, -1.0, 1.0))
    v = 0.5 - elevation / np.pi
    return u, v


def equirect_uv_to_direction(u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """等距柱状图归一化坐标 (u, v) -> 单位方向向量（用于测试）。"""
    lon = (np.asarray(u, dtype=np.float64) - 0.5) * 2.0 * np.pi
    elevation = (0.5 - np.asarray(v, dtype=np.float64)) * np.pi
    cos_elev = np.cos(elevation)
    x = np.sin(lon) * cos_elev
    y = np.sin(elevation)
    z = -np.cos(lon) * cos_elev
    return np.stack([x, y, z], axis=-1)


def sample_equirect(source: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """在等距柱状图像数组上采样（u 环绕、v 夹紧、双线性）。"""
    return sample_bilinear(source, u, v, wrap_u=True)


def pick_supersample(width: int, face_size: int, supersample: int | None = None) -> int:
    """选择超采样倍率：源图远大于目标面时做 2x 超采样再降采样，减少摩尔纹。"""
    if supersample is not None:
        if supersample not in (1, 2, 4):
            raise ImageError("supersample 只能是 1、2 或 4")
        return supersample
    if width >= 2 * face_size and face_size <= 1024:
        return 2
    return 1


def equirect_to_faces(
    image: Image.Image,
    face_size: int,
    progress: ProgressCallback | None = None,
    supersample: int | None = None,
) -> dict[str, Image.Image]:
    """把 2:1 全景图转换成六个正方形面（每个面 face_size x face_size）。"""
    if face_size <= 0:
        raise ImageError("面尺寸必须为正数")
    rgb = ensure_rgb(image)
    width, height = rgb.size
    if width < 8 or height < 8:
        raise ImageError(f"全景图尺寸过小：{width}x{height}")
    source = to_numpy_rgb(rgb)
    factor = pick_supersample(width, face_size, supersample)
    work_size = face_size * factor
    faces: dict[str, Image.Image] = {}

    for index, face in enumerate(FACE_ORDER):
        if progress is not None:
            progress(int(index / len(FACE_ORDER) * 100), f"正在生成{FACE_LABELS_ZH[face]}…")
        face_array = _render_face(source, face, work_size, face_size, factor)
        result = from_numpy_rgb(face_array)
        if factor > 1:
            result = resize_lanczos(result, face_size)
        faces[face] = result

    if progress is not None:
        progress(100, "六面生成完成")
    return faces


def _render_face(
    source: np.ndarray,
    face: str,
    work_size: int,
    face_size: int,
    factor: int,
) -> np.ndarray:
    """按行分块渲染一个面，控制内存占用。"""
    chunk_rows = max(16, min(work_size, 256))
    output = np.empty((work_size, work_size, 3), dtype=np.float32)
    for row_start in range(0, work_size, chunk_rows):
        row_end = min(row_start + chunk_rows, work_size)
        dirs = face_directions(face, work_size, row_start=row_start, row_end=row_end)
        u, v = directions_to_equirect_uv(dirs)
        output[row_start:row_end] = sample_equirect(source, u, v)
    return output
