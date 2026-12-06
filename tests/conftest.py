"""pytest 公共配置：把 src 加入模块搜索路径，并提供常用 fixture。"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
# Python Core 已迁至 python-backend/src/sky_backend；src/core 等目录是兼容层，
# 内部会转发到 sky_backend，所以两个源码根都要在 sys.path 中。
BACKEND_SRC = ROOT / "python-backend" / "src"
for _path in (str(BACKEND_SRC), str(SRC)):
    if _path not in sys.path:
        sys.path.insert(0, _path)


from PIL import Image  # noqa: E402  (必须在 sys.path 调整之后)

import helpers  # noqa: E402


@pytest.fixture()
def smooth_equirect() -> Image.Image:
    """平滑无缝的 2:1 全景图。"""
    return helpers.make_smooth_equirect()


@pytest.fixture()
def coded_equirect() -> Image.Image:
    """颜色随 (u, v) 线性变化的 2:1 全景图，用于校验朝向。"""
    return helpers.make_coded_equirect()


@pytest.fixture()
def tmp_output(tmp_path: Path) -> Path:
    """临时输出目录。"""
    target = tmp_path / "output"
    target.mkdir()
    return target


@pytest.fixture()
def temp_workspace() -> Path:
    with tempfile.TemporaryDirectory() as directory:
        yield Path(directory)
