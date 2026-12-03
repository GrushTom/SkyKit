"""ZIP-only 导出行为测试（v1.3 新增）。"""

from __future__ import annotations

import dataclasses
import zipfile

from PIL import Image

import helpers
from core.pack_builder import PACK_MCMETA_NAME, build_pack, plan_pack
from models.settings import PackSettings


def make_settings(output_dir, **changes) -> PackSettings:
    settings = PackSettings(
        face_size=256,
        output_dir=str(output_dir),
        pack_name="ZipOnlyPack",
        mc_version="1.20.1",
        export_zip=True,
    )
    settings.sync_pack_format()
    return dataclasses.replace(settings, **changes) if changes else settings


def test_plan_marks_zip_only(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=256)
    assert plan_pack(faces, make_settings(tmp_output)).zip_only is True
    assert plan_pack(faces, make_settings(tmp_output, export_zip=False)).zip_only is False


def test_zip_only_leaves_only_zip_file(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=256)
    result = build_pack(faces, make_settings(tmp_output))

    assert result.zip_only is True
    assert result.zip_path is not None and result.zip_path.is_file()
    assert result.zip_size > 0
    assert result.files == ()
    assert result.pack_dir == tmp_output.resolve()
    # 资源包目录与临时目录都应被清理
    assert not (tmp_output / "ZipOnlyPack").exists()
    assert not any(path.name.startswith(".ZipOnlyPack_building") for path in tmp_output.iterdir())
    assert zipfile.is_zipfile(result.zip_path)
    with zipfile.ZipFile(result.zip_path) as archive:
        names = set(archive.namelist())
    assert PACK_MCMETA_NAME in names


def test_zip_only_removes_previous_source_folder(tmp_output) -> None:
    stale = tmp_output / "ZipOnlyPack"
    stale.mkdir(parents=True)
    (stale / "leftover.txt").write_text("old", encoding="utf-8")

    faces = helpers.make_gradient_faces(size=256)
    build_pack(faces, make_settings(tmp_output))
    assert not stale.exists()


def test_zip_only_summary_mentions_zip(tmp_output) -> None:
    result = build_pack(helpers.make_gradient_faces(size=256), make_settings(tmp_output))
    summary = result.summary_zh()
    assert "ZIP" in summary
    assert "只保留 ZIP" in summary


def test_zip_only_respects_face_export_flag(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=256)
    result = build_pack(
        faces,
        make_settings(tmp_output, export_faces=True),
    )
    with zipfile.ZipFile(result.zip_path) as archive:
        names = set(archive.namelist())
    assert any(name.startswith("cubemap/") for name in names)


def test_zip_only_faces_image_is_valid(tmp_output) -> None:
    faces = helpers.make_gradient_faces(size=256)
    settings = make_settings(tmp_output)
    result = build_pack(faces, settings)
    with zipfile.ZipFile(result.zip_path) as archive:
        texture_name = next(name for name in archive.namelist() if name.endswith("sky0.png"))
        with Image.open(archive.open(texture_name)) as texture:
            assert texture.size == (768, 512)
