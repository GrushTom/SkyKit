"""图层合成测试：等距柱状坐标、环绕、混合模式、边缘处理与协议校验。"""

from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

import backend_images
from sky_backend.core.layers import (
    BLEND_MODES,
    LayerEdge,
    LayerSpec,
    apply_edge,
    compose_equirect_layers,
    compose_sheet_layers,
)
from sky_backend.errors import BackendError
from sky_backend.protocol.methods import HANDLERS, TaskContext
from sky_backend.services import LAYERS_KEEP_FILES
from sky_backend.services import compose_layers


def _layer_png(path: Path, color: tuple[int, int, int, int], size: tuple[int, int] = (16, 16)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGBA", size, color).save(path)
    return path


def _solid_base(width: int = 64, height: int = 32, color: tuple[int, int, int] = (128, 128, 128)) -> Image.Image:
    return Image.new("RGB", (width, height), color)


def _pixel(image: Image.Image, x: int, y: int) -> np.ndarray:
    return np.asarray(image, dtype=np.float32)[y, x]


# --------------------------------------------------------------------------- #
# 核心合成
# --------------------------------------------------------------------------- #
def test_normal_blend_places_layer_at_lon_lat(tmp_path: Path) -> None:
    layer = _layer_png(tmp_path / "red.png", (255, 0, 0, 255))
    base = _solid_base()
    out = compose_equirect_layers(
        base,
        [LayerSpec(path=str(layer), lon=180.0, lat=0.0, width_deg=180.0, edge=LayerEdge(decontaminate=False))],
    )
    # 中心区域应为红，四角应保持底图
    assert _pixel(out, 32, 16).tolist() == [255, 0, 0]
    assert _pixel(out, 0, 0).tolist() == [128, 128, 128]


def test_lat_90_places_layer_at_top(tmp_path: Path) -> None:
    layer = _layer_png(tmp_path / "blue.png", (0, 0, 255, 255))
    out = compose_equirect_layers(
        _solid_base(),
        [LayerSpec(path=str(layer), lon=180.0, lat=90.0, width_deg=90.0, edge=LayerEdge(decontaminate=False))],
    )
    assert _pixel(out, 32, 1).tolist() == [0, 0, 255]
    assert _pixel(out, 32, 31).tolist() == [128, 128, 128]


def test_layer_wraps_across_seam(tmp_path: Path) -> None:
    layer = _layer_png(tmp_path / "wrap.png", (255, 0, 0, 255))
    out = compose_equirect_layers(
        _solid_base(),
        [LayerSpec(path=str(layer), lon=0.0, lat=0.0, width_deg=90.0, edge=LayerEdge(decontaminate=False))],
    )
    # lon=0 跨接缝：左右两侧同纬度都应被覆盖
    assert _pixel(out, 1, 16).tolist() == [255, 0, 0]
    assert _pixel(out, 63, 16).tolist() == [255, 0, 0]
    assert _pixel(out, 32, 16).tolist() == [128, 128, 128]


def test_sheet_layer_does_not_wrap_across_edges(tmp_path: Path) -> None:
    """3:2 整图模式：layer 超出左右边界时被裁掉，不会从另一侧环绕回来。"""
    layer = _layer_png(tmp_path / "red.png", (255, 0, 0, 255))
    base = Image.new("RGB", (96, 64), (128, 128, 128))
    out = compose_sheet_layers(
        base,
        [
            LayerSpec(
                path=str(layer), lon=0.0, lat=0.0, width_deg=90.0,
                edge=LayerEdge(decontaminate=False),
            )
        ],
    )
    assert _pixel(out, 1, 32).tolist() == [255, 0, 0]
    assert _pixel(out, 95, 32).tolist() == [128, 128, 128]
    assert _pixel(out, 48, 32).tolist() == [128, 128, 128]


def test_sheet_layer_centers_on_longitude(tmp_path: Path) -> None:
    layer = _layer_png(tmp_path / "red.png", (255, 0, 0, 255))
    base = Image.new("RGB", (96, 64), (128, 128, 128))
    out = compose_sheet_layers(
        base,
        [
            LayerSpec(
                path=str(layer), lon=180.0, lat=0.0, width_deg=90.0,
                edge=LayerEdge(decontaminate=False),
            )
        ],
    )
    assert _pixel(out, 48, 32).tolist() == [255, 0, 0]
    assert _pixel(out, 0, 32).tolist() == [128, 128, 128]
    assert _pixel(out, 95, 32).tolist() == [128, 128, 128]


def test_invisible_layer_is_skipped(tmp_path: Path) -> None:
    layer = _layer_png(tmp_path / "red.png", (255, 0, 0, 255))
    out = compose_equirect_layers(
        _solid_base(),
        [LayerSpec(path=str(layer), visible=False, lon=180.0, lat=0.0, width_deg=180.0)],
    )
    assert np.asarray(out).tolist() == np.asarray(_solid_base()).tolist()


def test_opacity_mixes_with_base(tmp_path: Path) -> None:
    layer = _layer_png(tmp_path / "white.png", (255, 255, 255, 255))
    out = compose_equirect_layers(
        _solid_base(color=(0, 0, 0)),
        [
            LayerSpec(
                path=str(layer), lon=180.0, lat=0.0, width_deg=180.0, opacity=0.5,
                edge=LayerEdge(decontaminate=False),
            )
        ],
    )
    value = int(_pixel(out, 32, 16)[0])
    assert abs(value - 128) <= 1


@pytest.mark.parametrize("mode", BLEND_MODES)
def test_blend_modes(tmp_path: Path, mode: str) -> None:
    base_color = (200, 100, 50)
    top = (100, 150, 250, 255)
    layer = _layer_png(tmp_path / f"{mode}.png", top)
    out = compose_equirect_layers(
        _solid_base(color=base_color),
        [
            LayerSpec(
                path=str(layer), lon=180.0, lat=0.0, width_deg=180.0, blend=mode,
                edge=LayerEdge(decontaminate=False),
            )
        ],
    )
    b = np.asarray(base_color, dtype=np.float32) / 255.0
    t = np.asarray(top[:3], dtype=np.float32) / 255.0
    if mode == "normal":
        expected = t
    elif mode == "multiply":
        expected = b * t
    elif mode == "screen":
        expected = 1.0 - (1.0 - b) * (1.0 - t)
    else:
        expected = np.where(b <= 0.5, 2.0 * b * t, 1.0 - 2.0 * (1.0 - b) * (1.0 - t))
    got = _pixel(out, 32, 16) / 255.0
    assert np.allclose(got, expected, atol=0.01)


def test_rotation_moves_pixels_off_center(tmp_path: Path) -> None:
    """旋转 90° 后，原本横向的长条会变成纵向。"""
    path = tmp_path / "bar.png"
    image = Image.new("RGBA", (32, 8), (255, 0, 0, 0))
    for x in range(32):
        for y in range(8):
            if 12 <= x < 20:
                image.putpixel((x, y), (255, 0, 0, 255))
    image.save(path)
    base = _solid_base(128, 64)
    out = compose_equirect_layers(
        base,
        [
            LayerSpec(
                path=str(path), lon=180.0, lat=0.0, width_deg=90.0, rotation=90.0,
                edge=LayerEdge(decontaminate=False),
            )
        ],
    )
    # 旋转后红色竖条位于中心列，上下延伸：中心 (64, 32) 为红，左右 (48, 32) 非红
    assert _pixel(out, 64, 32).tolist() == [255, 0, 0]
    assert _pixel(out, 45, 32).tolist() == [128, 128, 128]


# --------------------------------------------------------------------------- #
# 边缘处理
# --------------------------------------------------------------------------- #
def _square_rgba(size: int = 40, color: tuple[int, int, int] = (255, 0, 0)) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    for x in range(8, size - 8):
        for y in range(8, size - 8):
            image.putpixel((x, y), (*color, 255))
    return image


def test_stroke_paints_outer_ring() -> None:
    result = apply_edge(_square_rgba(), LayerEdge(stroke_px=2, stroke_color="#0000ff", decontaminate=False))
    arr = np.asarray(result)
    assert arr[8, 16].tolist() == [0, 0, 255, 255]
    assert arr[10, 16].tolist() == [255, 0, 0, 255]
    assert arr[0, 0].tolist() == [0, 0, 0, 0]


def test_erode_shrinks_alpha() -> None:
    result = apply_edge(_square_rgba(), LayerEdge(erode_px=3, decontaminate=False))
    arr = np.asarray(result)
    assert arr[9, 16, 3] == 0
    assert arr[12, 16, 3] == 255


def test_blur_softens_alpha_edges() -> None:
    result = apply_edge(_square_rgba(), LayerEdge(blur_px=2, decontaminate=False))
    arr = np.asarray(result)
    edge_alpha = int(arr[8, 16, 3])
    inner_alpha = int(arr[16, 16, 3])
    assert 0 < edge_alpha < 255
    assert inner_alpha == 255


def test_decontaminate_replaces_fringe_color() -> None:
    image = Image.new("RGBA", (16, 16), (255, 255, 255, 0))
    for x in range(4, 12):
        for y in range(4, 12):
            image.putpixel((x, y), (10, 20, 30, 255))
    image.putpixel((3, 6), (255, 255, 255, 60))
    result = apply_edge(image, LayerEdge(decontaminate=True))
    fringe = np.asarray(result)[6, 3]
    assert fringe[3] == 60
    assert int(fringe[0]) < 80 and int(fringe[2]) < 100


def test_darken_darkens_edge_band() -> None:
    result = apply_edge(_square_rgba(color=(200, 200, 200)), LayerEdge(decontaminate=False, darken=1.0))
    arr = np.asarray(result)
    edge = int(arr[8, 16, 0])
    center = int(arr[20, 20, 0])
    assert edge < center


# --------------------------------------------------------------------------- #
# 服务层与协议
# --------------------------------------------------------------------------- #
def _base_png(tmp_path: Path, size: tuple[int, int] = (512, 256)) -> Path:
    return backend_images.write_equirect(tmp_path / "sky.png", size[0], size[1])


def test_compose_layers_is_deterministic_and_reuses_file(tmp_path: Path) -> None:
    base = _base_png(tmp_path)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (32, 32))
    result = compose_layers(
        str(base),
        str(tmp_path / "work"),
        [{"path": str(layer), "lon": 90.0, "lat": 20.0, "width_deg": 30.0}],
    )
    assert result.path.endswith(".png") and Path(result.path).is_file()
    stamp = Path(result.path).stat().st_mtime_ns
    again = compose_layers(
        str(base),
        str(tmp_path / "work"),
        [{"path": str(layer), "lon": 90.0, "lat": 20.0, "width_deg": 30.0}],
    )
    assert again.path == result.path
    assert Path(result.path).stat().st_mtime_ns == stamp
    assert again.layer_count == 1 and again.width == 512 and again.height == 256


def test_compose_layers_prunes_old_results(tmp_path: Path) -> None:
    base = _base_png(tmp_path)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (16, 16))
    for index in range(LAYERS_KEEP_FILES + 3):
        compose_layers(
            str(base),
            str(tmp_path / "work"),
            [{"path": str(layer), "lon": float(index * 7.0), "width_deg": 20.0}],
        )
    produced = list((tmp_path / "work" / "layers").glob("composed-*.png"))
    assert len(produced) <= LAYERS_KEEP_FILES


def test_compose_layers_accepts_sheet_base(tmp_path: Path) -> None:
    base = tmp_path / "sheet.png"
    Image.new("RGB", (1536, 1024), (30, 60, 90)).save(base)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (32, 32))
    result = compose_layers(
        str(base),
        str(tmp_path / "work"),
        [{"path": str(layer), "lon": 180.0, "lat": 0.0, "width_deg": 30.0}],
    )
    assert result.width == 1536 and result.height == 1024
    assert Path(result.path).is_file()


def test_compose_layers_rejects_non_panorama_base(tmp_path: Path) -> None:
    base = tmp_path / "square.png"
    Image.new("RGB", (256, 256), (10, 10, 10)).save(base)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (16, 16))
    with pytest.raises(BackendError) as info:
        compose_layers(str(base), str(tmp_path / "work"), [{"path": str(layer)}])
    assert info.value.code == "INVALID_ARGUMENT"
    assert "2:1" in info.value.message


@pytest.mark.parametrize(
    ("bad", "needle"),
    [
        ({"path": "x.png", "blend": "darken"}, "混合模式"),
        ({"path": "x.png", "lon": "abc"}, "lon"),
        ({"path": "x.png", "lat": 120.0}, "lat"),
        ({"path": "x.png", "opacity": 2.0}, "opacity"),
        ({"path": "x.png", "width_deg": 0.5}, "width_deg"),
        ({"path": "x.png", "edge": {"stroke_px": 99.0}}, "stroke_px"),
        ({"path": "x.png", "edge": {"stroke_color": "rgb(1,2,3)"}}, "颜色"),
        ({"path": "x.png", "unknown_key": 1}, "unknown_key"),
        ({"path": "x.png", "edge": {"mystery": 1}}, "mystery"),
    ],
)
def test_compose_layers_validates_params(tmp_path: Path, bad: dict, needle: str) -> None:
    base = _base_png(tmp_path)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (16, 16))
    bad = dict(bad, path=str(layer) if bad["path"] == "x.png" else bad["path"])
    with pytest.raises(BackendError) as info:
        compose_layers(str(base), str(tmp_path / "work"), [bad])
    assert info.value.code == "INVALID_ARGUMENT"
    assert needle in info.value.message


def test_compose_layers_limits_layer_count(tmp_path: Path) -> None:
    base = _base_png(tmp_path)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (16, 16))
    with pytest.raises(BackendError) as info:
        compose_layers(str(base), str(tmp_path / "work"), [{"path": str(layer)}] * 13)
    assert info.value.code == "INVALID_ARGUMENT"


def test_protocol_handler_accepts_request(tmp_path: Path) -> None:
    base = _base_png(tmp_path)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (16, 16))
    progress: list[tuple[str, str, int, str]] = []
    context = TaskContext(
        "task-1", stage="layers", emit_progress=lambda *args: progress.append(args),
        cancel_event=__import__("threading").Event(),
    )
    result = HANDLERS["layers_compose"](
        {"base": str(base), "output_dir": str(tmp_path / "work"), "layers": [{"path": str(layer)}]},
        context,
    )
    assert result["layer_count"] == 1
    assert 100 in [item[2] for item in progress]
    with pytest.raises(BackendError) as info:
        HANDLERS["layers_compose"](
            {"base": str(base), "output_dir": str(tmp_path / "work"), "unknown": 1}, context
        )
    assert info.value.code == "INVALID_ARGUMENT"


def test_layers_source_hash_is_reported_in_result(tmp_path: Path) -> None:
    base = _base_png(tmp_path)
    layer = _layer_png(tmp_path / "moon.png", (255, 255, 255, 255), (16, 16))
    result = compose_layers(str(base), str(tmp_path / "work"), [{"path": str(layer)}])
    token = Path(result.path).stem.removeprefix("composed-")
    assert len(token) == 12 and all(ch in "0123456789abcdef" for ch in token)
    assert hashlib.sha1(token.encode()).hexdigest()  # 仅确认 token 形态合法
