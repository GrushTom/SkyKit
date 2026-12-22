"""文字图层渲染：把纯文字（含 PS 风格图层样式）渲染为带 alpha 的像素图。

文字图层与图片图层共用后续的角度定位、缩放、旋转、混合与不透明度流程，
本模块只负责把 ``LayerText`` 渲染成一张 RGBA 图（已包含字体、排版与特效）。

支持的文字特效（对应 Photoshop 文字图层「图层样式」）：
内描边、投影、外发光、内阴影、内发光、斜面和浮雕、渐变叠加。
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TEXT_ALIGNMENTS: tuple[str, ...] = ("left", "center", "right")
FONT_EXTENSIONS: tuple[str, ...] = (".ttf", ".otf", ".ttc", ".otc")

#: 文字渲染的超采样倍率（最终下采样输出，保证边缘平滑）。
_SUPERSAMPLE = 2

_HEX_RE = re.compile(r"^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")


@dataclass(frozen=True)
class TextStroke:
    enabled: bool = False
    color: str = "#000000"
    width: float = 4.0
    opacity: float = 1.0


@dataclass(frozen=True)
class TextShadow:
    enabled: bool = False
    color: str = "#000000"
    opacity: float = 0.75
    angle: float = 120.0
    distance: float = 8.0
    size: float = 8.0
    spread: float = 0.0


@dataclass(frozen=True)
class TextGlow:
    enabled: bool = False
    color: str = "#FFFFFF"
    opacity: float = 0.75
    size: float = 10.0
    spread: float = 0.0


@dataclass(frozen=True)
class TextInnerShadow:
    enabled: bool = False
    color: str = "#000000"
    opacity: float = 0.6
    angle: float = 120.0
    distance: float = 4.0
    size: float = 4.0


@dataclass(frozen=True)
class TextInnerGlow:
    enabled: bool = False
    color: str = "#FFFFFF"
    opacity: float = 0.6
    size: float = 6.0


@dataclass(frozen=True)
class TextBevel:
    enabled: bool = False
    depth: float = 50.0
    size: float = 4.0
    angle: float = 120.0
    highlight_color: str = "#FFFFFF"
    shadow_color: str = "#000000"
    opacity: float = 0.65


@dataclass(frozen=True)
class TextGradient:
    enabled: bool = False
    color1: str = "#FFFFFF"
    color2: str = "#3B82F6"
    angle: float = 90.0
    opacity: float = 1.0


@dataclass(frozen=True)
class LayerText:
    """文字图层内容与图层样式参数。"""

    content: str = "SkyKit"
    font_path: str = ""
    font_family: str = ""
    font_size: float = 72.0
    color: str = "#FFFFFF"
    bold: bool = False
    italic: bool = False
    letter_spacing: float = 0.0
    line_height: float = 1.2
    align: str = "center"
    stroke: TextStroke = field(default_factory=TextStroke)
    shadow: TextShadow = field(default_factory=TextShadow)
    outer_glow: TextGlow = field(default_factory=TextGlow)
    inner_shadow: TextInnerShadow = field(default_factory=TextInnerShadow)
    inner_glow: TextInnerGlow = field(default_factory=TextInnerGlow)
    bevel: TextBevel = field(default_factory=TextBevel)
    gradient: TextGradient = field(default_factory=TextGradient)


def _parse_rgb(text: str) -> Tuple[int, int, int]:
    match = _HEX_RE.match(str(text).strip())
    if not match:
        raise ValueError(f"无效颜色：{text}")
    digits = match.group(1)
    if len(digits) == 3:
        digits = "".join(ch * 2 for ch in digits)
    return tuple(int(digits[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def _shift_float(array: np.ndarray, dy: int, dx: int) -> np.ndarray:
    out = np.zeros_like(array)
    height, width = array.shape[:2]
    src_y0, src_y1 = max(0, dy), height + min(0, dy)
    src_x0, src_x1 = max(0, dx), width + min(0, dx)
    dst_y0, dst_y1 = max(0, -dy), height + min(0, -dy)
    dst_x0, dst_x1 = max(0, -dx), width + min(0, -dx)
    if src_y1 > src_y0 and src_x1 > src_x0:
        out[dst_y0:dst_y1, dst_x0:dst_x1] = array[src_y0:src_y1, src_x0:src_x1]
    return out


def _over(dst: np.ndarray, src: np.ndarray) -> np.ndarray:
    src_a = src[..., 3:4]
    dst_a = dst[..., 3:4]
    out_a = src_a + dst_a * (1.0 - src_a)
    safe = np.maximum(out_a, 1e-6)
    rgb = (src[..., :3] * src_a + dst[..., :3] * dst_a * (1.0 - src_a)) / safe
    return np.concatenate([rgb, out_a], axis=2)


def _solid(
    height: int,
    width: int,
    color: str,
    alpha: np.ndarray,
    *,
    offset: tuple[int, int] = (0, 0),
) -> np.ndarray:
    layer = np.zeros((height, width, 4), dtype=np.float32)
    rgb = np.asarray(_parse_rgb(color), dtype=np.float32) / 255.0
    layer[..., 0:3] = rgb
    layer[..., 3] = alpha
    if offset != (0, 0):
        for channel in range(4):
            layer[..., channel] = _shift_float(layer[..., channel], offset[1], offset[0])
    return layer


def _mask_alpha(mask: Image.Image, opacity: float) -> np.ndarray:
    return np.asarray(mask, dtype=np.float32) / 255.0 * float(np.clip(opacity, 0.0, 1.0))


def _blur_mask(mask: Image.Image, radius: float) -> Image.Image:
    if radius <= 0.05:
        return mask
    return mask.filter(ImageFilter.GaussianBlur(radius=radius))


def _font_for(text: LayerText, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if text.font_path:
        path = Path(text.font_path)
        if not path.is_file():
            raise FileNotFoundError(f"找不到字体文件：{text.font_path}")
        try:
            return ImageFont.truetype(str(path), size)
        except OSError as exc:
            raise ValueError(f"无法读取字体文件：{text.font_path}") from exc
    try:
        return ImageFont.load_default(size=size)  # Pillow ≥ 10.1
    except TypeError:
        return ImageFont.load_default()


def _line_width(font: ImageFont.FreeTypeFont | ImageFont.ImageFont, line: str, spacing: float) -> float:
    if not line:
        return 0.0
    if abs(spacing) < 0.01:
        return float(font.getlength(line))
    return float(sum(font.getlength(ch) for ch in line) + spacing * max(0, len(line) - 1))


def _draw_line(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    line: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    spacing: float,
    *,
    stroke_width: int = 0,
) -> None:
    if abs(spacing) < 0.01:
        draw.text(
            (x, y),
            line,
            font=font,
            fill=255,
            stroke_width=stroke_width,
            stroke_fill=255,
        )
        return
    cursor = x
    for ch in line:
        draw.text(
            (cursor, y),
            ch,
            font=font,
            fill=255,
            stroke_width=stroke_width,
            stroke_fill=255,
        )
        cursor += float(font.getlength(ch)) + spacing


def _shear_mask(mask: Image.Image, shear: float, center_y: float) -> Image.Image:
    """绕指定水平轴做斜切，用于模拟斜体（与前端 Canvas 的 italic 合成字形一致）。"""
    shifted = mask.transform(
        mask.size,
        Image.AFFINE,
        (1.0, -shear, shear * center_y, 0.0, 1.0, 0.0),
        resample=Image.BICUBIC,
    )
    return shifted


def _render_mask(
    width: int,
    height: int,
    text: LayerText,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    lines: Sequence[Tuple[str, float]],
    *,
    extra_stroke: int = 0,
) -> Image.Image:
    ascent, descent = font.getmetrics()
    line_height = max(1.0, (ascent + descent) * float(text.line_height))
    total_width = max((item[1] for item in lines), default=0.0)
    pad = (width - total_width) / 2.0
    # 竖向居中：内容总高度与画布高度的差值
    content_height = line_height * len(lines)
    top = (height - content_height) / 2.0
    mask = Image.new("L", (width, height), 0)
    shear = 0.21 if text.italic else 0.0
    for index, (line, line_w) in enumerate(lines):
        if text.align == "left":
            x = pad
        elif text.align == "right":
            x = pad + total_width - line_w
        else:
            x = pad + (total_width - line_w) / 2.0
        y = top + index * line_height
        line_mask = Image.new("L", (width, height), 0)
        draw = ImageDraw.Draw(line_mask)
        _draw_line(
            draw,
            x,
            y,
            line,
            font,
            float(text.letter_spacing) * _SUPERSAMPLE,
            stroke_width=extra_stroke,
        )
        if shear:
            line_mask = _shear_mask(line_mask, shear, y - line_height / 2.0)
        mask = Image.fromarray(
            np.maximum(np.asarray(mask), np.asarray(line_mask)),
            "L",
        )
    return mask


def _bezier_gradient(height: int, width: int, color1: str, color2: str, angle: float) -> np.ndarray:
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    rad = math.radians(float(angle))
    projection = xx * math.cos(rad) + yy * math.sin(rad)
    lo, hi = float(projection.min()), float(projection.max())
    t = (projection - lo) / max(1e-6, (hi - lo))
    c1 = np.asarray(_parse_rgb(color1), dtype=np.float32) / 255.0
    c2 = np.asarray(_parse_rgb(color2), dtype=np.float32) / 255.0
    return c1[None, None, :] * (1.0 - t[..., None]) + c2[None, None, :] * t[..., None]


def render_text_layer(text: LayerText) -> Image.Image:
    """按 ``LayerText`` 渲染带图层样式的文字 RGBA 图像。"""
    content = str(text.content).replace("\r\n", "\n").replace("\r", "\n")
    if not content.strip():
        raise ValueError("文字图层内容不能为空")

    scale = _SUPERSAMPLE
    font_size = max(4, int(round(float(text.font_size) * scale)))
    font = _font_for(text, font_size)
    spacing = float(text.letter_spacing) * scale
    raw_lines = content.split("\n")
    lines: list[Tuple[str, float]] = [(line, _line_width(font, line, spacing)) for line in raw_lines]
    text_width = max((w for _, w in lines), default=0.0)
    ascent, descent = font.getmetrics()
    line_height = max(1.0, (ascent + descent) * float(text.line_height))
    text_height = line_height * len(lines)

    pad = 8.0 * scale
    width_pad = pad + (font_size * 0.22 if text.italic else 0.0)
    if text.stroke.enabled:
        pad += max(0.0, float(text.stroke.width)) * scale
    if text.shadow.enabled:
        pad += (abs(float(text.shadow.distance)) + max(0.0, float(text.shadow.size)) * 2.0 + max(0.0, float(text.shadow.spread))) * scale
    if text.outer_glow.enabled:
        pad += (max(0.0, float(text.outer_glow.size)) * 2.0 + max(0.0, float(text.outer_glow.spread))) * scale
    if text.bevel.enabled:
        pad += (max(0.0, float(text.bevel.size)) * 2.0 + 2.0) * scale
    width_pad += pad - 8.0 * scale
    canvas_w = max(4, int(math.ceil(text_width + width_pad * 2.0)))
    canvas_h = max(4, int(math.ceil(text_height + pad * 2.0)))
    inner_w, inner_h = canvas_w, canvas_h
    canvas_w, canvas_h = inner_w, inner_h

    bold_px = max(1, int(round(float(text.font_size) * scale * 0.018))) if text.bold else 0
    fill_mask = _render_mask(canvas_w, canvas_h, text, font, lines, extra_stroke=bold_px)
    stroke_px = int(round(max(0.0, float(text.stroke.width)) * scale)) if text.stroke.enabled else 0
    union_mask = _render_mask(canvas_w, canvas_h, text, font, lines, extra_stroke=bold_px + stroke_px)
    fill_alpha = _mask_alpha(fill_mask, 1.0)
    mask_arr = _mask_alpha(union_mask, 1.0)
    out = np.zeros((canvas_h, canvas_w, 4), dtype=np.float32)

    # 1) 投影
    if text.shadow.enabled:
        spread_px = int(round(max(0.0, float(text.shadow.spread)) * scale))
        shadow_mask = _render_mask(canvas_w, canvas_h, text, font, lines, extra_stroke=bold_px + stroke_px + spread_px)
        shadow_mask = _blur_mask(shadow_mask, max(0.0, float(text.shadow.size)) * scale / 2.0)
        angle = math.radians(float(text.shadow.angle))
        dx = int(round(-math.cos(angle) * float(text.shadow.distance) * scale))
        dy = int(round(math.sin(angle) * float(text.shadow.distance) * scale))
        out = _over(
            out,
            _solid(canvas_h, canvas_w, text.shadow.color, _mask_alpha(shadow_mask, text.shadow.opacity), offset=(dx, dy)),
        )

    # 2) 外发光
    if text.outer_glow.enabled:
        spread_px = int(round(max(0.0, float(text.outer_glow.spread)) * scale))
        glow_mask = _render_mask(canvas_w, canvas_h, text, font, lines, extra_stroke=bold_px + stroke_px + spread_px)
        glow_mask = _blur_mask(glow_mask, max(0.0, float(text.outer_glow.size)) * scale / 2.0)
        out = _over(
            out,
            _solid(canvas_h, canvas_w, text.outer_glow.color, _mask_alpha(glow_mask, text.outer_glow.opacity)),
        )

    # 3) 描边（在填充之下）
    if text.stroke.enabled and stroke_px > 0:
        out = _over(
            out,
            _solid(canvas_h, canvas_w, text.stroke.color, _mask_alpha(union_mask, text.stroke.opacity)),
        )

    # 4) 填充 / 渐变叠加
    if text.gradient.enabled:
        grad = _bezier_gradient(canvas_h, canvas_w, text.gradient.color1, text.gradient.color2, text.gradient.angle)
        alpha = _mask_alpha(fill_mask, text.gradient.opacity)[..., None]
        layer = np.zeros((canvas_h, canvas_w, 4), dtype=np.float32)
        layer[..., 0:3] = grad
        layer[..., 3] = alpha[..., 0]
        out = _over(out, layer)
        # 渐变关闭透明度时仍以 text.color 铺底（PS 渐变叠加下文字颜色仍存在）
        if float(text.gradient.opacity) < 0.999:
            out = _over(out, _solid(canvas_h, canvas_w, text.color, fill_alpha))
    else:
        out = _over(out, _solid(canvas_h, canvas_w, text.color, fill_alpha))

    # 5) 内阴影
    if text.inner_shadow.enabled:
        angle = math.radians(float(text.inner_shadow.angle))
        dx = int(round(-math.cos(angle) * float(text.inner_shadow.distance) * scale))
        dy = int(round(math.sin(angle) * float(text.inner_shadow.distance) * scale))
        shifted = _shift_float(mask_arr, dy, dx)
        diff = np.clip(mask_arr - shifted, 0.0, 1.0)
        blur_img = _blur_mask(Image.fromarray((diff * 255).astype(np.uint8), "L"), max(0.0, float(text.inner_shadow.size)) * scale / 2.0)
        alpha = np.asarray(blur_img, dtype=np.float32) / 255.0 * mask_arr * float(np.clip(text.inner_shadow.opacity, 0, 1))
        color_layer = np.zeros((canvas_h, canvas_w, 4), dtype=np.float32)
        color_layer[..., 0:3] = np.asarray(_parse_rgb(text.inner_shadow.color), dtype=np.float32) / 255.0
        color_layer[..., 3] = alpha
        out = _over(out, color_layer)

    # 6) 内发光
    if text.inner_glow.enabled:
        inverse = np.clip(1.0 - mask_arr, 0.0, 1.0)
        inv_img = _blur_mask(
            Image.fromarray((inverse * 255).astype(np.uint8), "L"),
            max(0.0, float(text.inner_glow.size)) * scale / 2.0,
        )
        alpha = np.asarray(inv_img, dtype=np.float32) / 255.0 * fill_alpha * float(np.clip(text.inner_glow.opacity, 0, 1))
        color_layer = np.zeros((canvas_h, canvas_w, 4), dtype=np.float32)
        color_layer[..., 0:3] = np.asarray(_parse_rgb(text.inner_glow.color), dtype=np.float32) / 255.0
        color_layer[..., 3] = alpha
        out = _over(out, color_layer)

    # 7) 斜面和浮雕（用位移差近似高光/暗部）
    if text.bevel.enabled:
        depth = float(np.clip(text.bevel.depth, 0.0, 100.0)) / 100.0
        size_px = max(1, int(round(max(0.5, float(text.bevel.size)) * scale * 0.5)))
        angle = math.radians(float(text.bevel.angle))
        dx = int(round(-math.cos(angle) * size_px))
        dy = int(round(math.sin(angle) * size_px))
        hi = np.clip(mask_arr - _shift_float(mask_arr, dy, dx), 0.0, 1.0)
        lo = np.clip(mask_arr - _shift_float(mask_arr, -dy, -dx), 0.0, 1.0)
        radius = max(0.5, max(0.5, float(text.bevel.size)) * scale / 2.0)
        hi_blur = np.asarray(_blur_mask(Image.fromarray((hi * 255).astype(np.uint8), "L"), radius), dtype=np.float32) / 255.0
        lo_blur = np.asarray(_blur_mask(Image.fromarray((lo * 255).astype(np.uint8), "L"), radius), dtype=np.float32) / 255.0
        for color, mask_values in ((text.bevel.highlight_color, hi_blur), (text.bevel.shadow_color, lo_blur)):
            alpha = mask_values * fill_alpha * depth * float(np.clip(text.bevel.opacity, 0, 1))
            color_layer = np.zeros((canvas_h, canvas_w, 4), dtype=np.float32)
            color_layer[..., 0:3] = np.asarray(_parse_rgb(color), dtype=np.float32) / 255.0
            color_layer[..., 3] = alpha
            out = _over(out, color_layer)

    image = Image.fromarray(np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8), "RGBA")
    # 非 2x 超采样下采样，恢复平滑边缘
    final_size = (max(1, canvas_w // scale), max(1, canvas_h // scale))
    if final_size != image.size:
        image = image.resize(final_size, Image.LANCZOS)
    return image


__all__ = [
    "FONT_EXTENSIONS",
    "TEXT_ALIGNMENTS",
    "LayerText",
    "TextBevel",
    "TextGlow",
    "TextGradient",
    "TextInnerGlow",
    "TextInnerShadow",
    "TextShadow",
    "TextStroke",
    "render_text_layer",
]
