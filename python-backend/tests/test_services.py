"""服务层测试：路径输入 → 结构化输出；语义必须与旧 Core 保持一致。"""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

import pytest
from PIL import Image

from sky_backend.core.pack_builder import validate_pack_structure
from sky_backend.errors import BackendError
from sky_backend.models.settings import FACE_ORDER, MC_VERSIONS, PackSettings
from sky_backend.services import (
    build_pack_from_file,
    convert_to_directory,
    crop_to_file,
    export_cts_faces_from_file,
    inspect_image,
    plan_pack_from_file,
    stretch_to_file,
    suggested_crop,
    target_size_for_aspect,
)
import backend_images as helpers


def test_inspect_equirectangular(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    info = inspect_image(source)
    assert info.kind == "equirectangular"
    assert info.needs_user_choice is False
    assert abs(info.aspect_ratio - 2.0) < 1e-6
    payload = info.to_dict()
    assert payload["path"].endswith("in.png")
    assert payload["suggested_face_size"] in (256, 512, 1024, 2048)


def test_inspect_ambiguous_image_needs_choice(tmp_path: Path) -> None:
    image = Image.new("RGB", (400, 300), (30, 60, 90))
    source = tmp_path / "plain.png"
    image.save(source)
    info = inspect_image(source)
    assert info.kind == "plain"
    assert info.needs_user_choice is True


def test_inspect_missing_file_code(tmp_path: Path) -> None:
    with pytest.raises(BackendError) as caught:
        inspect_image(tmp_path / "nope.png")
    assert caught.value.code == "FILE_NOT_FOUND"


def test_convert_writes_sky_and_six_faces(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "out"
    result = convert_to_directory(source, out, face_size=256)

    assert set(result.face_paths) == set(FACE_ORDER)
    for face in FACE_ORDER:
        path = Path(result.face_paths[face])
        assert path.is_file()
        with Image.open(path) as opened:
            assert opened.size == (256, 256)
    assert result.sky_path is not None
    with Image.open(result.sky_path) as sky:
        assert sky.size == (768, 512)
    assert 0.0 <= result.seam_score <= 100.0
    assert result.texture_width == 768 and result.texture_height == 512
    assert result.supersample >= 1


def test_convert_invalid_face_size_code(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    with pytest.raises(BackendError) as caught:
        convert_to_directory(source, tmp_path / "out", face_size=300)
    assert caught.value.code == "INVALID_ARGUMENT"


def test_convert_invalid_kind_code(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    with pytest.raises(BackendError) as caught:
        convert_to_directory(source, tmp_path / "out", kind="not-a-kind")
    assert caught.value.code == "INVALID_ARGUMENT"


def test_plan_does_not_write(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "packs"
    plan = plan_pack_from_file(source, out, face_size=256)
    assert not out.exists()
    assert plan.pack_format == 15
    assert plan.zip_only is True
    assert any("optifine/sky/world0/sky0.png" in entry for entry in plan.entries)
    assert plan.estimated_zip_size > 0


def test_build_zip_only_outputs_single_zip(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "packs"
    result = build_pack_from_file(source, out, face_size=256, pack_name="MySkyPack")

    assert result.zip_only is True
    assert Path(result.zip_path).is_file()
    assert not (out / "MySkyPack").exists()
    assert result.files == ()
    assert result.pack_format == 15

    with zipfile.ZipFile(result.zip_path) as archive:
        names = set(archive.namelist())
    assert "pack.mcmeta" in names
    assert "assets/minecraft/optifine/sky/world0/sky0.png" in names
    assert "assets/minecraft/optifine/sky/world0/sky0.properties" in names
    assert {f"cubemap/{face}.png" for face in FACE_ORDER} <= names

    with zipfile.ZipFile(result.zip_path) as archive:
        properties = archive.read(
            "assets/minecraft/optifine/sky/world0/sky0.properties"
        ).decode("utf-8")
        mcmeta = json.loads(archive.read("pack.mcmeta").decode("utf-8"))
    assert "source=./sky0.png" in properties
    assert "startFadeIn=" in properties and "endFadeOut=" in properties
    assert mcmeta["pack"]["pack_format"] == 15


def test_build_keeps_directory_when_zip_disabled(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "packs"
    result = build_pack_from_file(
        source, out, face_size=256, pack_name="MySkyPack", export_zip=False
    )

    pack_dir = out / "MySkyPack"
    assert pack_dir.is_dir()
    assert (pack_dir / "pack.mcmeta").is_file()
    sky_png = pack_dir / "assets" / "minecraft" / "optifine" / "sky" / "world0" / "sky0.png"
    assert sky_png.is_file()
    with Image.open(sky_png) as sky:
        assert sky.size == (768, 512)
    assert result.zip_only is False
    assert result.files


def test_build_legacy_1_8_9_zip(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "packs"
    result = build_pack_from_file(
        source, out, face_size=256, pack_name="LegacyPack", mc_version="1.8.9"
    )
    assert result.pack_format == 1
    with zipfile.ZipFile(result.zip_path) as archive:
        names = set(archive.namelist())
        properties = archive.read(
            "assets/minecraft/mcpatcher/sky/world0/sky1.properties"
        ).decode("utf-8")
        mcmeta = json.loads(archive.read("pack.mcmeta").decode("utf-8"))
    assert "assets/minecraft/mcpatcher/sky/world0/sky1.png" in names
    assert "assets/minecraft/optifine/sky/world0/sky0.png" not in names
    assert "source=./sky1.png" in properties
    assert mcmeta["pack"]["pack_format"] == 1


def test_build_latest_26_3_uses_min_max_format(tmp_path: Path) -> None:
    """1.21.9+（资源包格式 >= 65）改用 min_format / max_format。"""
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "packs"
    result = build_pack_from_file(
        source,
        out,
        face_size=256,
        pack_name="ModernPack",
        mc_version="26.3",
        export_zip=False,
    )

    assert result.pack_format == 97
    assert result.pack_format_minor == 1
    assert result.pack_format_text == "97.1"
    mcmeta = json.loads((out / "ModernPack" / "pack.mcmeta").read_text(encoding="utf-8"))
    assert mcmeta["pack"]["min_format"] == [97, 1]
    assert mcmeta["pack"]["max_format"] == [97, 1]
    assert "pack_format" not in mcmeta["pack"]
    settings = PackSettings(mc_version="26.3", face_size=256).sync_pack_format()
    assert validate_pack_structure(out / "ModernPack", settings) == []


def test_mc_versions_table_is_ordered_and_unique() -> None:
    versions = [item[0] for item in MC_VERSIONS]
    assert len(versions) == len(set(versions))
    assert versions[0] == "26.3" and versions[-1] == "1.8.9"
    assert MC_VERSIONS[0][1:] == (97, 1)
    # 只有 1.21.9 之后的版本使用次版本，其余恒为 0
    assert all(minor == 0 for name, _major, minor in MC_VERSIONS if name != "26.3")


def test_export_cts_faces_names_and_sizes(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "cts"
    result = export_cts_faces_from_file(source, out, face_size=256, source_stem="cloud1")

    assert len(result.faces) == 6
    names = [item["name"] for item in result.faces]
    assert names == ["bottom", "top", "back", "left", "front", "right"]
    for index, item in enumerate(result.faces):
        path = Path(item["path"])
        assert path.name == f"cloud1_{names[index]}.png"
        with Image.open(path) as opened:
            assert opened.size == (256, 256)


def test_adjust_crop_and_stretch(tmp_path: Path) -> None:
    image = Image.new("RGB", (800, 600), (10, 20, 30))
    source = tmp_path / "in.png"
    image.save(source)

    info = suggested_crop(800, 600, 1.5)
    box = tuple(info["box"])
    assert box[2] - box[0] == 800
    assert abs((box[3] - box[1]) / 800 - 1 / 1.5) < 0.01

    cropped = crop_to_file(source, tmp_path / "crop.png", box)
    with Image.open(cropped.output) as result_image:
        assert result_image.size == (box[2] - box[0], box[3] - box[1])

    stretched = stretch_to_file(source, tmp_path / "stretch.png", (512, 512))
    with Image.open(stretched.output) as result_image:
        assert result_image.size == (512, 512)
    assert target_size_for_aspect(2.0, 256) == {"width": 1024, "height": 512}


def test_progress_callback_reports_monotonic_percent(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    seen: list[tuple[int, str]] = []

    convert_to_directory(
        source,
        tmp_path / "out",
        face_size=256,
        write_sky=False,
        write_faces=False,
        progress=lambda percent, message: seen.append((percent, message)),
    )

    assert seen, "应当至少收到一次进度回调"
    percents = [percent for percent, _ in seen]
    assert percents == sorted(percents)
    assert percents[0] >= 0 and percents[-1] <= 100
    assert all(isinstance(message, str) for _, message in seen)
