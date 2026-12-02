"""资源包生成与 ZIP 导出测试。"""

from __future__ import annotations

import dataclasses
import json
import zipfile

import pytest
from PIL import Image

import helpers
from core.pack_builder import (
    PACK_MCMETA_NAME,
    SKY_DIR,
    SKY_PROPERTIES_NAME,
    SKY_TEXTURE_NAME,
    build_pack,
    build_pack_mcmeta,
    create_zip,
    plan_pack,
    validate_pack_structure,
)
from models.settings import FACE_ORDER, PackSettings, pack_format_for
from utils.image_utils import ImageError


def make_settings(output_dir, **changes) -> PackSettings:
    settings = PackSettings(
        face_size=256,
        output_dir=str(output_dir),
        pack_name="MySkyPack",
        mc_version="1.20.4",
        export_zip=True,
        export_faces=True,
    )
    settings.sync_pack_format()
    return dataclasses.replace(settings, **changes) if changes else settings


def test_plan_pack_does_not_create_files(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=256)
    settings = make_settings(tmp_output)
    plan = plan_pack(faces, settings)
    assert plan.zip_path == (tmp_output / "MySkyPack.zip").resolve()
    assert plan.texture_width == 768
    assert plan.texture_height == 512
    assert plan.estimated_zip_size > 0
    assert any(SKY_TEXTURE_NAME in entry for entry in plan.entries)
    assert not plan.pack_dir.exists()


def test_build_pack_creates_expected_structure(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=256)
    settings = make_settings(tmp_output)
    result = build_pack(faces, settings)

    pack_dir = result.pack_dir
    assert pack_dir.is_dir()
    assert (pack_dir / PACK_MCMETA_NAME).is_file()
    assert (pack_dir / SKY_DIR / SKY_TEXTURE_NAME).is_file()
    assert (pack_dir / SKY_DIR / SKY_PROPERTIES_NAME).is_file()
    for face in FACE_ORDER:
        assert (pack_dir / "cubemap" / f"{face}.png").is_file()

    with Image.open(pack_dir / SKY_DIR / SKY_TEXTURE_NAME) as texture:
        assert texture.size == (768, 512)
    assert result.warnings == ()
    assert result.file_count >= 9


def test_pack_mcmeta_content(tmp_output) -> None:
    settings = make_settings(tmp_output)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    meta = json.loads((result.pack_dir / PACK_MCMETA_NAME).read_text(encoding="utf-8"))
    assert meta["pack"]["pack_format"] == pack_format_for("1.20.4") == 22
    assert meta["pack"]["description"]


def test_sky_properties_content(tmp_output) -> None:
    settings = make_settings(tmp_output)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    text = (result.pack_dir / SKY_DIR / SKY_PROPERTIES_NAME).read_text(encoding="utf-8")
    assert "source=" in text
    assert "blend=" in text
    assert "rotate=" in text
    assert "speed=" in text
    for key in ("startFadeIn", "endFadeIn", "startFadeOut", "endFadeOut"):
        assert key in text


def test_zip_entries_and_extraction(tmp_output, tmp_path) -> None:
    settings = make_settings(tmp_output)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    assert result.zip_path is not None and result.zip_path.is_file()
    assert result.zip_size > 0

    with zipfile.ZipFile(result.zip_path) as archive:
        names = set(archive.namelist())
        assert PACK_MCMETA_NAME in names
        expected_sky = f"{SKY_DIR.as_posix()}/{SKY_TEXTURE_NAME}"
        assert expected_sky in names
        assert f"{SKY_DIR.as_posix()}/{SKY_PROPERTIES_NAME}" in names
        for face in FACE_ORDER:
            assert f"cubemap/{face}.png" in names
        extracted = tmp_path / "extracted"
        archive.extractall(extracted)
        assert (extracted / PACK_MCMETA_NAME).is_file()
        assert (extracted / SKY_DIR / SKY_TEXTURE_NAME).is_file()


def test_export_faces_disabled(tmp_output) -> None:
    settings = make_settings(tmp_output, export_faces=False)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    assert not (result.pack_dir / "cubemap").exists()
    with zipfile.ZipFile(result.zip_path) as archive:
        assert not any(name.startswith("cubemap/") for name in archive.namelist())


def test_export_zip_disabled(tmp_output) -> None:
    settings = make_settings(tmp_output, export_zip=False)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    assert result.zip_path is None
    assert result.zip_size == 0
    assert not (tmp_output / "MySkyPack.zip").exists()


def test_validate_pack_structure_detects_problems(tmp_output) -> None:
    settings = make_settings(tmp_output)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    assert validate_pack_structure(result.pack_dir, settings) == []

    (result.pack_dir / SKY_DIR / SKY_TEXTURE_NAME).unlink()
    problems = validate_pack_structure(result.pack_dir, settings)
    assert any("sky0.png" in problem for problem in problems)

    bad_dir = tmp_output / "BadPack"
    bad_dir.mkdir()
    (bad_dir / PACK_MCMETA_NAME).write_text("{invalid json", encoding="utf-8")
    assert validate_pack_structure(bad_dir)
    assert validate_pack_structure(tmp_output / "missing") != []


def test_build_pack_rejects_wrong_face_size(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=32)
    settings = make_settings(tmp_output, face_size=256)
    with pytest.raises(ImageError):
        build_pack(faces, settings)


def test_build_pack_rejects_invalid_pack_name(tmp_output) -> None:
    settings = make_settings(tmp_output, pack_name="a/b")
    with pytest.raises(ImageError):
        build_pack(helpers.make_gradient_faces(size=256), settings)


def test_chinese_pack_name_kept_in_path(tmp_output) -> None:
    settings = make_settings(tmp_output, pack_name="我的天空")
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    assert result.pack_dir.name == "我的天空"
    assert (tmp_output / "我的天空.zip").is_file()


def test_create_zip_requires_directory(tmp_output) -> None:
    with pytest.raises(ImageError):
        create_zip(tmp_output / "nope", tmp_output / "x.zip")


def test_build_pack_writes_readme(tmp_output) -> None:
    settings = make_settings(tmp_output)
    result = build_pack(helpers.make_gradient_faces(size=256), settings)
    readme = (result.pack_dir / "README.txt").read_text(encoding="utf-8")
    assert "OptiFine" in readme or "资源包" in readme


def test_build_pack_mcmeta_matches_pack_format() -> None:
    settings = PackSettings(mc_version="1.21.4", pack_format=pack_format_for("1.21.4"))
    meta = build_pack_mcmeta(settings)
    assert meta["pack"]["pack_format"] == 46
    assert "description" in meta["pack"]
