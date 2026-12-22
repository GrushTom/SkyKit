"""图层合成：把带 alpha 的元素图层合成到天空底图上。

支持两种画布底图：

- ``compose_equirect_layers``：2:1 等距柱状全景底图，横向按经度环绕；
- ``compose_sheet_layers``：3:2 六面图整图（3 列 × 2 行，每格为正方形面），
  横向不环绕，越界部分裁掉。

设计约束（见 issue #1 与实施计划）：

- 只在合成阶段处理图层，输出仍是一张平面图，之后继续沿用
  ``optifine_converter`` 的既有切面/导出流程，不改导出结构；
- 坐标统一沿用角度：``x`` 为经度（0–360°），``y`` 为纬度
  （90° 天顶 → −90° 天底），``width_deg`` 为图层宽度占整图宽度的角度比例；
- 图层边缘处理顺序固定：去白边 → 内描边 → 内缩/羽化 → 边缘加深；
- 混合模式仅支持 normal / multiply / screen / overlay。
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Sequence

import numpy as np
from PIL import Image, ImageFilter, ImageOps

from .text_layers import LayerText, render_text_layer

#: 允许的图层类型：image = 图片图层，text = 纯文字图层。
LAYER_KINDS: tuple[str, ...] = ("image", "text")

#: 允许的混合模式（顺序即前端下拉框顺序）。
BLEND_MODES: tuple[str, ...] = ("normal", "multiply", "screen", "overlay")

#: 单张底图最多允许的图层数量。
MAX_LAYERS = 12

#: 图层边缘处理的取值范围（与协议层校验保持一致）。
STROKE_MAX_PX = 16.0
ERODE_MAX_PX = 8.0
BLUR_MAX_PX = 12.0
#: 边缘加深使用的向内带宽度（像素）。
DARKEN_BAND_PX = 8

#: 全透明判定阈值与不透明判定阈值（0–255）。
_ALPHA_OPAQUE = 250
_ALPHA_SOLID = 128

#: 去白边时向内部颜色扩散的最大迭代次数（约等于扩散半径像素）。
_DECONTAMINATE_ITERATIONS = 24

_HEX_RE = re.compile(r"^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")

ProgressCallback = Callable[[float, str], None]


@dataclass(frozen=True)
class LayerEdge:
    """图层边缘处理参数。"""

    stroke_px: float = 0.0
    stroke_color: str = "#000000"
    erode_px: float = 0.0
    blur_px: float = 0.0
    decontaminate: bool = True
    darken: float = 0.0


@dataclass(frozen=True)
class LayerSpec:
    """一个元素图层的完整描述（坐标均为等距柱状角度）。"""

    path: str = ""
    kind: str = "image"
    text: LayerText | None = None
    name: str = ""
    visible: bool = True
    opacity: float = 1.0
    blend: str = "normal"
    lon: float = 180.0
    lat: float = 0.0
    width_deg: float = 90.0
    rotation: float = 0.0
    flip_h: bool = False
    flip_v: bool = False
    edge: LayerEdge = field(default_factory=LayerEdge)


def parse_color(text: str) -> tuple[int, int, int]:
    """把 ``#RRGGBB`` / ``RRGGBB`` / ``#RGB`` 解析为 (r, g, b)。"""
    match = _HEX_RE.match(str(text).strip())
    if not match:
        raise ValueError(f"无效颜色：{text}")
    digits = match.group(1)
    if len(digits) == 3:
        digits = "".join(ch * 2 for ch in digits)
    return tuple(int(digits[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


# --------------------------------------------------------------------------- #
# numpy 工具
# --------------------------------------------------------------------------- #
def _shift(array: np.ndarray, dy: int, dx: int) -> np.ndarray:
    """平移数组（不环绕，越界补 0）。"""
    out = np.zeros_like(array)
    height, width = array.shape[:2]
    src_y0, src_y1 = max(0, dy), height + min(0, dy)
    src_x0, src_x1 = max(0, dx), width + min(0, dx)
    dst_y0, dst_y1 = max(0, -dy), height + min(0, -dy)
    dst_x0, dst_x1 = max(0, -dx), width + min(0, -dx)
    if src_y1 > src_y0 and src_x1 > src_x0:
        out[dst_y0:dst_y1, dst_x0:dst_x1] = array[src_y0:src_y1, src_x0:src_x1]
    return out


_NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))


# --------------------------------------------------------------------------- #
# 边缘处理
# --------------------------------------------------------------------------- #
def _decontaminate(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """去白边：用邻近不透明像素的颜色替换半透明边缘的 RGB。

    贴纸/抠图素材的半透明边缘常残留白色或黑色底，直接合成会在边缘出现亮边；
    这里只改 RGB，不改 alpha，从完全不透明的像素向内逐圈扩散颜色。
    """
    opaque = alpha >= _ALPHA_OPAQUE
    if not opaque.any() or opaque.all():
        return rgb
    known = opaque.copy()
    colors = rgb.astype(np.float32)
    out = colors.copy()
    for _ in range(_DECONTAMINATE_ITERATIONS):
        if known.all():
            break
        acc = np.zeros_like(colors)
        cnt = np.zeros(alpha.shape, dtype=np.float32)
        for dy, dx in _NEIGHBORS:
            neighbor_known = _shift(known, dy, dx)
            neighbor_colors = _shift(colors, dy, dx)
            acc += neighbor_colors * neighbor_known[..., None]
            cnt += neighbor_known
        fill = (~known) & (cnt > 0)
        if not fill.any():
            break
        out[fill] = acc[fill] / cnt[fill][:, None]
        colors = out
        known = known | fill
    out[opaque] = rgb[opaque]
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def _erode_binary(mask: Image.Image, radius: int) -> Image.Image:
    """对二值蒙版做 radius 像素的腐蚀（逐次 3×3 最小值滤波）。"""
    result = mask
    for _ in range(max(0, int(radius))):
        result = result.filter(ImageFilter.MinFilter(3))
    return result


def apply_edge(rgba: Image.Image, edge: LayerEdge) -> Image.Image:
    """按参数处理图层边缘：去白边 → 内描边 → 内缩/羽化 → 边缘加深。"""
    arr = np.asarray(rgba.convert("RGBA"), dtype=np.uint8).copy()
    rgb = arr[..., :3]
    alpha = arr[..., 3]

    if edge.decontaminate:
        rgb = _decontaminate(rgb, alpha)

    stroke_px = int(round(max(0.0, min(STROKE_MAX_PX, float(edge.stroke_px)))))
    if stroke_px > 0:
        solid = Image.fromarray((alpha >= _ALPHA_SOLID).astype(np.uint8) * 255, "L")
        eroded = _erode_binary(solid, stroke_px)
        ring = (np.asarray(solid) > 0) & (np.asarray(eroded) == 0)
        if ring.any():
            rgb[ring] = np.asarray(parse_color(edge.stroke_color), dtype=np.uint8)

    erode_px = int(round(max(0.0, min(ERODE_MAX_PX, float(edge.erode_px)))))
    if erode_px > 0:
        alpha_img = Image.fromarray(alpha, "L").filter(ImageFilter.MinFilter(2 * erode_px + 1))
        alpha = np.asarray(alpha_img, dtype=np.uint8)

    blur_px = float(max(0.0, min(BLUR_MAX_PX, float(edge.blur_px))))
    if blur_px > 0:
        blurred = (
            Image.fromarray(np.dstack([rgb, alpha]), "RGBA")
            .filter(ImageFilter.GaussianBlur(radius=blur_px))
        )
        arr2 = np.asarray(blurred, dtype=np.uint8)
        rgb = arr2[..., :3].copy()
        alpha = arr2[..., 3].copy()

    darken = float(np.clip(edge.darken, 0.0, 1.0))
    if darken > 0:
        mask = Image.fromarray((alpha > 0).astype(np.uint8) * 255, "L")
        inner = _erode_binary(mask, DARKEN_BAND_PX)
        band = (np.asarray(mask) > 0) & (np.asarray(inner) == 0)
        if band.any():
            factor = 1.0 - 0.5 * darken
            rgb = rgb.copy()
            rgb[band] = np.clip(np.rint(rgb[band].astype(np.float32) * factor), 0, 255).astype(np.uint8)

    return Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8), "RGBA")


# --------------------------------------------------------------------------- #
# 混合与合成
# --------------------------------------------------------------------------- #
def _blend_pixels(base: np.ndarray, top: np.ndarray, mode: str) -> np.ndarray:
    """对 0–1 浮点 RGB 数组应用混合模式（不含 alpha 加权）。"""
    if mode == "normal":
        return top
    if mode == "multiply":
        return base * top
    if mode == "screen":
        return 1.0 - (1.0 - base) * (1.0 - top)
    if mode == "overlay":
        return np.where(base <= 0.5, 2.0 * base * top, 1.0 - 2.0 * (1.0 - base) * (1.0 - top))
    raise ValueError(f"不支持的混合模式：{mode}")


def _load_layer(path: str) -> Image.Image:
    target = Path(path)
    if not target.is_file():
        raise FileNotFoundError(f"找不到图层图片：{path}")
    with Image.open(target) as handle:
        handle.load()
        oriented = ImageOps.exif_transpose(handle)
        return oriented.convert("RGBA")


def _layer_label(spec: LayerSpec) -> str:
    if spec.name:
        return spec.name
    if spec.kind == "text" and spec.text is not None:
        return spec.text.content.replace("\n", " ")[:16]
    return Path(spec.path).name


def _render_layer(spec: LayerSpec) -> Image.Image:
    """读取图层（图片或文字）→ 翻转 → 边缘处理 → 缩放到目标角宽度 → 旋转。"""
    if spec.kind == "text":
        if spec.text is None:
            raise ValueError("文字图层缺少 text 参数")
        image = render_text_layer(spec.text)
        if spec.flip_h:
            image = ImageOps.mirror(image)
        if spec.flip_v:
            image = ImageOps.flip(image)
        return image
    image = _load_layer(spec.path)
    if spec.flip_h:
        image = ImageOps.mirror(image)
    if spec.flip_v:
        image = ImageOps.flip(image)
    image = apply_edge(image, spec.edge)
    return image


def _compose_layers(
    base: Image.Image,
    layers: Sequence[LayerSpec],
    *,
    aspect: float,
    wrap: bool,
    aspect_tolerance: float,
    label: str,
    progress: ProgressCallback | None = None,
) -> Image.Image:
    canvas = base.convert("RGB")
    width, height = canvas.size
    if height <= 0 or abs(width / height - aspect) > aspect_tolerance:
        raise ValueError(f"图层合成仅支持 {label}")
    if len(layers) > MAX_LAYERS:
        raise ValueError(f"图层数量不能超过 {MAX_LAYERS} 个")

    total = max(1, len(layers))
    for index, spec in enumerate(layers):
        if not spec.visible:
            continue
        if spec.kind not in LAYER_KINDS:
            raise ValueError(f"不支持的图层类型：{spec.kind}")
        if spec.blend not in BLEND_MODES:
            raise ValueError(f"不支持的混合模式：{spec.blend}")
        if progress:
            progress(
                0.05 + 0.9 * index / total,
                f"正在合成图层 {index + 1}/{len(layers)}：{_layer_label(spec)}",
            )
        image = _render_layer(spec)
        target_w = max(1, int(round(width * float(spec.width_deg) / 360.0)))
        target_h = max(1, int(round(target_w * image.height / image.width)))
        if (target_w, target_h) != image.size:
            image = image.resize((target_w, target_h), Image.LANCZOS)
        rotation = float(spec.rotation) % 360.0
        if abs(rotation) > 0.01:
            image = image.rotate(-rotation, resample=Image.BICUBIC, expand=True)

        # 图层中心像素坐标：全景模式经度环绕，整图模式按 0–360° 线性映射并裁掉越界
        if wrap:
            center_x = ((float(spec.lon) % 360.0) / 360.0) * width
        else:
            center_x = (float(np.clip(spec.lon, 0.0, 360.0)) / 360.0) * width
        center_y = ((90.0 - float(np.clip(spec.lat, -90.0, 90.0))) / 180.0) * height
        left = center_x - image.width / 2.0
        top = center_y - image.height / 2.0

        overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        for shift in ((-width, 0, width) if wrap else (0,)):
            overlay.paste(image, (int(round(left + shift)), int(round(top))), image)
        bbox = overlay.getchannel("A").getbbox()
        if bbox is None:
            continue

        base_crop = np.asarray(canvas.crop(bbox), dtype=np.float32) / 255.0
        over_crop = np.asarray(overlay.crop(bbox), dtype=np.float32) / 255.0
        alpha = over_crop[..., 3:4] * float(np.clip(spec.opacity, 0.0, 1.0))
        blended = _blend_pixels(base_crop, over_crop[..., :3], spec.blend)
        out = base_crop * (1.0 - alpha) + blended * alpha
        canvas.paste(
            Image.fromarray(np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8), "RGB"),
            bbox[:2],
        )

    if progress:
        progress(1.0, "图层合成完成")
    return canvas


def compose_equirect_layers(
    base: Image.Image,
    layers: Sequence[LayerSpec],
    *,
    progress: ProgressCallback | None = None,
) -> Image.Image:
    """把图层按顺序（先底后顶）合成到 2:1 全景底图上，返回新的 RGB 图片。

    ``progress`` 回调参数为 0–1 的完成度与中文说明。
    """
    return _compose_layers(
        base,
        layers,
        aspect=2.0,
        wrap=True,
        aspect_tolerance=0.06,
        label="2:1 的 360° 全景图",
        progress=progress,
    )


def compose_sheet_layers(
    base: Image.Image,
    layers: Sequence[LayerSpec],
    *,
    progress: ProgressCallback | None = None,
) -> Image.Image:
    """把图层按顺序合成到 3:2 六面图整图（3 列 × 2 行）底图上。

    坐标沿用 ``lon`` / ``lat`` / ``width_deg``：横向 0–360° 线性映射、
    不环绕（越界部分被裁掉）；纵向 90° 天顶 → −90° 天底映射到整图高度。
    """
    return _compose_layers(
        base,
        layers,
        aspect=1.5,
        wrap=False,
        aspect_tolerance=0.075,
        label="3:2 的六面图整图",
        progress=progress,
    )


__all__ = [
    "BLEND_MODES",
    "LAYER_KINDS",
    "LayerText",
    "BLUR_MAX_PX",
    "DARKEN_BAND_PX",
    "ERODE_MAX_PX",
    "MAX_LAYERS",
    "STROKE_MAX_PX",
    "LayerEdge",
    "LayerSpec",
    "apply_edge",
    "compose_equirect_layers",
    "compose_sheet_layers",
    "parse_color",
]
