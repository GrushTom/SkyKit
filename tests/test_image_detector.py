"""图片类型自动检测测试。"""

from __future__ import annotations

from PIL import Image
import numpy as np

import helpers
from core.cubemap import compose_sky_texture
from core.equirectangular import equirect_to_faces
from core.image_detector import DetectionResult, detect_image
from models.settings import ImageKind


def test_two_to_one_is_equirectangular() -> None:
    result = detect_image(helpers.make_coded_equirect(1024, 512))
    assert isinstance(result, DetectionResult)
    assert result.kind is ImageKind.EQUIRECTANGULAR
    assert result.ratio == 2.0
    assert result.confidence > 0.5
    assert result.needs_user_choice is False
    assert result.is_custom_sky is False
    assert "全景" in result.kind_label or "360" in result.kind_label


def test_3x2_with_distinct_cells_is_cubemap_not_custom_sky() -> None:
    result = detect_image(helpers.make_plain_3x2(cell_size=64))
    assert result.kind is ImageKind.CUBEMAP
    assert result.is_custom_sky is False
    assert result.needs_user_choice is False


def test_3x2_template_net_converts_to_optifine_faces() -> None:
    """3:2 官方立方体贴图模板：AUTO 识别为立方体贴图并按模板朝向还原六面。"""
    from core.optifine_converter import convert_image

    faces = helpers.make_gradient_faces(size=64)
    net = helpers.make_template_net(faces, cell_size=64)
    result = detect_image(net)
    assert result.kind is ImageKind.CUBEMAP

    converted = convert_image(net, kind=ImageKind.AUTO, face_size=64)
    assert converted.kind is ImageKind.CUBEMAP
    for face in ("bottom", "top", "east", "south", "west", "north"):
        original = np.asarray(faces[face], dtype=np.int16)
        restored = np.asarray(converted.faces[face], dtype=np.int16)
        assert helpers.mean_abs_diff(original, restored) < 3.0
    assert any("模板" in note for note in converted.notes)


def test_square_image_needs_user_choice() -> None:
    result = detect_image(Image.new("RGB", (256, 256), (30, 60, 90)))
    assert result.kind is ImageKind.PLAIN
    assert result.needs_user_choice is True
    assert result.suggested_face_size in (256, 512, 1024, 2048)


def test_four_to_three_needs_user_choice() -> None:
    result = detect_image(Image.new("RGB", (400, 300), (10, 20, 30)))
    assert result.kind is ImageKind.PLAIN
    assert result.needs_user_choice is True


def test_detection_reports_chinese_summary() -> None:
    result = detect_image(helpers.make_coded_equirect(256, 128))
    summary = result.summary_zh()
    assert summary
    assert any("\u4e00" <= char <= "\u9fff" for char in summary)


def test_unsupported_image_raises_image_error() -> None:
    from utils.image_utils import ImageError

    try:
        detect_image(Image.new("I;16", (256, 128)))  # type: ignore[arg-type]
    except ImageError:
        pass
    except Exception as exc:  # pragma: no cover - 兜底，保证不会静默
        raise AssertionError(f"意外的异常类型：{exc!r}") from exc
