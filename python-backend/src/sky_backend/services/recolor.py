"""天空一键换色：把一张天空图按「保持亮度、只换色相」的原则重新上色。

算法来源：`[colorchange]recolour-source`（Recolour 重色引擎）的核心思路，逐条对齐：

1. **亮度守恒**：输出像素与输入像素的线性亮度保持一致，云层的明暗关系不会被抹平。
2. **alpha 原样**：只改 RGB，不碰透明度。
3. **主色只提供色相与相对饱和度**：`t = target / luma(target)`，满足 `luma(t) == 1`。
4. **超色域回收**：越界像素向同亮度中性灰做凸组合，避免死白死黑。
5. **三档模式**：
   - `hue`：直接把色相换成目标色相，保留原有饱和度/明度（天空这类单色相图片最稳）；
   - `mono`：先褐色单色化再整体上色，适合照片、多色相素材；
   - `duo`/`tri`：按亮度做渐变映射（暗部/中间调/亮部各一个色标），得到黄昏、极光这类层次感。
   默认 `auto` 用 Rec colour 的判据自动在三者之间选。
"""

from __future__ import annotations

import colorsys
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image

#: Rec.709 亮度权重（线性光空间），与 Recolour 引擎一致。
_LUMA = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
_LUT_LEVELS = 4096
_HEX_RE = re.compile(r"^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")

#: 支持的模式（顺序即前端下拉框顺序）。
MODES: tuple[str, ...] = ("auto", "hue", "mono", "duo", "tri")
#: 渐变映射模式的色标数量。
_GRADIENT_STOPS = {"duo": 2, "tri": 3}
#: 最多保留多少个换色结果文件。
KEEP_FILES = 16


@dataclass(frozen=True)
class RecolorResult:
    """一次换色的结果。"""

    path: str
    source: str
    color: str
    mode: str
    width: int
    height: int
    bytes: int
    changed: bool

    def to_dict(self) -> dict[str, object]:
        return {
            "path": self.path,
            "source": self.source,
            "color": self.color,
            "mode": self.mode,
            "width": self.width,
            "height": self.height,
            "bytes": self.bytes,
            "changed": self.changed,
        }


# --------------------------------------------------------------------------- #
# 颜色工具
# --------------------------------------------------------------------------- #
def parse_color(text: str) -> tuple[int, int, int]:
    """把 `#RRGGBB` / `RRGGBB` / `#RGB` 解析为 (r, g, b)。"""
    match = _HEX_RE.match(str(text).strip())
    if not match:
        raise ValueError(f"无效颜色：{text}")
    digits = match.group(1)
    if len(digits) == 3:
        digits = "".join(ch * 2 for ch in digits)
    return tuple(int(digits[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def to_hex(rgb: tuple[int, int, int]) -> str:
    return "#{:02X}{:02X}{:02X}".format(*(int(v) for v in rgb))


def is_gray(rgb: tuple[int, int, int]) -> bool:
    return rgb[0] == rgb[1] == rgb[2]


# --------------------------------------------------------------------------- #
# 传递函数与查表
# --------------------------------------------------------------------------- #
def _srgb_to_linear(x: np.ndarray) -> np.ndarray:
    x = np.asarray(x, dtype=np.float32)
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def _linear_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(np.asarray(x, dtype=np.float32), 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1.0 / 2.4) - 0.055)


_LIN_LUT: np.ndarray | None = None
_SRGB_LUT: np.ndarray | None = None


def _lin_lut() -> np.ndarray:
    global _LIN_LUT
    if _LIN_LUT is None:
        _LIN_LUT = _srgb_to_linear(np.arange(256, dtype=np.float32) / 255.0)
    return _LIN_LUT


def _srgb_lut() -> np.ndarray:
    global _SRGB_LUT
    if _SRGB_LUT is None:
        _SRGB_LUT = _linear_to_srgb(
            np.linspace(0.0, 1.0, _LUT_LEVELS, dtype=np.float32)
        )
    return _SRGB_LUT


# --------------------------------------------------------------------------- #
# HSL
# --------------------------------------------------------------------------- #
def _rgb_to_hsl(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(axis=-1)
    mn = rgb.min(axis=-1)
    lightness = (mx + mn) * 0.5
    delta = mx - mn
    sat = np.where(delta < 1e-6, 0.0, delta / np.maximum(1e-6, 1.0 - np.abs(2.0 * lightness - 1.0)))
    sat = np.clip(sat, 0.0, 1.0)
    safe = np.where(delta == 0, 1.0, delta)
    hue = np.where(
        mx == r,
        ((g - b) / safe) % 6.0,
        np.where(mx == g, (b - r) / safe + 2.0, (r - g) / safe + 4.0),
    )
    hue = np.where(delta < 1e-6, 0.0, (hue / 6.0) % 1.0)
    return hue.astype(np.float32), sat.astype(np.float32), lightness.astype(np.float32)


def _hsl_to_rgb(h: np.ndarray, s: np.ndarray, lightness: np.ndarray) -> np.ndarray:
    c = (1.0 - np.abs(2.0 * lightness - 1.0)) * s
    hp = (h % 1.0) * 6.0
    x = c * (1.0 - np.abs(hp % 2.0 - 1.0))
    m = lightness - c * 0.5
    cond = np.floor(hp).astype(np.int32) % 6
    choices = [c, x, 0 * c, 0 * c, x, c]
    r = np.select([cond == 0, cond == 1, cond == 2, cond == 3, cond == 4, cond == 5], choices)
    g = np.select(
        [cond == 0, cond == 1, cond == 2, cond == 3, cond == 4, cond == 5],
        [x, c, c, x, 0 * c, 0 * c],
    )
    b = np.select(
        [cond == 0, cond == 1, cond == 2, cond == 3, cond == 4, cond == 5],
        [0 * c, 0 * c, x, c, c, x],
    )
    return np.clip(np.stack([r + m, g + m, b + m], axis=-1), 0.0, 1.0)


# --------------------------------------------------------------------------- #
# 亮度守恒染色
# --------------------------------------------------------------------------- #
def colorize(rgba: np.ndarray, target_rgb: tuple[int, int, int]) -> np.ndarray:
    """按 Recolour 的方式给整张图染一个色相，线性亮度严格守恒。"""
    alpha = rgba[..., 3].copy()
    lin = _lin_lut()[rgba[..., :3]]
    lum = lin[..., 0] * _LUMA[0] + lin[..., 1] * _LUMA[1] + lin[..., 2] * _LUMA[2]

    target = _srgb_to_linear(np.asarray(target_rgb, dtype=np.float32) / 255.0)
    target_lum = float(target @ _LUMA)

    if target_lum < 1e-4:  # 目标≈纯黑
        out_lin = np.zeros_like(lin)
    else:
        tint = target / target_lum
        tinted = lum[..., None] * tint
        peak = tinted.max(axis=-1)
        over = peak > 1.0
        if bool(over.any()):
            lum_col = lum[..., None]
            denom = np.maximum(peak - lum, 1e-6)
            k = np.where(over, (1.0 - lum) / denom, 0.0).clip(0.0, 1.0)
            tinted = lum_col + k[..., None] * (tinted - lum_col)
        out_lin = tinted

    idx = np.clip(np.rint(out_lin * (_LUT_LEVELS - 1)), 0, _LUT_LEVELS - 1).astype(np.int32)
    encoded = _srgb_lut()[idx]
    out = np.empty_like(rgba)
    out[..., :3] = np.clip(np.rint(encoded * 255.0), 0, 255).astype(np.uint8)
    out[..., 3] = alpha
    return out


# --------------------------------------------------------------------------- #
# 渐变映射（duo / tri）
# --------------------------------------------------------------------------- #
def derive_stops(target_rgb: tuple[int, int, int], count: int) -> list[tuple[int, int, int]]:
    """从主色推导 count 个色标：暗端压向黑、亮端提向白，中间按明度均分。"""
    h, lightness, s = colorsys.rgb_to_hls(*(v / 255.0 for v in target_rgb))
    lo = lightness * 0.18
    hi = lightness + (1.0 - lightness) * 0.92
    stops: list[tuple[int, int, int]] = []
    for i in range(count):
        t = i / (count - 1) if count > 1 else 0.0
        li = lo + (hi - lo) * (t**1.15)
        si = s * (1.0 - 0.55 * t)
        r, g, b = colorsys.hls_to_rgb(h % 1.0, float(np.clip(li, 0.0, 1.0)), float(np.clip(si, 0.0, 1.0)))
        stops.append((round(r * 255), round(g * 255), round(b * 255)))
    return stops


def gradient_map(rgba: np.ndarray, stops: list[tuple[int, int, int]]) -> np.ndarray:
    """按亮度把整张图映射到 stops（暗→亮），映射后再把总亮度拉回原图。"""
    rgb = rgba[..., :3].astype(np.float32) / 255.0
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    table = np.asarray(stops, dtype=np.float32) / 255.0
    if len(table) < 2:
        table = np.vstack([table, table])
    count = len(table)
    pos = np.clip(lum, 0.0, 1.0) * (count - 1)
    i0 = np.floor(np.clip(pos, 0.0, count - 1.001)).astype(np.int32)
    frac = (pos - i0)[..., None]
    mapped = table[i0] * (1.0 - frac) + table[np.clip(i0 + 1, 0, count - 1)] * frac
    out_lum = np.maximum(
        0.2126 * mapped[..., 0] + 0.7152 * mapped[..., 1] + 0.0722 * mapped[..., 2], 0.02
    )
    mapped = np.clip(mapped * (lum / out_lum)[..., None], 0.0, 1.0)
    out = rgba.copy()
    out[..., :3] = np.clip(np.rint(mapped * 255), 0, 255).astype(np.uint8)
    return out


# --------------------------------------------------------------------------- #
# 模式判定与主入口
# --------------------------------------------------------------------------- #
def detect_mode(rgba: np.ndarray) -> str:
    """判断一张图更适合直接换色相，还是单色化后再上色。

    实拍/彩色图一律「换色相」——保留原有饱和度与明度层次，颜色才会鲜亮；
    只有本来就近乎无彩色（灰度素材、线稿）的图才走「单色化后上色」，
    否则旋转色相对灰像素没有任何效果。
    """
    visible = rgba[..., 3] > 8
    if not np.any(visible):
        return "mono"
    rgb = rgba[..., :3][visible].astype(np.float32) / 255.0
    _h, s, lightness = _rgb_to_hsl(rgb)
    colorful = (s > 0.14) & (lightness > 0.06) & (lightness < 0.97)
    ratio = float(colorful.mean()) if colorful.size else 0.0
    return "hue" if ratio >= 0.05 else "mono"


def _sepia(rgb: np.ndarray, strength: float = 0.5) -> np.ndarray:
    matrix = np.array(
        [[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]],
        dtype=np.float32,
    )
    warm = np.clip(rgb @ matrix.T, 0.0, 1.0)
    return rgb * (1.0 - strength) + warm * strength


def recolor_array(
    rgba: np.ndarray, target_rgb: tuple[int, int, int], mode: str = "auto"
) -> np.ndarray:
    """按模式给 RGBA 数组换色；`auto` 先判定再执行（逐行分块，控制峰值内存）。"""
    if mode not in MODES:
        raise ValueError(f"不支持的换色模式：{mode}")
    if is_gray(target_rgb):
        return colorize(rgba, target_rgb)
    resolved = _resolve_mode(rgba, mode)
    return _apply_mode(rgba, target_rgb, resolved)


def _resolve_mode(rgba: np.ndarray, mode: str) -> str:
    """`auto` 在缩略采样上判定，避免为了判模式多扫一遍整图。"""
    if mode != "auto":
        return mode
    height, width = rgba.shape[:2]
    step = max(1, int((height * width / 250_000) ** 0.5))
    sample = rgba[::step, ::step]
    return detect_mode(sample)


def _apply_mode(
    rgba: np.ndarray, target_rgb: tuple[int, int, int], resolved: str
) -> np.ndarray:
    """按已确定的模式换色（不处理 `auto`）。"""
    if resolved in _GRADIENT_STOPS:
        return gradient_map(rgba, derive_stops(target_rgb, _GRADIENT_STOPS[resolved]))

    rgb = rgba[..., :3].astype(np.float32) / 255.0
    th, _tl, ts = _rgb_to_hsl(np.asarray(target_rgb, dtype=np.float32) / 255.0)
    h, s, lightness = _rgb_to_hsl(rgb)
    hue = np.full_like(h, float(th))

    if resolved == "hue":
        out = _hsl_to_rgb(hue, s, lightness)
    else:  # mono：单色化后按主色饱和度上色，暗部保持不动
        warm = _sepia(rgb, 0.5)
        _h2, s2, l2 = _rgb_to_hsl(warm)
        sat = np.clip(float(ts) * (0.32 + 0.68 * s2), 0.0, 1.0)
        sat = sat * np.clip((l2 - 0.02) / 0.22, 0.0, 1.0)
        out = _hsl_to_rgb(hue, sat, l2)
        # 只接管「本来有颜色」的像素，黑描边与中性灰保持原样。
        gate = np.clip((s - 0.045) / 0.18, 0.0, 1.0)[..., None]
        out = rgb * (1.0 - gate) + out * gate

    result = np.empty_like(rgba)
    result[..., :3] = np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8)
    result[..., 3] = rgba[..., 3]
    return result


#: 逐块处理的行数：3840×1920 这类大图一次性换色会产生十几张 7M 像素的临时数组，
#: 分块把峰值内存压到 1/TILE_ROWS 左右（每块彼此独立，结果与整图一次算完一致）。
TILE_ROWS = 256


def _recolor_tiled(
    rgba: np.ndarray, target_rgb: tuple[int, int, int], resolved: str
) -> np.ndarray:
    """分块换色，避免大图一次性展开上百 MB 的中间数组。"""
    height = rgba.shape[0]
    if height <= TILE_ROWS:
        return _apply_mode(rgba, target_rgb, resolved)
    out = np.empty_like(rgba)
    for top in range(0, height, TILE_ROWS):
        bottom = min(top + TILE_ROWS, height)
        out[top:bottom] = _apply_mode(rgba[top:bottom], target_rgb, resolved)
    return out


def _blend(original: np.ndarray, recolored: np.ndarray, strength: float) -> np.ndarray:
    k = float(np.clip(strength, 0.0, 1.0))
    if k >= 0.999:
        return recolored
    mixed = original.astype(np.float32) * (1.0 - k) + recolored.astype(np.float32) * k
    out = np.empty_like(original)
    out[..., :3] = np.clip(np.rint(mixed[..., :3]), 0, 255).astype(np.uint8)
    out[..., 3] = original[..., 3]
    return out


def _token(text: str) -> str:
    return re.sub(r"[^0-9A-Za-z\u4e00-\u9fff-]+", "-", Path(text).stem)[:40] or "image"


def _prune(directory: Path) -> None:
    """只保留最近的 KEEP_FILES 个换色结果，避免工作目录堆积。"""
    files = sorted(directory.glob("recolor-*.png"), key=lambda p: p.stat().st_mtime, reverse=True)
    for stale in files[KEEP_FILES:]:
        try:
            stale.unlink()
        except OSError:
            pass


def recolor_image(
    source: str,
    output_dir: str,
    color: str,
    mode: str = "auto",
    strength: float = 1.0,
    *,
    progress: Callable[[float, str], None] | None = None,
) -> RecolorResult:
    """把 `source` 换色后写到 `output_dir/recolor-<名字>-<颜色>-<模式>.png`。"""
    src = Path(source)
    if not src.is_file():
        raise FileNotFoundError(f"找不到图片：{source}")
    if mode not in MODES:
        raise ValueError(f"不支持的换色模式：{mode}")
    target = parse_color(color)

    out_dir = Path(output_dir) / "recolor"
    out_dir.mkdir(parents=True, exist_ok=True)
    name = f"recolor-{_token(src.name)}-{to_hex(target)[1:].lower()}-{mode}.png"
    out_path = out_dir / name

    if progress:
        progress(0.15, "正在读取图片")
    with Image.open(src) as handle:
        handle.load()
        rgba = np.array(handle.convert("RGBA"), dtype=np.uint8)
        size = handle.size

    if progress:
        progress(0.45, f"正在按「{mode}」重算色相")
    resolved = _resolve_mode(rgba, mode)
    recolored = _recolor_tiled(rgba, target, resolved)
    recolored = _blend(rgba, recolored, strength)
    changed = not np.array_equal(rgba, recolored)

    if progress:
        progress(0.8, "正在写入结果")
    if changed or not out_path.is_file():
        Image.fromarray(recolored, "RGBA").convert("RGB").save(out_path, format="PNG", optimize=True)
    _prune(out_dir)

    if progress:
        progress(1.0, "换色完成")
    return RecolorResult(
        path=str(out_path),
        source=str(src),
        color=to_hex(target),
        mode=mode,
        width=size[0],
        height=size[1],
        bytes=out_path.stat().st_size,
        changed=changed,
    )


__all__ = [
    "KEEP_FILES",
    "MODES",
    "RecolorResult",
    "colorize",
    "derive_stops",
    "detect_mode",
    "gradient_map",
    "is_gray",
    "parse_color",
    "recolor_array",
    "recolor_image",
    "to_hex",
]
