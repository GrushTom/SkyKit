"""CubeTheSphere（CTS）方位命名与六面图导出测试。

CTS 的六面命名顺序为 bottom / top / back / left / front / right，
其与 OptiFine 内部世界面的对应关系由用户提供的实机验证图反推：
back=东面(+X)、left=南面(+Z)、front=西面(-X)、right=北面(-Z)。
"""

from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

import helpers
from core.pack_builder import cts_face_filenames, cts_face_preview_text, export_cts_faces
from models.settings import (
    CTS_FACE_FOR_NAME,
    CTS_FACE_ORDER,
    CTS_NAME_FOR_FACE,
    FACE_ORDER,
)
from utils.image_utils import ImageError
from utils.validation import sanitize_file_stem


def test_cts_face_order_and_names() -> None:
    assert CTS_FACE_ORDER == ("bottom", "top", "back", "left", "front", "right")
    # 同名面不旋转：外部 CTS 命名 -> 内部世界面命名
    assert CTS_NAME_FOR_FACE == {
        "bottom": "bottom",
        "top": "top",
        "east": "back",
        "south": "left",
        "west": "front",
        "north": "right",
    }
    assert set(CTS_FACE_FOR_NAME) == set(CTS_FACE_ORDER)
    for cts_name in CTS_FACE_ORDER:
        face = CTS_FACE_FOR_NAME[cts_name]
        assert face in FACE_ORDER
        assert CTS_NAME_FOR_FACE[face] == cts_name


def test_cts_filenames_use_source_stem() -> None:
    assert cts_face_filenames("cloud1") == [
        ("bottom", "cloud1_bottom.png"),
        ("top", "cloud1_top.png"),
        ("back", "cloud1_back.png"),
        ("left", "cloud1_left.png"),
        ("front", "cloud1_front.png"),
        ("right", "cloud1_right.png"),
    ]
    # 空文件名回退到 sky
    assert cts_face_filenames("")[0][1] == "sky_bottom.png"
    # 非法字符被清理
    assert cts_face_filenames("a/b:c")[0][1] == "abc_bottom.png"


def test_cts_face_preview_text_lists_all() -> None:
    text = cts_face_preview_text("cloud1")
    for cts_name in CTS_FACE_ORDER:
        assert f"cloud1_{cts_name}.png" in text


def test_sanitize_file_stem() -> None:
    assert sanitize_file_stem("cloud1") == "cloud1"
    assert sanitize_file_stem("云 1") == "云 1"
    assert sanitize_file_stem('bad:name*?') == "badname"
    assert sanitize_file_stem("") == "sky"
    assert sanitize_file_stem("   ") == "sky"


def test_export_cts_faces_maps_pixels_to_cts_names(tmp_path: Path) -> None:
    colors = {face: (index * 35, 255 - index * 35, 120) for index, face in enumerate(FACE_ORDER)}
    faces = helpers.make_solid_faces(colors, size=16)

    written = export_cts_faces(faces, tmp_path, "cloud1")

    assert [path.name for path in written] == [
        f"cloud1_{name}.png" for name in CTS_FACE_ORDER
    ]
    for cts_name, path in zip(CTS_FACE_ORDER, written):
        assert path.is_file()
        with Image.open(path) as saved:
            assert saved.size == (16, 16)
            assert saved.convert("RGB").getpixel((8, 8)) == colors[
                CTS_FACE_FOR_NAME[cts_name]
            ]


def test_export_cts_faces_rejects_missing_dir(tmp_path: Path) -> None:
    faces = helpers.make_solid_faces(
        {face: (30, 60, 90) for face in FACE_ORDER}, size=8
    )
    with pytest.raises(ImageError):
        export_cts_faces(faces, "", "cloud1")


def test_export_cts_faces_rejects_incomplete_faces(tmp_path: Path) -> None:
    faces = helpers.make_solid_faces(
        {face: (30, 60, 90) for face in FACE_ORDER}, size=8
    )
    del faces["north"]
    with pytest.raises(ImageError):
        export_cts_faces(faces, tmp_path, "cloud1")
