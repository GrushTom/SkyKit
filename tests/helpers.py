"""测试辅助：用程序生成各种测试图片（ai.md 要求测试图由程序生成）。"""

from __future__ import annotations

import numpy as np
from PIL import Image

from core.optifine_converter import find_orientation, template_face_basis
from models.settings import FACE_ORDER

#: 线性渐变全景图：R = u、G = v、B = (7u + 3v) mod 1，用来校验像素朝向
CODED_WIDTH = 512
CODED_HEIGHT = 256


def coded_color(u: np.ndarray | float, v: np.ndarray | float) -> np.ndarray:
    """``make_coded_equirect`` 中 (u, v) 处的理论颜色（0-255）。"""
    u_arr, v_arr = np.broadcast_arrays(
        np.asarray(u, dtype=np.float64), np.asarray(v, dtype=np.float64)
    )
    r = u_arr * 255.0
    g = v_arr * 255.0
    b = np.mod(u_arr * 7.0 + v_arr * 3.0, 1.0) * 255.0
    return np.stack([r, g, b], axis=-1)


def make_coded_equirect(width: int = CODED_WIDTH, height: int = CODED_HEIGHT) -> Image.Image:
    """生成颜色随 (u, v) 变化的 2:1 全景图，用于校验每个像素的朝向。"""
    u = (np.arange(width) + 0.5) / width
    v = (np.arange(height) + 0.5) / height
    grid_u = u[None, :]
    grid_v = v[:, None]
    rgb = coded_color(grid_u, grid_v)
    return Image.fromarray(np.round(rgb).astype(np.uint8), "RGB")


def smooth_color(u: np.ndarray | float, v: np.ndarray | float) -> np.ndarray:
    """水平方向首尾相接的平滑函数，用于检查接缝（无断线）。"""
    u_arr, v_arr = np.broadcast_arrays(
        np.asarray(u, dtype=np.float64), np.asarray(v, dtype=np.float64)
    )
    r = (np.sin(2.0 * np.pi * u_arr) + 1.0) * 127.5
    g = (np.cos(2.0 * np.pi * u_arr) + 1.0) * 127.5
    b = v_arr * 255.0
    return np.stack([r, g, b], axis=-1)


def make_smooth_equirect(width: int = 512, height: int = 256) -> Image.Image:
    """生成水平方向无缝的平滑 2:1 全景图。"""
    u = (np.arange(width) + 0.5) / width
    v = (np.arange(height) + 0.5) / height
    rgb = smooth_color(u[None, :], v[:, None])
    return Image.fromarray(np.round(rgb).astype(np.uint8), "RGB")


def make_solid_faces(colors: dict[str, tuple[int, int, int]], size: int = 64) -> dict[str, Image.Image]:
    """按面名生成纯色面。"""
    return {
        face: Image.new("RGB", (size, size), tuple(colors[face])) for face in FACE_ORDER
    }


def make_gradient_faces(size: int = 64) -> dict[str, Image.Image]:
    """每个面都用坐标渐变，便于检查旋转/镜像是否正确。"""
    faces: dict[str, Image.Image] = {}
    for index, face in enumerate(FACE_ORDER):
        x = np.arange(size)[None, :]
        y = np.arange(size)[:, None]
        r = np.broadcast_to(x * 255.0 / max(1, size - 1), (size, size))
        g = np.broadcast_to(y * 255.0 / max(1, size - 1), (size, size))
        b = np.full((size, size), index * 40.0)
        arr = np.stack([r, g, b], axis=-1)
        faces[face] = Image.fromarray(np.round(arr).astype(np.uint8), "RGB")
    return faces


def invert_orientation(image: Image.Image, turns: int, mirrored: bool) -> Image.Image:
    """``_orient_to_face`` 的逆操作：把 OptiFine 朝向还原成模板格朝向。"""
    result = image
    if mirrored:
        result = result.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    for _ in range((4 - turns) % 4):
        result = result.transpose(Image.Transpose.ROTATE_270)
    return result


def make_template_net(faces: dict[str, Image.Image], cell_size: int) -> Image.Image:
    """用六个面拼出一张「官方 3×2 模板」格式的图片（供转换测试使用）。"""
    from core.optifine_converter import TEMPLATE_CELL_FOR_FACE

    cells: list[Image.Image | None] = [None] * 6
    for face in FACE_ORDER:
        turns, mirrored = find_orientation(face)
        cell = invert_orientation(faces[face], turns, mirrored)
        cells[TEMPLATE_CELL_FOR_FACE[face]] = cell.resize((cell_size, cell_size), Image.Resampling.LANCZOS)

    net = Image.new("RGB", (cell_size * 3, cell_size * 2))
    for index, cell in enumerate(cells):
        if cell is None:
            raise AssertionError(f"模板格 {index} 未填充")
        net.paste(cell, ((index % 3) * cell_size, (index // 3) * cell_size))
    return net


def make_plain_3x2(cell_size: int = 64) -> Image.Image:
    """普通 3×2 图片：六格颜色互不相同，颜色值编码格子序号 1-6。"""
    palette = [
        (255, 0, 0),
        (0, 255, 0),
        (0, 0, 255),
        (255, 255, 0),
        (255, 0, 255),
        (0, 255, 255),
    ]
    image = Image.new("RGB", (cell_size * 3, cell_size * 2))
    for index, color in enumerate(palette):
        image.paste(
            Image.new("RGB", (cell_size, cell_size), color),
            ((index % 3) * cell_size, (index // 3) * cell_size),
        )
    return image


def mean_abs_diff(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.mean(np.abs(a.astype(np.float64) - b.astype(np.float64))))


__all__ = [
    "CODED_HEIGHT",
    "CODED_WIDTH",
    "coded_color",
    "make_coded_equirect",
    "smooth_color",
    "make_smooth_equirect",
    "make_solid_faces",
    "make_gradient_faces",
    "invert_orientation",
    "make_template_net",
    "make_plain_3x2",
    "mean_abs_diff",
    "template_face_basis",
]
