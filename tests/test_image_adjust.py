"""图片比例调整（比例、居中裁剪框、裁剪/缩放）单元测试。"""

from __future__ import annotations

import pytest
from PIL import Image

from core.image_adjust import (
    ASPECT_CUBEMAP,
    ASPECT_EQUIRECTANGULAR,
    apply_crop,
    apply_stretch,
    aspect_for_kind,
    box_size,
    describe_box,
    largest_centered_crop,
    normalize_crop,
    ratio_matches,
    selection_too_small,
    target_size_for,
)
from models.settings import ImageKind
from utils.image_utils import ImageError


def test_aspect_for_kind() -> None:
    assert aspect_for_kind(ImageKind.EQUIRECTANGULAR) == ASPECT_EQUIRECTANGULAR == 2.0
    assert aspect_for_kind(ImageKind.CUBEMAP) == ASPECT_CUBEMAP == 1.5
    assert aspect_for_kind(ImageKind.PLAIN) == ASPECT_CUBEMAP
    # 自动检测时优先采用检测结果
    assert aspect_for_kind(ImageKind.AUTO, ImageKind.EQUIRECTANGULAR) == 2.0
    assert aspect_for_kind(ImageKind.AUTO, ImageKind.CUBEMAP) == 1.5
    assert aspect_for_kind(ImageKind.AUTO, ImageKind.PLAIN) == 1.5
    assert aspect_for_kind(ImageKind.AUTO, None) == 1.5


def test_target_size_for() -> None:
    assert target_size_for(ASPECT_EQUIRECTANGULAR, 256) == (1024, 512)
    assert target_size_for(ASPECT_EQUIRECTANGULAR, 1024) == (4096, 2048)
    assert target_size_for(ASPECT_CUBEMAP, 256) == (768, 512)
    assert target_size_for(ASPECT_CUBEMAP, 2048) == (6144, 4096)
    with pytest.raises(ImageError):
        target_size_for(2.35, 1024)
    with pytest.raises(ImageError):
        target_size_for(ASPECT_CUBEMAP, 0)


@pytest.mark.parametrize(
    "size, aspect",
    [
        ((4096, 1024), 2.0),
        ((1024, 1024), 1.5),
        ((100, 300), 2.0),
        ((300, 100), 1.5),
        ((1920, 1080), 1.5),
        ((2048, 1024), 2.0),
        ((1000, 1000), 2.0),
    ],
)
def test_largest_centered_crop(size, aspect) -> None:
    width, height = size
    box = largest_centered_crop(width, height, aspect)
    left, top, right, bottom = box
    assert 0 <= left < right <= width
    assert 0 <= top < bottom <= height
    crop_w, crop_h = box_size(box)
    assert crop_w / crop_h == pytest.approx(aspect, rel=0.01)
    # 尽可能大：至少占满一个方向
    assert crop_w == width or crop_h == height
    # 居中
    assert abs((left + right) / 2 - width / 2) <= 1
    assert abs((top + bottom) / 2 - height / 2) <= 1


def test_largest_centered_crop_invalid() -> None:
    with pytest.raises(ImageError):
        largest_centered_crop(0, 100, 2.0)
    with pytest.raises(ImageError):
        largest_centered_crop(100, 100, 0)


def test_normalize_crop_clamps_and_keeps_ratio() -> None:
    box = normalize_crop((-50, -20, 400, 500), (300, 300), 1.5)
    left, top, right, bottom = box
    assert 0 <= left < right <= 300
    assert 0 <= top < bottom <= 300
    assert box_size(box)[0] / box_size(box)[1] == pytest.approx(1.5, rel=0.02)


def test_normalize_crop_snaps_wrong_ratio() -> None:
    box = normalize_crop((10, 10, 210, 210), (400, 400), 2.0)
    width, height = box_size(box)
    assert width / height == pytest.approx(2.0, rel=0.02)
    left, top, right, bottom = box
    assert right <= 400 and bottom <= 400


def test_normalize_crop_invalid_image_size() -> None:
    with pytest.raises(ImageError):
        normalize_crop((0, 0, 10, 10), (0, 100), 1.5)


def test_selection_too_small() -> None:
    assert selection_too_small((0, 0, 4, 4)) is not None
    assert selection_too_small((0, 0, 64, 32)) is None
    message = selection_too_small((0, 0, 2, 2))
    assert message and "太小" in message


def test_apply_crop_keeps_selected_region() -> None:
    image = Image.new("RGB", (64, 32), (0, 0, 0))
    image.paste((255, 0, 0), (0, 0, 32, 32))
    cropped = apply_crop(image, (0, 0, 32, 32))
    assert cropped.size == (32, 32)
    assert cropped.getpixel((16, 16)) == (255, 0, 0)
    assert cropped.getpixel((1, 1)) == (255, 0, 0)


def test_apply_crop_downscales_to_target() -> None:
    image = Image.new("RGB", (512, 256), (10, 20, 30))
    out = apply_crop(image, (0, 0, 512, 256), target_size=(128, 64))
    assert out.size == (128, 64)


def test_apply_crop_no_upscale_by_default() -> None:
    image = Image.new("RGB", (200, 100), (10, 20, 30))
    out = apply_crop(image, (0, 0, 200, 100), target_size=(800, 400))
    assert out.size == (200, 100)


def test_apply_crop_upscale_when_allowed() -> None:
    image = Image.new("RGB", (200, 100), (10, 20, 30))
    out = apply_crop(image, (0, 0, 200, 100), target_size=(800, 400), allow_upscale=True)
    assert out.size == (800, 400)


def test_apply_crop_rejects_bad_box() -> None:
    image = Image.new("RGB", (100, 100), (0, 0, 0))
    with pytest.raises(ImageError):
        apply_crop(image, (0, 0, 200, 200))
    with pytest.raises(ImageError):
        apply_crop(image, (0, 0, 3, 3))
    with pytest.raises(ImageError):
        apply_crop(None, (0, 0, 10, 10))  # type: ignore[arg-type]


def test_apply_stretch_outputs_target_size() -> None:
    image = Image.new("RGB", (400, 300), (50, 60, 70))
    out = apply_stretch(image, (768, 512))
    assert out.size == (768, 512)
    assert out.getpixel((10, 10)) == (50, 60, 70)


def test_apply_stretch_same_size_and_errors() -> None:
    image = Image.new("RGB", (768, 512), (1, 2, 3))
    assert apply_stretch(image, (768, 512)).size == (768, 512)
    with pytest.raises(ImageError):
        apply_stretch(image, (0, 512))
    with pytest.raises(ImageError):
        apply_stretch(None, (10, 10))  # type: ignore[arg-type]


def test_ratio_matches() -> None:
    assert ratio_matches(2048, 1024, 2.0)
    assert ratio_matches(1600, 1200, 1.5, tolerance=0.05) is False
    assert ratio_matches(768, 512, 1.5)
    assert ratio_matches(769, 512, 1.5)
    assert not ratio_matches(1024, 1024, 2.0)
    assert not ratio_matches(0, 100, 1.5)


def test_describe_box() -> None:
    text = describe_box((0, 0, 768, 512), 1.5)
    assert "768×512" in text
    assert "1.50:1" in text
    assert describe_box((0, 0, 10, 20)) == "10×20"
