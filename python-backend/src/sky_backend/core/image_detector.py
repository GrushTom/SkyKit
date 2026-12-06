"""图片类型检测：根据宽高比判断是 360° 全景图、立方体贴图还是普通图片。

判定原则（对应 ai.md）：
- 比例接近 2:1 -> 等距柱状（Equirectangular）360° 全景图；
- 比例接近 3:2 -> 立方体贴图 3x2 网格（或自定义天空 3x2 网格，用像素差异区分）；
- 其他比例 -> 普通图片，交由界面提示用户手动选择类型，绝不擅自当成天空。
"""

from __future__ import annotations

from dataclasses import dataclass

from PIL import Image, ImageChops, ImageStat

from ..models.settings import (
    FACE_SIZES,
    IMAGE_KIND_LABELS_ZH,
    ImageKind,
)
from .image_loader import LoadedImage
from ..utils.image_utils import ImageError

#: 2:1 全景图判定容差（相对误差）
EQUIRECTANGULAR_TOLERANCE = 0.05
#: 3:2 网格判定容差（相对误差）
CUBEMAP_TOLERANCE = 0.05
#: 自定义天空 3x2 网格的边角差异阈值（0-255，越小说明越像一整张天空）
CUSTOM_SKY_UNIFORM_THRESHOLD = 6.0
#: 立方体贴图六面之间应有明显差异（0-255），低于此值不太可能是六面各不相同
CUBEMAP_MIN_FACE_DIFF = 2.0


@dataclass(frozen=True)
class DetectionResult:
    """图片类型检测结果。"""

    kind: ImageKind
    confidence: float
    ratio: float
    reasons: tuple[str, ...] = ()
    notes: tuple[str, ...] = ()
    suggested_face_size: int = 1024
    needs_user_choice: bool = False
    is_custom_sky: bool = False

    @property
    def kind_label(self) -> str:
        return IMAGE_KIND_LABELS_ZH.get(self.kind, str(self.kind))

    def summary_zh(self) -> str:
        """用于界面显示的一两句中文说明。"""
        parts = [f"识别为：{self.kind_label}（比例 {self.ratio:.2f}:1，置信度 {int(self.confidence * 100)}%）"]
        parts.extend(self.reasons)
        if self.needs_user_choice:
            parts.append("无法确定图片类型，请在左侧手动选择后再生成。")
        return "；".join(parts)


def detect_image(source: LoadedImage | Image.Image) -> DetectionResult:
    """检测图片类型。"""
    image = source.image if isinstance(source, LoadedImage) else source
    if not isinstance(image, Image.Image):
        raise ImageError("无法检测：输入不是 PIL 图片")
    width, height = image.size
    if width <= 0 or height <= 0:
        raise ImageError("无法检测：图片尺寸无效")
    ratio = width / height

    if _close(ratio, 2.0, EQUIRECTANGULAR_TOLERANCE):
        return DetectionResult(
            kind=ImageKind.EQUIRECTANGULAR,
            confidence=0.92 if abs(ratio - 2.0) < 0.01 else 0.8,
            ratio=ratio,
            reasons=("宽高比接近 2:1，判定为等距柱状 360° 全景图。",),
            notes=("360° 全景图会先投影成六面立方体贴图，再拼成 OptiFine 天空贴图。",),
        )

    if _close(ratio, 1.5, CUBEMAP_TOLERANCE):
        uniform, face_diff, detail = _analyse_3x2(image)
        if uniform and face_diff < CUBEMAP_MIN_FACE_DIFF:
            return DetectionResult(
                kind=ImageKind.CUBEMAP,
                confidence=0.7,
                ratio=ratio,
                reasons=("宽高比 3:2 且六格边缘几乎无缝，判定为已制作好的自定义天空贴图。",),
                notes=("该图片将直接作为 sky0.png 使用，只会按目标分辨率缩放。",),
                is_custom_sky=True,
                suggested_face_size=_suggest_face_size(height),
            )
        return DetectionResult(
            kind=ImageKind.CUBEMAP,
            confidence=0.85 if face_diff >= 4.0 else 0.7,
            ratio=ratio,
            reasons=("宽高比接近 3:2，判定为立方体贴图 3×2 网格。",),
            notes=(detail,),
            suggested_face_size=_suggest_face_size(height),
        )

    return DetectionResult(
        kind=ImageKind.PLAIN,
        confidence=0.4,
        ratio=ratio,
        reasons=(f"宽高比 {ratio:.3f}:1 不是 2:1 或 3:2，无法自动判断图片类型。",),
        notes=("请在左侧「图片类型」下拉框中手动选择，避免转换结果不符合预期。",),
        needs_user_choice=True,
    )


def _close(value: float, target: float, tolerance: float) -> bool:
    return abs(value - target) / target <= tolerance


def _suggest_face_size(height: int) -> int:
    """按 3:2 网格的单格高度推荐最接近的合法单面分辨率。"""
    half = max(1, int(height) // 2)
    return min(FACE_SIZES, key=lambda candidate: abs(candidate - half))


def _analyse_3x2(image: Image.Image) -> tuple[bool, float, str]:
    """分析 3x2 网格：返回 (是否边缘无缝, 六格平均差异, 说明文字)。"""
    width, height = image.size
    cell_w = width / 3.0
    cell_h = height / 2.0
    if cell_w < 8 or cell_h < 8:
        return False, 255.0, "图片尺寸太小，无法分析六格内容。"

    cells: list[Image.Image] = []
    for row in range(2):
        for col in range(3):
            box = (
                round(col * cell_w),
                round(row * cell_h),
                round((col + 1) * cell_w),
                round((row + 1) * cell_h),
            )
            cells.append(image.crop(box).convert("RGB"))

    means = [ImageStat.Stat(cell.resize((32, 32))).mean for cell in cells]
    flat = [sum(m) / len(m) for m in means]
    spread = max(flat) - min(flat)

    edge_diffs: list[float] = []
    small = [cell.resize((64, 64)) for cell in cells]
    pairs = ((0, 1), (1, 2), (0, 3), (1, 4), (2, 5), (3, 4), (4, 5))
    for a, b in pairs:
        diff = ImageChops.difference(small[a], small[b])
        stat = ImageStat.Stat(diff)
        edge_diffs.append(sum(stat.mean) / len(stat.mean))
    mean_edge_diff = sum(edge_diffs) / len(edge_diffs)

    uniform = spread < CUSTOM_SKY_UNIFORM_THRESHOLD and mean_edge_diff < 1.5
    detail = (
        f"六格平均亮度差 {spread:.1f}、格间平均差异 {mean_edge_diff:.1f}，"
        "将按立方体贴图（3×2 网格）转换。"
    )
    return uniform, mean_edge_diff, detail
