"""六面立方体贴图核心算法测试（布局、朝向、合成/拆分、接缝检查）。"""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

import helpers
from core.cubemap import (
    CUBE_BASIS,
    FACE_CELL_INDEX,
    OUTWARD,
    RIGHT,
    DOWN,
    check_seams,
    compose_sky_texture,
    directions_to_face_uv,
    face_directions,
    face_uv_to_direction,
    face_thumbnail,
    split_sky_texture,
)
from core.equirectangular import equirect_to_faces
from models.settings import FACE_ORDER


def test_face_order_is_optifine_layout() -> None:
    # OptiFine sky0.png：3 列 × 2 行，行0=[底面,顶面,东面]，行1=[南面,西面,北面]
    assert FACE_ORDER == ("bottom", "top", "east", "south", "west", "north")
    assert FACE_CELL_INDEX == {face: index for index, face in enumerate(FACE_ORDER)}


def test_basis_is_orthonormal_and_right_handed() -> None:
    for face in FACE_ORDER:
        out = np.asarray(OUTWARD[face], dtype=float)
        right = np.asarray(RIGHT[face], dtype=float)
        down = np.asarray(DOWN[face], dtype=float)
        for vector in (out, right, down):
            assert np.isclose(np.linalg.norm(vector), 1.0)
        assert np.isclose(out @ right, 0.0)
        assert np.isclose(out @ down, 0.0)
        assert np.isclose(right @ down, 0.0)
        # 与 OptiFine 渲染一致的右手系：out = right × down
        assert np.allclose(np.cross(right, down), out)


def test_cube_basis_matches_direction_helpers() -> None:
    for face in FACE_ORDER:
        out, right, down = CUBE_BASIS[face]
        assert np.allclose(np.asarray(OUTWARD[face]), out)
        assert np.allclose(np.asarray(RIGHT[face]), right)
        assert np.allclose(np.asarray(DOWN[face]), down)


def test_face_uv_roundtrip() -> None:
    for face in FACE_ORDER:
        for u in (0.02, 0.25, 0.5, 0.75, 0.98):
            for v in (0.02, 0.25, 0.5, 0.75, 0.98):
                direction = face_uv_to_direction(face, u, v)
                index, u2, v2 = directions_to_face_uv(direction)
                assert index == FACE_CELL_INDEX[face]
                assert np.isclose(u2, u, atol=1e-6)
                assert np.isclose(v2, v, atol=1e-6)


def test_face_directions_center_points_outward() -> None:
    size = 17
    for face in FACE_ORDER:
        directions = face_directions(face, size)
        assert directions.shape == (size, size, 3)
        norms = np.linalg.norm(directions, axis=-1)
        assert np.allclose(norms, 1.0, atol=1e-6)
        center = directions[size // 2, size // 2]
        assert np.allclose(center, OUTWARD[face], atol=1e-6)


def test_face_directions_chunked_rows_match_full() -> None:
    face = "north"
    full = face_directions(face, 8)
    part1 = face_directions(face, 8, row_start=0, row_end=3)
    part2 = face_directions(face, 8, row_start=3, row_end=8)
    assert part1.shape == (3, 8, 3)
    assert np.allclose(np.concatenate([part1, part2], axis=0), full)


def test_compose_and_split_roundtrip() -> None:
    faces = helpers.make_gradient_faces(size=32)
    sky = compose_sky_texture(faces, cell_size=32)
    assert sky.size == (96, 64)

    split = split_sky_texture(sky, face_size=32)
    assert set(split) == set(FACE_ORDER)
    for face in FACE_ORDER:
        original = np.asarray(faces[face], dtype=np.int16)
        restored = np.asarray(split[face], dtype=np.int16)
        assert restored.shape == original.shape
        assert helpers.mean_abs_diff(original, restored) == 0.0


def test_compose_places_faces_at_expected_cells() -> None:
    colors = {face: (index * 40, 255 - index * 40, 128) for index, face in enumerate(FACE_ORDER)}
    faces = helpers.make_solid_faces(colors, size=16)
    sky = np.asarray(compose_sky_texture(faces, cell_size=16))
    for index, face in enumerate(FACE_ORDER):
        col, row = index % 3, index // 3
        sample = sky[row * 16 + 8, col * 16 + 8]
        assert tuple(int(channel) for channel in sample) == colors[face]


def test_split_rejects_wrong_ratio() -> None:
    with pytest.raises(Exception):
        split_sky_texture(Image.new("RGB", (64, 32)))


def test_seam_check_is_high_for_smooth_equirect() -> None:
    source = helpers.make_smooth_equirect(width=512, height=256)
    faces = equirect_to_faces(source, face_size=64, supersample=1)
    report = check_seams(faces)
    assert report.score > 85.0
    assert len(report.edges) == 12
    assert "接缝" in report.summary_zh()


def test_seam_check_flags_hard_edges() -> None:
    colors = dict(
        zip(
            FACE_ORDER,
            [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (255, 0, 255), (0, 255, 255)],
        )
    )
    report = check_seams(helpers.make_solid_faces(colors, size=16))
    assert report.score < 40.0
    assert report.worst is not None
    assert report.worst.mean_diff > 50.0


def test_seam_check_requires_matching_sizes() -> None:
    faces = helpers.make_gradient_faces(size=16)
    faces["north"] = faces["north"].resize((8, 8))
    with pytest.raises(Exception):
        check_seams(faces)


def test_face_thumbnail_keeps_ratio() -> None:
    thumb = face_thumbnail(Image.new("RGB", (256, 256), (10, 20, 30)), 64)
    assert thumb.size == (64, 64)


def test_seam_check_smooth_fixture(smooth_equirect: Image.Image) -> None:
    faces = equirect_to_faces(smooth_equirect, face_size=32, supersample=1)
    report = check_seams(faces)
    assert 0.0 <= report.score <= 100.0
    for edge in report.edges:
        assert edge.face_a in FACE_ORDER and edge.face_b in FACE_ORDER
