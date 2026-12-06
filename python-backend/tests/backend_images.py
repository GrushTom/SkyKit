"""后端测试用图片生成器（不依赖 Qt，也不依赖旧 tests/ 目录）。"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image


def make_equirect(width: int = 512, height: int = 256) -> Image.Image:
    """生成确定性的 2:1 渐变全景图（横向色相、纵向亮度）。"""
    x = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
    y = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    array = np.empty((height, width, 3), dtype=np.uint8)
    array[..., 0] = (x * 255.0).astype(np.uint8)
    array[..., 1] = ((1.0 - y) * 200.0 + 30.0).astype(np.uint8)
    array[..., 2] = (
        120.0 + 80.0 * np.sin(x[0] * 6.283 * 2)[None, :] * (1.0 - y)
    ).clip(0, 255).astype(np.uint8)
    return Image.fromarray(array, mode="RGB")


def write_equirect(path: Path, width: int = 512, height: int = 256) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    make_equirect(width, height).save(path)
    return path
