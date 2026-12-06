"""Task 08 发布候选检查：黄金输出、Unicode/空格路径、超大图片、最大分辨率。

这些用例覆盖旧 GUI 与新桌面端共用的 Python Core，确保输出契约没有漂移。
"""

from __future__ import annotations

import hashlib
import zipfile
from pathlib import Path

import pytest
from PIL import Image

import backend_images
from sky_backend.errors import BackendError
from sky_backend.services.convert import convert_to_directory
from sky_backend.services.inspect import inspect_image
from sky_backend.services.pack import build_pack_from_file

#: 黄金输出哈希（Pillow 13.0.0 / zlib 9 环境下生成；用于检测编码或算法漂移）。
GOLDEN_HASHES: dict[str, str] = {
    "sky": "d9033340d5f90965cb10fec19e76ce44bc61f532e1bee1773a4ef42ec78ba9fb",
    "bottom": "2274dcf0d538bfba914b6e3676a4391522ec67e3b7e2c2e549a3acb851646917",
    "east": "005160f465145c2f8d8ce39ae88fd8f9ae5a2a6666bd590f1d99eac38e6582c2",
    "north": "89964db044ed96438ba986f62816a520d836d3ec9f9a1e0f5811a0c79ad26d2e",
    "south": "cc724977886344589c4c5b57a5cabe9cb3630c1eff6a8ccb5946648372048ff8",
    "top": "535b541d092a9eb5f0525701f2f2a60e26bb571406d4f17ee2dff2f09711b4db",
    "west": "a703b52c69db96dc8e7dd446e9dcd6462c2632c8d2b1cb1738fdc5a60be27cf6",
}


def test_golden_conversion_hashes(tmp_path: Path) -> None:
    source = tmp_path / "pano.png"
    backend_images.make_equirect(512, 256).save(source)

    result = convert_to_directory(source, tmp_path / "out", face_size=256)

    assert (result.texture_width, result.texture_height) == (768, 512)
    assert result.seam_score > 90.0

    paths: dict[str, Path] = {"sky": Path(result.sky_path)}
    paths.update({face: Path(path) for face, path in result.face_paths.items()})
    assert set(paths) == set(GOLDEN_HASHES)

    for name, expected in GOLDEN_HASHES.items():
        actual = hashlib.sha256(paths[name].read_bytes()).hexdigest()
        assert actual == expected, f"{name} 输出发生变化（编码或算法漂移）"


def test_unicode_and_space_paths_produce_valid_pack(tmp_path: Path) -> None:
    source_dir = tmp_path / "天空 包 目录"
    source_dir.mkdir(parents=True)
    source = source_dir / "我的 全景 图.png"
    backend_images.make_equirect(512, 256).save(source)

    output_dir = source_dir / "输出 目录"
    result = build_pack_from_file(
        source,
        output_dir,
        face_size=256,
        pack_name="我的 天空包",
        mc_version="1.8.9",
        source_stem="我的 全景 图",
        export_faces=True,
    )

    zip_path = Path(result.zip_path)
    assert zip_path.is_file()
    assert result.pack_format == 1
    assert result.zip_only is True

    with zipfile.ZipFile(zip_path) as archive:
        names = archive.namelist()
        assert "pack.mcmeta" in names
        assert "assets/minecraft/mcpatcher/sky/world0/sky1.png" in names
        properties = archive.read(
            "assets/minecraft/mcpatcher/sky/world0/sky1.properties"
        ).decode("utf-8")
        meta = archive.read("pack.mcmeta").decode("utf-8")

    for name in names:
        assert "\\" not in name, f"ZIP 条目应使用正斜杠：{name}"
        assert not name.startswith("/"), f"ZIP 条目不应是绝对路径：{name}"

    assert "source=./sky1.png" in properties
    for key in ("startFadeIn", "endFadeIn", "startFadeOut", "endFadeOut"):
        assert key in properties
    assert '"pack_format": 1' in meta or '"pack_format":1' in meta

    # zip_only：输出目录只保留 ZIP，不残留资源包源文件。
    leftovers = [
        path for path in output_dir.iterdir() if path.name != zip_path.name
    ]
    assert leftovers == [], f"zip-only 模式残留文件：{leftovers}"


def test_oversized_image_is_rejected(tmp_path: Path) -> None:
    path = tmp_path / "huge.png"
    Image.new("RGB", (40000, 16), (10, 20, 30)).save(path)

    with pytest.raises(BackendError) as excinfo:
        inspect_image(path)

    assert excinfo.value.code == "IMAGE_TOO_LARGE"


def test_max_supported_face_size_dimensions(tmp_path: Path) -> None:
    source = tmp_path / "pano.png"
    backend_images.make_equirect(1024, 512).save(source)

    result = convert_to_directory(source, tmp_path / "out", face_size=2048)

    assert result.face_size == 2048
    assert (result.texture_width, result.texture_height) == (6144, 4096)
    assert result.seam_score > 90.0
