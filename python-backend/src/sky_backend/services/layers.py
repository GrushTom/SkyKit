"""图层合成服务：天空底图 + 带透明通道的图层 → 合成 PNG。

支持 2:1 全景底图与 3:2 六面图整图（3 列 × 2 行）底图；语义分别复用
``core.layers.compose_equirect_layers`` 与 ``compose_sheet_layers``。
服务层负责参数校验、输入文件检查、确定性输出命名与旧结果清理。
"""

from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

from ..core.image_detector import detect_image
from ..core.image_loader import load_image
from ..core.layers import (
    BLEND_MODES,
    BLUR_MAX_PX,
    ERODE_MAX_PX,
    LAYER_KINDS,
    MAX_LAYERS,
    STROKE_MAX_PX,
    LayerEdge,
    LayerSpec,
    compose_equirect_layers,
    compose_sheet_layers,
)
from ..core.text_layers import (
    FONT_EXTENSIONS,
    TEXT_ALIGNMENTS,
    LayerText,
    TextBevel,
    TextGlow,
    TextGradient,
    TextInnerGlow,
    TextInnerShadow,
    TextShadow,
    TextStroke,
)
from ..errors import BackendError, TaskCancelled, invalid_argument, translate_image_error
from ..models.settings import ImageKind
from ..utils.image_utils import save_png
from .recolor import parse_color
from .results import ComposeLayersResult

#: 最多保留多少个图层合成结果文件。
KEEP_FILES = 16

#: 图层对象的允许字段。
_LAYER_KEYS = frozenset(
    {
        "path",
        "kind",
        "text",
        "name",
        "visible",
        "opacity",
        "blend",
        "lon",
        "lat",
        "width_deg",
        "rotation",
        "flip_h",
        "flip_v",
        "edge",
    }
)
#: 图层边缘对象的允许字段。
_EDGE_KEYS = frozenset(
    {
        "stroke_px",
        "stroke_color",
        "erode_px",
        "blur_px",
        "decontaminate",
        "darken",
    }
)


def _number(
    source: Mapping[str, Any],
    name: str,
    *,
    default: float,
    minimum: float | None = None,
    maximum: float | None = None,
) -> float:
    value = source.get(name, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise invalid_argument(f"参数 {name} 必须是数字")
    number = float(value)
    if not math.isfinite(number):
        raise invalid_argument(f"参数 {name} 必须是有限数字")
    if minimum is not None and number < minimum:
        raise invalid_argument(f"参数 {name} 不能小于 {minimum}")
    if maximum is not None and number > maximum:
        raise invalid_argument(f"参数 {name} 不能大于 {maximum}")
    return number


def _boolean(source: Mapping[str, Any], name: str, *, default: bool) -> bool:
    value = source.get(name, default)
    if not isinstance(value, bool):
        raise invalid_argument(f"参数 {name} 必须是布尔值")
    return value


def _string(source: Mapping[str, Any], name: str, *, default: str = "") -> str:
    value = source.get(name, default)
    if not isinstance(value, str):
        raise invalid_argument(f"参数 {name} 必须是字符串")
    return value.strip()


_TEXT_KEYS = frozenset(
    {
        "content",
        "font_path",
        "font_family",
        "font_size",
        "color",
        "bold",
        "italic",
        "letter_spacing",
        "line_height",
        "align",
        "stroke",
        "shadow",
        "outer_glow",
        "inner_shadow",
        "inner_glow",
        "bevel",
        "gradient",
    }
)
_TEXT_STROKE_KEYS = frozenset({"enabled", "color", "width", "opacity"})
_TEXT_SHADOW_KEYS = frozenset({"enabled", "color", "opacity", "angle", "distance", "size", "spread"})
_TEXT_GLOW_KEYS = frozenset({"enabled", "color", "opacity", "size", "spread"})
_TEXT_INNER_SHADOW_KEYS = frozenset({"enabled", "color", "opacity", "angle", "distance", "size"})
_TEXT_INNER_GLOW_KEYS = frozenset({"enabled", "color", "opacity", "size"})
_TEXT_BEVEL_KEYS = frozenset({"enabled", "depth", "size", "angle", "highlight_color", "shadow_color", "opacity"})
_TEXT_GRADIENT_KEYS = frozenset({"enabled", "color1", "color2", "angle", "opacity"})


def _effect_object(raw: Any, name: str, allowed: frozenset[str]) -> dict[str, Any] | None:
    if raw is None:
        return {}
    if not isinstance(raw, Mapping):
        raise invalid_argument(f"text.{name} 必须是 JSON 对象")
    unknown = sorted(set(raw) - allowed)
    if unknown:
        raise invalid_argument(f"text.{name} 不支持的参数：{', '.join(unknown)}")
    return dict(raw)


def _color(source: Mapping[str, Any], name: str, *, default: str) -> str:
    text = _string(source, name, default=default) or default
    try:
        parse_color(text)
    except ValueError as exc:
        raise invalid_argument(str(exc)) from exc
    return text


def parse_text(raw: Any) -> LayerText:
    """校验并解析文字图层参数与全部文字特效。"""
    if not isinstance(raw, Mapping):
        raise invalid_argument("文字图层缺少 text 对象")
    unknown = sorted(set(raw) - _TEXT_KEYS)
    if unknown:
        raise invalid_argument(f"text 不支持的参数：{', '.join(unknown)}")
    content = raw.get("content", "SkyKit")
    if not isinstance(content, str):
        raise invalid_argument("text.content 必须是字符串")
    content = content.replace("\r\n", "\n").replace("\r", "\n")
    if not content.strip():
        raise invalid_argument("文字图层内容不能为空")
    if len(content) > 1000:
        raise invalid_argument("文字图层内容不能超过 1000 个字符")
    font_path = _string(raw, "font_path", default="")
    if font_path:
        font_file = Path(font_path)
        if not font_file.is_file():
            raise invalid_argument(f"找不到字体文件：{font_path}")
        if font_file.suffix.lower() not in FONT_EXTENSIONS:
            raise invalid_argument("字体文件仅支持 TTF / OTF / TTC / OTC")
    align = _string(raw, "align", default="center") or "center"
    if align not in TEXT_ALIGNMENTS:
        raise invalid_argument(f"不支持的文字对齐方式：{align}")

    stroke_raw = _effect_object(raw.get("stroke"), "stroke", _TEXT_STROKE_KEYS)
    shadow_raw = _effect_object(raw.get("shadow"), "shadow", _TEXT_SHADOW_KEYS)
    glow_raw = _effect_object(raw.get("outer_glow"), "outer_glow", _TEXT_GLOW_KEYS)
    inner_shadow_raw = _effect_object(raw.get("inner_shadow"), "inner_shadow", _TEXT_INNER_SHADOW_KEYS)
    inner_glow_raw = _effect_object(raw.get("inner_glow"), "inner_glow", _TEXT_INNER_GLOW_KEYS)
    bevel_raw = _effect_object(raw.get("bevel"), "bevel", _TEXT_BEVEL_KEYS)
    gradient_raw = _effect_object(raw.get("gradient"), "gradient", _TEXT_GRADIENT_KEYS)

    return LayerText(
        content=content,
        font_path=font_path,
        font_family=_string(raw, "font_family", default=""),
        font_size=_number(raw, "font_size", default=72.0, minimum=8.0, maximum=512.0),
        color=_color(raw, "color", default="#FFFFFF"),
        bold=_boolean(raw, "bold", default=False),
        italic=_boolean(raw, "italic", default=False),
        letter_spacing=_number(raw, "letter_spacing", default=0.0, minimum=-50.0, maximum=200.0),
        line_height=_number(raw, "line_height", default=1.2, minimum=0.5, maximum=5.0),
        align=align,
        stroke=TextStroke(
            enabled=_boolean(stroke_raw, "enabled", default=False),
            color=_color(stroke_raw, "color", default="#000000"),
            width=_number(stroke_raw, "width", default=4.0, minimum=0.0, maximum=64.0),
            opacity=_number(stroke_raw, "opacity", default=1.0, minimum=0.0, maximum=1.0),
        ),
        shadow=TextShadow(
            enabled=_boolean(shadow_raw, "enabled", default=False),
            color=_color(shadow_raw, "color", default="#000000"),
            opacity=_number(shadow_raw, "opacity", default=0.75, minimum=0.0, maximum=1.0),
            angle=_number(shadow_raw, "angle", default=120.0),
            distance=_number(shadow_raw, "distance", default=8.0, minimum=0.0, maximum=200.0),
            size=_number(shadow_raw, "size", default=8.0, minimum=0.0, maximum=64.0),
            spread=_number(shadow_raw, "spread", default=0.0, minimum=0.0, maximum=32.0),
        ),
        outer_glow=TextGlow(
            enabled=_boolean(glow_raw, "enabled", default=False),
            color=_color(glow_raw, "color", default="#FFFFFF"),
            opacity=_number(glow_raw, "opacity", default=0.75, minimum=0.0, maximum=1.0),
            size=_number(glow_raw, "size", default=10.0, minimum=0.0, maximum=64.0),
            spread=_number(glow_raw, "spread", default=0.0, minimum=0.0, maximum=32.0),
        ),
        inner_shadow=TextInnerShadow(
            enabled=_boolean(inner_shadow_raw, "enabled", default=False),
            color=_color(inner_shadow_raw, "color", default="#000000"),
            opacity=_number(inner_shadow_raw, "opacity", default=0.6, minimum=0.0, maximum=1.0),
            angle=_number(inner_shadow_raw, "angle", default=120.0),
            distance=_number(inner_shadow_raw, "distance", default=4.0, minimum=0.0, maximum=100.0),
            size=_number(inner_shadow_raw, "size", default=4.0, minimum=0.0, maximum=32.0),
        ),
        inner_glow=TextInnerGlow(
            enabled=_boolean(inner_glow_raw, "enabled", default=False),
            color=_color(inner_glow_raw, "color", default="#FFFFFF"),
            opacity=_number(inner_glow_raw, "opacity", default=0.6, minimum=0.0, maximum=1.0),
            size=_number(inner_glow_raw, "size", default=6.0, minimum=0.0, maximum=32.0),
        ),
        bevel=TextBevel(
            enabled=_boolean(bevel_raw, "enabled", default=False),
            depth=_number(bevel_raw, "depth", default=50.0, minimum=0.0, maximum=100.0),
            size=_number(bevel_raw, "size", default=4.0, minimum=0.0, maximum=32.0),
            angle=_number(bevel_raw, "angle", default=120.0),
            highlight_color=_color(bevel_raw, "highlight_color", default="#FFFFFF"),
            shadow_color=_color(bevel_raw, "shadow_color", default="#000000"),
            opacity=_number(bevel_raw, "opacity", default=0.65, minimum=0.0, maximum=1.0),
        ),
        gradient=TextGradient(
            enabled=_boolean(gradient_raw, "enabled", default=False),
            color1=_color(gradient_raw, "color1", default="#FFFFFF"),
            color2=_color(gradient_raw, "color2", default="#3B82F6"),
            angle=_number(gradient_raw, "angle", default=90.0),
            opacity=_number(gradient_raw, "opacity", default=1.0, minimum=0.0, maximum=1.0),
        ),
    )


def parse_edge(raw: Any) -> LayerEdge:
    """校验并解析图层边缘参数对象。"""
    if raw is None:
        return LayerEdge()
    if not isinstance(raw, Mapping):
        raise invalid_argument("edge 必须是 JSON 对象")
    unknown = sorted(set(raw) - _EDGE_KEYS)
    if unknown:
        raise invalid_argument(f"edge 不支持的参数：{', '.join(unknown)}")
    stroke_px = _number(raw, "stroke_px", default=0.0, minimum=0.0, maximum=STROKE_MAX_PX)
    erode_px = _number(raw, "erode_px", default=0.0, minimum=0.0, maximum=ERODE_MAX_PX)
    blur_px = _number(raw, "blur_px", default=0.0, minimum=0.0, maximum=BLUR_MAX_PX)
    darken = _number(raw, "darken", default=0.0, minimum=0.0, maximum=1.0)
    stroke_color = _string(raw, "stroke_color", default="#000000") or "#000000"
    try:
        parse_color(stroke_color)
    except ValueError as error:
        raise invalid_argument(str(error)) from error
    return LayerEdge(
        stroke_px=stroke_px,
        stroke_color=stroke_color,
        erode_px=erode_px,
        blur_px=blur_px,
        decontaminate=_boolean(raw, "decontaminate", default=True),
        darken=darken,
    )


def parse_layer_spec(raw: Any) -> LayerSpec:
    """校验并解析单个图层对象。"""
    if not isinstance(raw, Mapping):
        raise invalid_argument("layers 中的每一项都必须是 JSON 对象")
    unknown = sorted(set(raw) - _LAYER_KEYS)
    if unknown:
        raise invalid_argument(f"图层不支持参数：{', '.join(unknown)}")
    path = _string(raw, "path", default="")
    kind = _string(raw, "kind", default="image") or "image"
    if kind not in LAYER_KINDS:
        raise invalid_argument(f"不支持的图层类型：{kind}", allowed=list(LAYER_KINDS))
    text: LayerText | None = None
    if kind == "image":
        if not path:
            raise invalid_argument("图层缺少必填参数：path")
    elif raw.get("text") is not None:
        text = parse_text(raw.get("text"))
    else:
        raise invalid_argument("文字图层缺少必填参数：text")
    blend = _string(raw, "blend", default="normal") or "normal"
    if blend not in BLEND_MODES:
        raise invalid_argument(f"不支持的混合模式：{blend}", allowed=list(BLEND_MODES))
    return LayerSpec(
        path=path if kind == "image" else "",
        kind=kind,
        text=text,
        name=_string(raw, "name"),
        visible=_boolean(raw, "visible", default=True),
        opacity=_number(raw, "opacity", default=1.0, minimum=0.0, maximum=1.0),
        blend=blend,
        lon=_number(raw, "lon", default=180.0),
        lat=_number(raw, "lat", default=0.0, minimum=-90.0, maximum=90.0),
        width_deg=_number(raw, "width_deg", default=90.0, minimum=1.0, maximum=360.0),
        rotation=_number(raw, "rotation", default=0.0),
        flip_h=_boolean(raw, "flip_h", default=False),
        flip_v=_boolean(raw, "flip_v", default=False),
        edge=parse_edge(raw.get("edge")),
    )


def parse_layers(raw_layers: Any) -> tuple[LayerSpec, ...]:
    """校验图层数组（最多 ``MAX_LAYERS`` 个）。"""
    if raw_layers is None:
        return ()
    if not isinstance(raw_layers, Sequence) or isinstance(raw_layers, (str, bytes)):
        raise invalid_argument("layers 必须是 JSON 数组")
    if len(raw_layers) > MAX_LAYERS:
        raise invalid_argument(f"图层数量不能超过 {MAX_LAYERS} 个")
    specs = tuple(parse_layer_spec(item) for item in raw_layers)
    for spec in specs:
        if spec.kind == "image" and not Path(spec.path).is_file():
            raise invalid_argument(f"找不到图层图片：{spec.path}")
    return specs


def _file_stamp(path: Path) -> dict[str, Any]:
    stat = path.stat()
    return {"path": str(path.resolve()), "mtime_ns": stat.st_mtime_ns, "size": stat.st_size}


def _text_stamp(text: LayerText) -> dict[str, Any]:
    """规范化文字参数用于确定性哈希。"""
    return {
        "content": text.content,
        "font": _file_stamp(Path(text.font_path)) if text.font_path else None,
        "font_family": text.font_family,
        "font_size": round(text.font_size, 3),
        "color": text.color.upper(),
        "bold": text.bold,
        "italic": text.italic,
        "letter_spacing": round(text.letter_spacing, 3),
        "line_height": round(text.line_height, 3),
        "align": text.align,
        "stroke": vars(text.stroke),
        "shadow": vars(text.shadow),
        "outer_glow": vars(text.outer_glow),
        "inner_shadow": vars(text.inner_shadow),
        "inner_glow": vars(text.inner_glow),
        "bevel": vars(text.bevel),
        "gradient": vars(text.gradient),
    }


def _token(base: Path, specs: Sequence[LayerSpec], space: str) -> str:
    """按底图与所有图层的内容标识计算确定性短哈希。"""
    payload = {
        "base": _file_stamp(base),
        "space": space,
        "layers": [
            {
                "kind": spec.kind,
                **(
                    {"text": _text_stamp(spec.text)}
                    if spec.kind == "text" and spec.text is not None
                    else {"file": _file_stamp(Path(spec.path))}
                ),
                "name": spec.name,
                "visible": spec.visible,
                "opacity": round(spec.opacity, 4),
                "blend": spec.blend,
                "lon": round(spec.lon if space == "sheet" else spec.lon % 360.0, 3),
                "lat": round(spec.lat, 3),
                "width_deg": round(spec.width_deg, 3),
                "rotation": round(spec.rotation % 360.0, 3),
                "flip_h": spec.flip_h,
                "flip_v": spec.flip_v,
                "edge": {
                    "stroke_px": spec.edge.stroke_px,
                    "stroke_color": spec.edge.stroke_color.upper(),
                    "erode_px": spec.edge.erode_px,
                    "blur_px": spec.edge.blur_px,
                    "decontaminate": spec.edge.decontaminate,
                    "darken": spec.edge.darken,
                },
            }
            for spec in specs
        ],
    }
    encoded = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha1(encoded).hexdigest()[:12]


def _prune(directory: Path) -> None:
    """只保留最近的 KEEP_FILES 个合成结果，避免工作目录堆积。"""
    files = sorted(directory.glob("composed-*.png"), key=lambda p: p.stat().st_mtime, reverse=True)
    for stale in files[KEEP_FILES:]:
        try:
            stale.unlink()
        except OSError:
            pass


def compose_layers(
    base_path: str,
    output_dir: str,
    layers: Any,
    *,
    progress: Callable[[int, str], None] | None = None,
) -> ComposeLayersResult:
    """把 ``layers`` 合成到 ``base_path`` 并写出 PNG。

    ``base_path`` 必须是 2:1 全景图或 3:2 六面图整图（3 列 × 2 行）；前者按经度
    环绕合成，后者按整图线性映射、越界裁剪。
    输出位于 ``<output_dir>/layers/composed-<12位哈希>.png``，输入相同则复用同一文件。
    """
    if not str(output_dir).strip():
        raise invalid_argument("输出目录不能为空")
    base_file = Path(base_path)
    if not base_file.is_file():
        raise invalid_argument(f"找不到底图：{base_path}")
    specs = parse_layers(layers)

    try:
        loaded = load_image(base_path)
        detection = detect_image(loaded)
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc) from exc
    ratio = loaded.width / max(1, loaded.height)
    if detection.kind == ImageKind.EQUIRECTANGULAR:
        space = "equirect"
    elif abs(ratio - 1.5) <= 0.075:
        space = "sheet"
    else:
        raise invalid_argument("图层合成仅支持 360° 全景图（2:1）或六面图整图（3:2）")

    out_dir = Path(output_dir) / "layers"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"composed-{_token(base_file, specs, space)}.png"

    if not out_path.is_file():
        if progress:
            progress(10, "正在读取底图")
        try:
            compose = compose_equirect_layers if space == "equirect" else compose_sheet_layers
            composed = compose(
                loaded.image,
                specs,
                progress=(
                    (lambda fraction, message: progress(int(15 + fraction * 70), message))
                    if progress
                    else None
                ),
            )
            if progress:
                progress(90, "正在写入结果")
            save_png(composed, out_path)
        except TaskCancelled:
            raise
        except BackendError:
            raise
        except FileNotFoundError as exc:
            raise invalid_argument(str(exc)) from exc
        except (ValueError, OSError) as exc:
            raise invalid_argument(str(exc)) from exc
        except Exception as exc:  # noqa: BLE001
            raise translate_image_error(exc) from exc

    _prune(out_dir)
    if progress:
        progress(100, "图层合成完成")
    width, height = loaded.width, loaded.height
    return ComposeLayersResult(
        path=str(out_path),
        base=str(base_file),
        width=width,
        height=height,
        layer_count=len(specs),
        bytes=out_path.stat().st_size,
    )


__all__ = [
    "KEEP_FILES",
    "compose_layers",
    "parse_edge",
    "parse_layer_spec",
    "parse_layers",
]
