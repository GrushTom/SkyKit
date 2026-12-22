from __future__ import annotations

import threading
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from sky_backend.core.text_layers import (
    LayerText,
    TextBevel,
    TextGlow,
    TextGradient,
    TextInnerGlow,
    TextInnerShadow,
    TextShadow,
    TextStroke,
    render_text_layer,
)
from sky_backend.errors import BackendError, invalid_argument
from sky_backend.protocol.methods import HANDLERS, TaskContext
from sky_backend.services.layers import parse_text
from sky_backend.services.layers import compose_layers


PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _base(path: Path) -> Path:
    Image.new("RGB", (128, 64), (30, 40, 60)).save(path)
    return path


def test_parse_text_defaults() -> None:
    text = parse_text({"content": "SkyKit"})
    assert text.content == "SkyKit"
    assert text.font_size == 72
    assert text.align == "center"
    assert text.stroke.enabled is False


def test_parse_text_rejects_empty_and_unknown() -> None:
    with pytest.raises(BackendError):
        parse_text({"content": "   "})
    with pytest.raises(BackendError):
        parse_text({"content": "ok", "unknown": 1})
    with pytest.raises(BackendError):
        parse_text({"content": "ok", "align": "justify"})


def test_parse_text_validates_font_file(tmp_path: Path) -> None:
    with pytest.raises(BackendError):
        parse_text({"content": "ok", "font_path": str(tmp_path / "missing.ttf")})
    bad = tmp_path / "font.txt"
    bad.write_text("x", encoding="utf-8")
    with pytest.raises(BackendError):
        parse_text({"content": "ok", "font_path": str(bad)})


def test_render_text_layer_produces_alpha() -> None:
    image = render_text_layer(LayerText(content="SkyKit", font_size=64))
    assert image.mode == "RGBA"
    assert image.width > 0 and image.height > 0
    alpha = np.asarray(image)[:, :, 3]
    assert alpha.max() > 0


def test_text_stroke_expands_rendered_bounds() -> None:
    plain = render_text_layer(LayerText(content="A", font_size=64))
    stroked = render_text_layer(
        LayerText(content="A", font_size=64, stroke=TextStroke(enabled=True, width=4))
    )
    assert stroked.width >= plain.width
    assert stroked.height >= plain.height
    assert np.asarray(stroked)[:, :, 3].sum() > np.asarray(plain)[:, :, 3].sum()


def test_text_bold_and_italic_change_rendered_pixels() -> None:
    plain = render_text_layer(LayerText(content="A", font_size=64))
    bold = render_text_layer(LayerText(content="A", font_size=64, bold=True))
    italic = render_text_layer(LayerText(content="A", font_size=64, italic=True))
    plain_alpha = np.asarray(plain)[:, :, 3]
    bold_alpha = np.asarray(bold)[:, :, 3]
    assert bold_alpha.sum() > plain_alpha.sum()
    assert italic.width > plain.width
    assert italic.height == plain.height


def test_text_alignment_changes_horizontal_position() -> None:
    left = render_text_layer(LayerText(content="A\nWW", font_size=48, align="left"))
    right = render_text_layer(LayerText(content="A\nWW", font_size=48, align="right"))
    left_alpha = np.asarray(left)[:, :, 3]
    right_alpha = np.asarray(right)[:, :, 3]
    left_top = left_alpha[: left.height // 2]
    right_top = right_alpha[: right.height // 2]
    left_cols = np.where(left_top.max(axis=0) > 0)[0]
    right_cols = np.where(right_top.max(axis=0) > 0)[0]
    assert left_cols[0] < right_cols[0]
    assert left_cols[-1] < right_cols[-1]


def test_text_effects_render_without_error() -> None:
    text = LayerText(
        content="SkyKit\n天空",
        font_size=48,
        stroke=TextStroke(enabled=True, color="#000000", width=2, opacity=0.8),
        shadow=TextShadow(enabled=True, color="#ffffff", opacity=0.7, angle=45, distance=4, size=3, spread=1),
        outer_glow=TextGlow(enabled=True, color="#3b82f6", opacity=0.5, size=4, spread=1),
        inner_glow=TextInnerGlow(enabled=True, color="#ff0000", opacity=0.4, size=2),
        inner_shadow=TextInnerShadow(enabled=True, color="#000000", opacity=0.5, angle=45, distance=2, size=2),
        bevel=TextBevel(enabled=True, depth=80, size=2, angle=120),
        gradient=TextGradient(enabled=True, color1="#ff0000", color2="#0000ff", angle=90, opacity=1),
    )
    image = render_text_layer(text)
    assert image.mode == "RGBA"
    assert np.asarray(image)[:, :, 3].max() > 0


def test_compose_text_layer_draws_pixels(tmp_path: Path) -> None:
    base = _base(tmp_path / "base.png")
    layer = {
        "kind": "text",
        "name": "标题",
        "text": {"content": "S", "font_size": 48, "color": "#ffffff"},
        "lon": 180,
        "lat": 0,
        "width_deg": 80,
    }
    result = compose_layers(str(base), str(tmp_path / "work"), [layer])
    out = Image.open(result.path)
    assert out.size == (128, 64)
    diff = np.abs(np.asarray(out, dtype=np.int16) - np.asarray(Image.open(base), dtype=np.int16))
    assert diff.max() > 20


def test_protocol_accepts_text_layer(tmp_path: Path) -> None:
    base = _base(tmp_path / "base.png")
    context = TaskContext(
        "task-text",
        stage="layers",
        emit_progress=lambda *args: None,
        cancel_event=threading.Event(),
    )
    result = HANDLERS["layers_compose"](
        {
            "base": str(base),
            "output_dir": str(tmp_path / "work"),
            "layers": [
                {
                    "kind": "text",
                    "name": "标题",
                    "text": {"content": "SkyKit", "font_size": 40},
                    "lon": 180,
                    "lat": 0,
                    "width_deg": 70,
                }
            ],
        },
        context,
    )
    assert result["layer_count"] == 1
    assert Path(result["path"]).is_file()
