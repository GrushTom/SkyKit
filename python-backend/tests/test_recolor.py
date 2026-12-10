"""换色引擎与协议方法测试（对齐 Recolour 引擎的亮度守恒语义）。"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from sky_backend.services import recolor as engine


def _sky_image(path: Path, size: tuple[int, int] = (256, 128)) -> Path:
    """造一张「上蓝下白」的天空图。"""
    width, height = size
    top = np.array([32, 96, 200], dtype=np.uint8)
    bottom = np.array([236, 242, 250], dtype=np.uint8)
    rows = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    pixels = top * (1.0 - rows) + bottom * rows
    array = np.repeat(pixels[:, None, :], width, axis=1).astype(np.uint8)
    Image.fromarray(array, "RGB").save(path)
    return path


def _luma(rgb: np.ndarray) -> float:
    lin = engine._srgb_to_linear(np.asarray(rgb, dtype=np.float32) / 255.0)
    return float(lin @ engine._LUMA)


def test_parse_color_accepts_short_and_long_hex() -> None:
    assert engine.parse_color("#FF8800") == (255, 136, 0)
    assert engine.parse_color("f80") == (255, 136, 0)
    assert engine.parse_color("  #000000 ") == (0, 0, 0)
    with pytest.raises(ValueError):
        engine.parse_color("#12345")
    with pytest.raises(ValueError):
        engine.parse_color("rgb(1,2,3)")


def test_colorize_keeps_linear_luminance() -> None:
    rgba = np.array([[[32, 96, 200, 255], [128, 128, 128, 255], [250, 250, 250, 255]]], dtype=np.uint8)
    out = engine.colorize(rgba, (255, 138, 60))
    for index in range(rgba.shape[1]):
        before = _luma(rgba[0, index, :3])
        after = _luma(out[0, index, :3])
        assert abs(before - after) <= 0.02, (index, before, after)
    assert np.array_equal(rgba[..., 3], out[..., 3])


def test_hue_mode_rotates_hue_towards_target(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    result = engine.recolor_image(str(source), str(tmp_path), "#FF8A3C", mode="hue")
    out = np.array(Image.open(result.path).convert("RGB"), dtype=np.float32) / 255.0
    hue, _sat, _light = engine._rgb_to_hsl(out)
    # 目标色相 ≈ 20°，允许量化误差
    assert 0.0 <= float(np.median(hue)) <= 0.12
    assert result.changed is True
    assert result.path.endswith(".png")


def test_auto_mode_picks_hue_for_single_hue_sky(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    array = np.array(Image.open(source).convert("RGBA"), dtype=np.uint8)
    assert engine.detect_mode(array) == "hue"


def test_duo_mode_builds_two_stops(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    result = engine.recolor_image(str(source), str(tmp_path), "#F2B33D", mode="duo")
    out = np.array(Image.open(result.path).convert("RGB"), dtype=np.float32) / 255.0
    lum = 0.2126 * out[..., 0] + 0.7152 * out[..., 1] + 0.0722 * out[..., 2]
    # 渐变映射后仍然保留「上暗下亮」的层次
    assert lum[:8].mean() < lum[-8:].mean()
    assert result.mode == "duo"


def test_strength_zero_keeps_pixels(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    before = np.array(Image.open(source).convert("RGB"), dtype=np.uint8)
    result = engine.recolor_image(str(source), str(tmp_path), "#FF8A3C", mode="hue", strength=0.0)
    after = np.array(Image.open(result.path).convert("RGB"), dtype=np.uint8)
    assert result.changed is False
    assert np.array_equal(before, after)


def test_recolor_image_rejects_unknown_mode(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    with pytest.raises(ValueError):
        engine.recolor_image(str(source), str(tmp_path), "#FF8A3C", mode="rainbow")


def test_recolor_image_rejects_missing_source(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        engine.recolor_image(str(tmp_path / "nope.png"), str(tmp_path), "#FF8A3C")


def test_recolor_image_prunes_old_results(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    out_dir = tmp_path / "recolor"
    out_dir.mkdir()
    for index in range(engine.KEEP_FILES + 4):
        (out_dir / f"recolor-old-{index}.png").write_bytes(b"x")
    engine.recolor_image(str(source), str(tmp_path), "#FF8A3C", mode="hue")
    assert len(list(out_dir.glob("recolor-*.png"))) <= engine.KEEP_FILES


def test_recolor_image_is_deterministic(tmp_path: Path) -> None:
    source = _sky_image(tmp_path / "sky.png")
    first = engine.recolor_image(str(source), str(tmp_path), "#7FD4FF", mode="hue")
    second = engine.recolor_image(str(source), str(tmp_path), "#7FD4FF", mode="hue")
    assert first.path == second.path
    assert first.bytes == second.bytes
