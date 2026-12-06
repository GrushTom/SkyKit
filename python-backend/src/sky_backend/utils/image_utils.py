"""图片工具函数：格式统一、缩放、裁剪、网格拆分/合成、双线性采样。"""

from __future__ import annotations

from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image

#: 允许导入的图片扩展名
SUPPORTED_IMAGE_EXTS: tuple[str, ...] = (".png", ".jpg", ".jpeg", ".webp")


class ImageError(Exception):
    """图片处理错误（消息为面向用户的中文）。"""


def is_supported_image_file(path: str | Path) -> bool:
    """判断扩展名是否为支持的图片格式。"""
    return Path(path).suffix.lower() in SUPPORTED_IMAGE_EXTS


def ensure_rgb(image: Image.Image) -> Image.Image:
    """把任意模式的图片转换为 RGB。

    带透明通道的图片会按黑色底进行合成，避免天空出现未定义颜色。
    """
    if image is None:
        raise ImageError("图片为空")
    if image.mode == "RGB":
        return image
    if image.mode in ("RGBA", "LA", "PA") or (
        image.mode == "P" and "transparency" in image.info
    ):
        rgba = image.convert("RGBA")
        background = Image.new("RGBA", rgba.size, (0, 0, 0, 255))
        return Image.alpha_composite(background, rgba).convert("RGB")
    return image.convert("RGB")


def ensure_rgba(image: Image.Image) -> Image.Image:
    """把图片转换为 RGBA。"""
    if image.mode == "RGBA":
        return image
    return image.convert("RGBA")


def resize_lanczos(image: Image.Image, size: int | tuple[int, int]) -> Image.Image:
    """使用 LANCZOS 高质量缩放。size 为整数时视为正方形边长。"""
    if isinstance(size, int):
        target = (size, size)
    else:
        target = (int(size[0]), int(size[1]))
    if target[0] <= 0 or target[1] <= 0:
        raise ImageError(f"非法的缩放尺寸：{target}")
    if image.size == target:
        return image
    return image.resize(target, Image.Resampling.LANCZOS)


def center_crop_square(image: Image.Image) -> Image.Image:
    """居中裁剪为正方形（不拉伸）。"""
    w, h = image.size
    if w == h:
        return image
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    return image.crop((left, top, left + side, top + side))


def fit_square(image: Image.Image, size: int) -> Image.Image:
    """把图片变成 size x size：非正方形先居中裁剪再 LANCZOS 缩放。"""
    return resize_lanczos(center_crop_square(ensure_rgb(image)), size)


def split_grid(image: Image.Image, cols: int, rows: int) -> list[Image.Image]:
    """把图片按 cols x rows 等分（像素级整除，余数分配给靠前的格子，不丢像素）。"""
    if cols <= 0 or rows <= 0:
        raise ImageError("网格行列数必须为正数")
    w, h = image.size
    if w < cols or h < rows:
        raise ImageError(f"图片尺寸 {w}x{h} 太小，无法拆分为 {cols}x{rows} 个格子")
    xs = _split_spans(w, cols)
    ys = _split_spans(h, rows)
    cells: list[Image.Image] = []
    for top, bottom in ys:
        for left, right in xs:
            cells.append(image.crop((left, top, right, bottom)))
    return cells


def _split_spans(total: int, count: int) -> list[tuple[int, int]]:
    """把 [0,total) 均分为 count 段，尽量均匀且不重叠。"""
    spans: list[tuple[int, int]] = []
    for i in range(count):
        start = round(i * total / count)
        end = round((i + 1) * total / count)
        spans.append((start, end))
    return spans


def compose_grid(
    images: Sequence[Image.Image],
    cols: int,
    rows: int,
    cell_size: int | tuple[int, int] | None = None,
) -> Image.Image:
    """把 images（按行优先）合成为 cols x rows 的大图。

    cell_size 为 None 时按各图原始尺寸（要求全部相同）；
    否则先把每张图缩放到该尺寸（整数表示正方形）。
    """
    if len(images) != cols * rows:
        raise ImageError(f"需要 {cols * rows} 张图片，实际传入 {len(images)} 张")
    prepared: list[Image.Image] = []
    for image in images:
        rgb = ensure_rgb(image)
        if cell_size is not None:
            if isinstance(cell_size, int):
                target = (cell_size, cell_size)
            else:
                target = (int(cell_size[0]), int(cell_size[1]))
            rgb = resize_lanczos(rgb, target)
        prepared.append(rgb)
    sizes = {img.size for img in prepared}
    if len(sizes) != 1:
        raise ImageError(f"待合成的图片尺寸不一致：{sorted(sizes)}")
    cell_w, cell_h = prepared[0].size
    canvas = Image.new("RGB", (cell_w * cols, cell_h * rows), (0, 0, 0))
    for index, img in enumerate(prepared):
        row, col = divmod(index, cols)
        canvas.paste(img, (col * cell_w, row * cell_h))
    return canvas


def save_png(image: Image.Image, path: str | Path) -> Path:
    """保存为 PNG（自动创建父目录）。"""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    ensure_rgb(image).save(target, format="PNG", optimize=True)
    return target


def to_numpy_rgb(image: Image.Image) -> np.ndarray:
    """PIL -> (H, W, 3) float32，范围 0-255。"""
    return np.asarray(ensure_rgb(image), dtype=np.float32)


def from_numpy_rgb(array: np.ndarray) -> Image.Image:
    """(H, W, 3) 浮点数组 -> PIL RGB（自动截断到 0-255）。"""
    if array.ndim != 3 or array.shape[2] != 3:
        raise ImageError(f"期望 (H, W, 3) 数组，实际 {array.shape}")
    clipped = np.clip(array, 0.0, 255.0)
    return Image.fromarray(np.round(clipped).astype(np.uint8), mode="RGB")


def sample_bilinear(
    source: np.ndarray,
    u: np.ndarray,
    v: np.ndarray,
    wrap_u: bool = False,
) -> np.ndarray:
    """在 source（(H,W,3) 浮点数组）上按归一化坐标 (u,v) 做双线性采样。

    - u/v 可以任意形状，返回同形状 + (3)。
    - v=0 对应图片最上一行；u=0 对应最左一列。
    - wrap_u=True 时 u 按 0..1 环绕（等距柱状图的经度方向），否则夹紧。
    - 采用"像素中心"约定：u 对应坐标 u*W-0.5。
    """
    h, w = source.shape[:2]
    px = np.asarray(u, dtype=np.float64) * w - 0.5
    py = np.asarray(v, dtype=np.float64) * h - 0.5

    x0 = np.floor(px).astype(np.int64)
    y0 = np.floor(py).astype(np.int64)
    fx = (px - x0).astype(np.float32)
    fy = (py - y0).astype(np.float32)

    if wrap_u:
        x0m = np.mod(x0, w)
        x1m = np.mod(x0 + 1, w)
    else:
        x0m = np.clip(x0, 0, w - 1)
        x1m = np.clip(x0 + 1, 0, w - 1)
    y0m = np.clip(y0, 0, h - 1)
    y1m = np.clip(y0 + 1, 0, h - 1)

    fx3 = fx[..., None]
    fy3 = fy[..., None]

    c00 = source[y0m, x0m]
    c10 = source[y0m, x1m]
    c01 = source[y1m, x0m]
    c11 = source[y1m, x1m]

    top = c00 * (1.0 - fx3) + c10 * fx3
    bottom = c01 * (1.0 - fx3) + c11 * fx3
    return top * (1.0 - fy3) + bottom * fy3


def image_size_text(image: Image.Image) -> str:
    """'宽x高 (宽:高 比例)' 的可读文本。"""
    w, h = image.size
    ratio = aspect_ratio_text(w, h)
    return f"{w}×{h} 像素（{ratio}）"


def aspect_ratio_text(width: int, height: int) -> str:
    """把宽高比格式化为 "2:1" 这类文本（近似到两位小数）。"""
    if height <= 0:
        return "?"
    value = width / height
    return f"{value:.2f}:1"


def human_size(num_bytes: int | float) -> str:
    """字节数 -> 人类可读，如 '1.2 MB'。"""
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024.0 or unit == "GB":
            if unit == "B":
                return f"{int(size)} {unit}"
            return f"{size:.2f} {unit}"
        size /= 1024.0
    return f"{size:.2f} GB"
