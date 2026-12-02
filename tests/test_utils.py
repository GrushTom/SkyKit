"""工具函数与图片加载测试。"""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

from core.image_loader import load_image, load_pil
from models.settings import FACE_ORDER, FACE_SIZES, PackSettings, SkyProperties
from utils.image_utils import (
    ImageError,
    compose_grid,
    fit_square,
    from_numpy_rgb,
    human_size,
    sample_bilinear,
    split_grid,
    to_numpy_rgb,
)
from utils.validation import (
    sanitize_pack_name,
    validate_face_size,
    validate_faces_dict,
    validate_pack_name,
    zip_entry_name,
)


def test_split_grid_is_lossless_for_divisible_size() -> None:
    gradient = np.zeros((60, 90, 3), dtype=np.uint8)
    gradient[:, :, 0] = np.arange(90)[None, :]
    gradient[:, :, 1] = np.arange(60)[:, None]
    image = Image.fromarray(gradient, "RGB")

    cells = split_grid(image, 3, 2)
    assert len(cells) == 6
    assert cells[0].size == (30, 30)
    restored = compose_grid(cells, 3, 2)
    assert np.array_equal(np.asarray(restored), gradient)


def test_split_grid_handles_non_divisible_size() -> None:
    image = Image.new("RGB", (101, 61), (7, 8, 9))
    cells = split_grid(image, 3, 2)
    assert len(cells) == 6
    # 分块不丢像素：每行三块宽度之和 == 原宽，每列两块高度之和 == 原高
    assert sum(cell.width for cell in cells[:3]) == 101
    assert cells[0].height + cells[3].height == 61
    assert all(cell.width > 0 and cell.height > 0 for cell in cells)


def test_fit_square_produces_square() -> None:
    image = Image.new("RGB", (400, 200), (10, 20, 30))
    fitted = fit_square(image, 64)
    assert fitted.size == (64, 64)


def test_numpy_roundtrip() -> None:
    image = Image.new("RGB", (8, 8), (1, 2, 3))
    array = to_numpy_rgb(image)
    assert array.shape == (8, 8, 3)
    assert np.array_equal(np.asarray(from_numpy_rgb(array)), np.asarray(image))


def test_sample_bilinear_constant_image() -> None:
    image = np.full((16, 16, 3), 42.0, dtype=np.float32)
    samples = sample_bilinear(image, np.linspace(0, 1, 5), np.linspace(0, 1, 5))
    assert np.allclose(samples, 42.0)


def test_sample_bilinear_wraps_horizontally() -> None:
    image = np.zeros((8, 8, 3), dtype=np.float32)
    image[:, 0] = 255.0
    image[:, -1] = 255.0
    left = sample_bilinear(image, np.array([0.0]), np.array([0.5]), wrap_u=True)
    right = sample_bilinear(image, np.array([1.0]), np.array([0.5]), wrap_u=True)
    assert np.allclose(left, right)


def test_human_size() -> None:
    assert human_size(0) != ""
    assert "KB" in human_size(2048) or "kB" in human_size(2048)
    assert "MB" in human_size(5 * 1024 * 1024)


def test_validate_face_size() -> None:
    for size in FACE_SIZES:
        assert validate_face_size(size) == []
    assert validate_face_size(300)


def test_validate_faces_dict() -> None:
    faces = {face: Image.new("RGB", (32, 32)) for face in FACE_ORDER}
    assert validate_faces_dict(faces, 32) == []
    assert validate_faces_dict({"bottom": faces["bottom"]})
    bad = dict(faces)
    bad["north"] = Image.new("RGB", (32, 16))
    assert validate_faces_dict(bad)


def test_pack_name_validation_and_sanitize() -> None:
    assert validate_pack_name("") != []
    assert validate_pack_name("a/b") != []
    assert validate_pack_name("MySky") == []
    assert sanitize_pack_name("a/b:c") == "abc"
    assert sanitize_pack_name("   ") == "MySkyPack"
    assert sanitize_pack_name("我的天空") == "我的天空"
    assert len(sanitize_pack_name("x" * 100)) == 64


def test_zip_entry_name() -> None:
    assert zip_entry_name("assets", "a\\b.png") == "assets/a/b.png"
    assert zip_entry_name("", "a") == "/a"


def test_pack_settings_sync_and_validate(tmp_path) -> None:
    settings = PackSettings(output_dir=str(tmp_path), mc_version="1.21.4")
    settings.sync_pack_format()
    assert settings.pack_format == 46
    assert settings.validate() == []

    bad = PackSettings(face_size=300, output_dir=str(tmp_path))
    assert bad.validate()


def test_sky_properties_validate() -> None:
    assert SkyProperties().validate() == []
    assert SkyProperties(speed=-1).validate()
    assert SkyProperties(start_fade_in="24:00").validate()
    assert SkyProperties(blend="unknown").validate()


def test_load_image_from_file(tmp_path) -> None:
    path = tmp_path / "sky.png"
    Image.new("RGB", (64, 32), (5, 6, 7)).save(path)
    loaded = load_image(path)
    assert loaded.width == 64 and loaded.height == 32
    assert loaded.format == "PNG"
    assert loaded.aspect_text == "2.00:1"
    assert "64×32" in loaded.summary_zh()


def test_load_image_errors(tmp_path) -> None:
    with pytest.raises(ImageError):
        load_image(tmp_path / "missing.png")

    text = tmp_path / "note.txt"
    text.write_text("hello", encoding="utf-8")
    with pytest.raises(ImageError):
        load_image(text)

    fake = tmp_path / "fake.png"
    fake.write_text("not an image", encoding="utf-8")
    with pytest.raises(ImageError):
        load_image(fake)

    tiny = tmp_path / "tiny.png"
    Image.new("RGB", (4, 4), (0, 0, 0)).save(tiny)
    with pytest.raises(ImageError):
        load_image(tiny)


def test_load_pil_wrapper() -> None:
    loaded = load_pil(Image.new("RGB", (32, 16)))
    assert loaded.path is None
    assert loaded.display_name == "未命名图片"


def test_load_image_applies_exif_orientation(tmp_path) -> None:
    """带 EXIF 方向标记的图片应先转正再统计尺寸（手机全景图常见）。"""
    path = tmp_path / "oriented.jpg"
    image = Image.new("RGB", (120, 60), (30, 60, 90))
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation=6：需要顺时针旋转 90°
    image.save(path, format="JPEG", exif=exif)
    loaded = load_image(path)
    assert (loaded.width, loaded.height) == (60, 120)
