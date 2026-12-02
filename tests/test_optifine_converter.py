"""转换流程测试：全景→六面、模板网→六面、普通 3×2、参数文本。"""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

import helpers
from core.cubemap import CUBE_BASIS, OUTWARD, directions_to_face_uv
from core.equirectangular import directions_to_equirect_uv, equirect_to_faces
from core.optifine_converter import (
    ALWAYS_ON_TIMES,
    TEMPLATE_CELL_FOR_FACE,
    _orientation_candidates,
    convert_image,
    find_orientation,
    plain_3x2_to_faces,
    sky_properties_text,
    template_face_basis,
    template_net_to_faces,
    write_sky_properties,
)
from models.settings import FACE_ORDER, ImageKind, PackSettings, SkyProperties
from utils.image_utils import ImageError, sample_bilinear, to_numpy_rgb


def make_sector_sky(width: int = 512, height: int = 256) -> Image.Image:
    """横向四色扇区 + 纵向上下渐变：u 决定色相、v 决定亮度。"""
    u = (np.arange(width) + 0.5) / width
    v = (np.arange(height) + 0.5) / height
    sectors = np.array(
        [
            [255, 0, 0],
            [0, 255, 0],
            [0, 0, 255],
            [255, 255, 0],
        ],
        dtype=np.float64,
    )
    index = np.clip((u * 4).astype(int), 0, 3)
    base = sectors[index]  # (width, 3)
    brightness = (1.0 - v)[:, None, None]  # (height, 1, 1)
    rgb = brightness * base[None, :, :]
    return Image.fromarray(np.round(rgb).astype(np.uint8), "RGB")


def test_equirect_to_faces_sizes(coded_equirect) -> None:
    result = convert_image(coded_equirect, kind=ImageKind.EQUIRECTANGULAR, face_size=64)
    assert result.kind is ImageKind.EQUIRECTANGULAR
    assert result.face_size == 64
    assert result.sky_texture.size == (192, 128)
    assert set(result.faces) == set(FACE_ORDER)
    for face in FACE_ORDER:
        assert result.faces[face].size == (64, 64)


def test_equirect_face_pixels_follow_optifine_orientation(coded_equirect) -> None:
    """每个面每个采样像素都应等于「该方向在源全景图上的颜色」。"""
    size = 64
    # 关掉超采样，逐像素验证朝向（超采样是抗锯齿，会让单点颜色偏离）
    faces = equirect_to_faces(coded_equirect, size, supersample=1)
    source = np.asarray(coded_equirect, dtype=np.float64)

    for face in FACE_ORDER:
        out = np.asarray(CUBE_BASIS[face][0], dtype=np.float64)
        right = np.asarray(CUBE_BASIS[face][1], dtype=np.float64)
        down = np.asarray(CUBE_BASIS[face][2], dtype=np.float64)
        actual = np.asarray(faces[face], dtype=np.float64)
        for row in (1, size // 2, size - 2):
            for col in (1, size // 2, size - 2):
                s = (col + 0.5) / size * 2.0 - 1.0
                t = (row + 0.5) / size * 2.0 - 1.0
                direction = out + s * right + t * down
                direction = direction / np.linalg.norm(direction)
                u, v = directions_to_equirect_uv(direction[None, :])
                expected = sample_bilinear(source, u, v)[0]
                # R/G 通道是 u/v 的线性函数，双线性插值精确；B 有周期跳变，放宽
                diff = np.abs(actual[row, col, :2] - expected[:2])
                assert float(diff.max()) <= 4.0, f"{face} ({row},{col}) 朝向不符"


def test_equirect_u_v_convention() -> None:
    """u=0.5 对应北、u=0.75 对应东；v=0 对应天顶、v=1 对应天底。"""
    source = make_sector_sky()
    result = convert_image(source, kind=ImageKind.EQUIRECTANGULAR, face_size=64)
    size = 64

    def center(face: str) -> np.ndarray:
        return np.asarray(result.faces[face], dtype=np.float64)[size // 2, size // 2]

    north = center("north")
    # 北面中心：u=0.5 → 蓝色扇区，v=0.5 → 半亮度
    assert north[2] > 80 and north[0] < 40 and north[1] < 40
    east = center("east")
    # 东面中心：u=0.75 → 黄色扇区
    assert east[0] > 80 and east[1] > 80 and east[2] < 40
    top = center("top")
    # 顶面中心：v≈0 → 接近满亮度（极点附近 u 不定，只看亮度）
    assert float(top.max()) > 150.0
    bottom = center("bottom")
    # 底面中心：v≈1 → 接近全黑
    assert float(bottom.max()) < 30


def test_face_uv_roundtrip_for_all_faces() -> None:
    for face in FACE_ORDER:
        for u in (0.1, 0.5, 0.9):
            for v in (0.1, 0.5, 0.9):
                from core.cubemap import face_uv_to_direction

                direction = face_uv_to_direction(face, u, v)
                index, u2, v2 = directions_to_face_uv(direction)
                assert index == FACE_ORDER.index(face)
                assert np.isclose(u2, u, atol=1e-6)
                assert np.isclose(v2, v, atol=1e-6)


def test_template_orientation_is_consistent() -> None:
    """把官方模板朝向按 find_orientation 变换后必须等于 OptiFine 朝向。"""
    for face in FACE_ORDER:
        desired = np.asarray(CUBE_BASIS[face], dtype=np.float64)
        source = template_face_basis(face)
        turns, mirrored = find_orientation(face)
        for (candidate_turns, candidate_mirrored), candidate in _orientation_candidates(source):
            if (candidate_turns, candidate_mirrored) == (turns, mirrored):
                assert np.allclose(candidate, desired, atol=1e-6)
                break
        else:  # pragma: no cover
            raise AssertionError(f"{face} 的朝向候选不存在")


def test_template_net_roundtrip() -> None:
    faces = helpers.make_gradient_faces(size=64)
    net = helpers.make_template_net(faces, cell_size=64)
    restored = template_net_to_faces(net, face_size=64)
    for face in FACE_ORDER:
        assert restored[face].size == (64, 64)
        diff = helpers.mean_abs_diff(
            np.asarray(faces[face], dtype=np.float64),
            np.asarray(restored[face], dtype=np.float64),
        )
        assert diff <= 1.0, f"{face} 往返误差过大：{diff}"


def test_template_cell_mapping_matches_official_labels() -> None:
    assert TEMPLATE_CELL_FOR_FACE == {
        "bottom": 0,
        "top": 1,
        "south": 2,
        "west": 3,
        "north": 4,
        "east": 5,
    }


def test_plain_3x2_keeps_cell_order() -> None:
    image = helpers.make_plain_3x2(cell_size=64)
    palette = [
        (255, 0, 0),
        (0, 255, 0),
        (0, 0, 255),
        (255, 255, 0),
        (255, 0, 255),
        (0, 255, 255),
    ]
    faces = plain_3x2_to_faces(image, face_size=32)
    for index, face in enumerate(FACE_ORDER):
        arr = np.asarray(faces[face], dtype=np.int16)
        center = arr[16, 16]
        assert tuple(int(channel) for channel in center) == palette[index]
        assert faces[face].size == (32, 32)


def test_template_net_rejects_non_square_cells() -> None:
    with pytest.raises(ImageError):
        template_net_to_faces(Image.new("RGB", (300, 220)), face_size=64)


def test_auto_detection_converts_equirect(smooth_equirect) -> None:
    result = convert_image(smooth_equirect, face_size=32)
    assert result.kind is ImageKind.EQUIRECTANGULAR
    assert result.detection is not None
    assert result.detection.kind is ImageKind.EQUIRECTANGULAR
    assert result.seam_report.score > 80.0


def test_auto_detection_requires_user_choice_for_plain() -> None:
    with pytest.raises(ImageError) as info:
        convert_image(Image.new("RGB", (300, 300), (20, 40, 60)), face_size=64)
    assert "手动选择" in str(info.value)


def test_settings_object_is_used() -> None:
    settings = PackSettings(face_size=64, kind=ImageKind.PLAIN)
    result = convert_image(helpers.make_plain_3x2(32), settings=settings)
    assert result.face_size == 64
    assert result.kind is ImageKind.PLAIN
    assert result.sky_texture.size == (192, 128)


def test_progress_callback_reports_completion(smooth_equirect) -> None:
    seen: list[int] = []
    convert_image(
        smooth_equirect,
        kind=ImageKind.EQUIRECTANGULAR,
        face_size=32,
        progress=lambda value, message: seen.append(value),
    )
    assert seen
    assert seen[-1] == 100
    assert seen == sorted(seen)


def test_properties_text_default() -> None:
    text = sky_properties_text(SkyProperties())
    for key in (
        "source=",
        "blend=",
        "rotate=",
        "speed=",
        "startFadeIn=",
        "endFadeIn=",
        "startFadeOut=",
        "endFadeOut=",
    ):
        assert key in text
    assert "startFadeIn=06:00" in text
    assert "endFadeOut=19:00" in text


def test_properties_text_without_fade() -> None:
    text = sky_properties_text(SkyProperties(use_fade=False))
    for value in ALWAYS_ON_TIMES:
        assert value in text
    assert "startFadeIn=06:00" not in text


def test_properties_text_rejects_invalid_times() -> None:
    with pytest.raises(ImageError):
        sky_properties_text(SkyProperties(start_fade_in="25:00"))


def test_write_properties_creates_file(tmp_output) -> None:
    target = write_sky_properties(SkyProperties(), tmp_output / "sky0.properties")
    assert target.is_file()
    content = target.read_text(encoding="utf-8")
    assert "source=./sky0.png" in content


def test_invalid_face_size_rejected(smooth_equirect) -> None:
    with pytest.raises(ImageError):
        convert_image(smooth_equirect, kind=ImageKind.EQUIRECTANGULAR, face_size=0)


def test_template_net_marker_lands_at_expected_pixel() -> None:
    """模板每格左上角（像素 2,2）的红点，转换后应落在对应面内正确的像素上。"""
    size = 64
    net = Image.new("RGB", (size * 3, size * 2), (0, 0, 0))
    for face in FACE_ORDER:
        cell = TEMPLATE_CELL_FOR_FACE[face]
        col, row = cell % 3, cell // 3
        net.putpixel((col * size + 2, row * size + 2), (255, 0, 0))

    restored = template_net_to_faces(net, face_size=size)

    for face in FACE_ORDER:
        basis = template_face_basis(face)
        out, right, down = (np.asarray(vector, dtype=np.float64) for vector in basis)
        # 模板网格内 (2,2) 像素中心的归一化坐标
        s = (2.5 / size) * 2.0 - 1.0
        direction = out + s * right + s * down
        direction = direction / np.linalg.norm(direction)
        index, u, v = directions_to_face_uv(direction)
        assert FACE_ORDER[int(index)] == face
        expected_row = int(float(v) * size)
        expected_col = int(float(u) * size)

        arr = np.asarray(restored[face])
        red_rows, red_cols = np.where(arr[:, :, 0] > 200)
        assert len(red_rows) >= 1, f"{face} 丢失了标记像素"
        assert abs(int(red_rows[0]) - expected_row) <= 2, f"{face} 标记行位置不符"
        assert abs(int(red_cols[0]) - expected_col) <= 2, f"{face} 标记列位置不符"
