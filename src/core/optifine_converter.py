"""OptiFine 自定义天空格式转换。

本模块负责把各种输入统一转换成「六面立方体贴图」，再拼成 OptiFine 的
``sky0.png``（3 列 × 2 行，每格一个正方形面）。

六格顺序（行优先，与 OptiFine 渲染源码一致）::

    +--------+--------+--------+
    | bottom |  top   |  east  |
    +--------+--------+--------+
    | south  |  west  | north  |
    +--------+--------+--------+

每格的图案朝向由 :data:`core.cubemap.CUBE_BASIS` 给出（outward / right / down
三个世界方向），该表来自 OptiFine ``CustomSkyLayer.render()`` 中实际使用的
旋转矩阵与贴图坐标，详见 ``core/cubemap.py`` 的注释。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable

import numpy as np
from PIL import Image

from core.cubemap import (
    CUBE_BASIS,
    SeamReport,
    check_seams,
    compose_sky_texture,
    split_sky_texture,
)
from core.equirectangular import equirect_to_faces, pick_supersample
from core.image_detector import DetectionResult, detect_image
from core.image_loader import LoadedImage, load_pil
from models.settings import (
    FACE_LABELS_ZH,
    FACE_ORDER,
    SKY_GRID_COLS,
    SKY_GRID_ROWS,
    ImageKind,
    PackSettings,
    SkyProperties,
)
from utils.image_utils import (
    ImageError,
    ensure_rgb,
    fit_square,
    from_numpy_rgb,
    resize_lanczos,
    split_grid,
    to_numpy_rgb,
)
from utils.validation import validate_faces_dict

ProgressCallback = Callable[[int, str], None]

#: 官方立方体贴图模板（3×2，每格对应哪个面）
TEMPLATE_CELL_FOR_FACE: dict[str, int] = {
    "bottom": 0,
    "top": 1,
    "south": 2,
    "west": 3,
    "north": 4,
    "east": 5,
}

#: 官方模板相对 OptiFine 实际渲染的全局旋转 Ry(-90°)：模板图 = Ry(-90°) · OptiFine
RY_MINUS_90 = np.array(
    [
        [0.0, 0.0, -1.0],
        [0.0, 1.0, 0.0],
        [1.0, 0.0, 0.0],
    ],
    dtype=np.float64,
)


@dataclass(frozen=True)
class ConversionResult:
    """一次转换的完整结果。"""

    faces: dict[str, Image.Image]
    sky_texture: Image.Image
    kind: ImageKind
    face_size: int
    seam_report: SeamReport
    detection: DetectionResult | None = None
    notes: tuple[str, ...] = ()
    supersample: int = 1

    def face_summary_zh(self) -> str:
        return "，".join(
            f"{FACE_LABELS_ZH[face]} {self.faces[face].width}px" for face in FACE_ORDER
        )

    def summary_zh(self) -> str:
        lines = [
            f"输入类型：{self.kind}",
            f"单面尺寸：{self.face_size}×{self.face_size}",
            f"天空贴图：{self.sky_texture.width}×{self.sky_texture.height}",
            f"接缝评分：{self.seam_report.score:.1f}/100",
        ]
        lines.extend(self.notes)
        return "\n".join(lines)


def convert_image(
    source: LoadedImage | Image.Image,
    settings: PackSettings | None = None,
    *,
    kind: ImageKind | None = None,
    face_size: int | None = None,
    progress: ProgressCallback | None = None,
) -> ConversionResult:
    """把输入图片转换成六面 + sky0.png。

    - ``source``：加载好的图片；
    - ``settings``：界面上的完整设置（提供类型与分辨率）；
    - ``kind``/``face_size``：单独覆盖类型/分辨率（不给 settings 时使用）。

    类型为“自动检测”时若无法判断，会抛出带中文提示的 :class:`ImageError`，
    不会擅自转换。
    """
    loaded = source if isinstance(source, LoadedImage) else load_pil(source)
    image = ensure_rgb(loaded.image)

    # 允许 convert_image(img, ImageKind.EQUIRECTANGULAR, face_size=512) 这种写法
    if isinstance(settings, ImageKind):
        kind = kind or settings
        settings = None

    kind = kind or (settings.kind if settings is not None else ImageKind.AUTO)
    if face_size is None:
        face_size = settings.face_size if settings is not None else 1024
    face_size = int(face_size)
    if face_size <= 0:
        raise ImageError("单面分辨率必须为正整数")
    if face_size > 8192:
        raise ImageError("单面分辨率过大（最大 8192）")

    detection: DetectionResult | None = None
    if kind is ImageKind.AUTO:
        if progress is not None:
            progress(2, "正在分析图片类型…")
        detection = detect_image(loaded)
        if detection.needs_user_choice:
            raise ImageError(
                "无法自动判断图片类型（当前比例 "
                f"{detection.ratio:.2f}:1）。请在左侧「图片类型」中手动选择："
                "360° 全景图 / 立方体贴图 3×2 / 普通图片六等分。"
            )
        kind = detection.kind

    notes: list[str] = []
    supersample = 1

    def report(value: int, message: str) -> None:
        if progress is not None:
            progress(max(0, min(100, value)), message)

    report(5, "正在准备转换…")
    if kind is ImageKind.EQUIRECTANGULAR:
        supersample = pick_supersample(image.width, face_size)
        report(10, "正在把 360° 全景图投影成六面…")
        faces = equirect_to_faces(
            image,
            face_size,
            progress=lambda p, msg: report(10 + int(p * 0.65), msg),
            supersample=supersample,
        )
        notes.append("已按等距柱状 360° 全景图投影为立方体六面。")
        if supersample > 1:
            notes.append(f"使用了 {supersample}× 超采样后再缩小，减少细密纹理的摩尔纹。")

    elif kind is ImageKind.CUBEMAP:
        report(40, "正在解析 3×2 立方体贴图模板…")
        faces = template_net_to_faces(image, face_size)
        notes.append(
            "已按官方立方体贴图模板（3×2，六格朝向不同）转换为 OptiFine 天空六面。"
            "如果这张图本身已经是 OptiFine 的 sky0.png，请把类型改选「普通图片 3×2 六等分」。"
        )

    else:  # ImageKind.PLAIN
        report(40, "正在按 3×2 六等分切图…")
        faces = plain_3x2_to_faces(image, face_size)
        notes.append(
            "普通图片按 3×2 六格顺序 1-6 直接对应 sky0.png 的 "
            "[底面, 顶面, 东面 / 南面, 西面, 北面]，请用预览确认方向。"
        )

    report(78, "正在拼接为 OptiFine 天空贴图…")
    sky_texture = compose_sky_texture(faces, face_size)
    report(88, "正在检查六面接缝…")
    report_ = check_seams(faces)
    notes.append(f"接缝检查：{report_.summary_zh()}")
    report(100, "转换完成")

    return ConversionResult(
        faces=faces,
        sky_texture=sky_texture,
        kind=kind,
        face_size=face_size,
        seam_report=report_,
        detection=detection,
        notes=tuple(notes),
        supersample=supersample,
    )


def equirectangular_to_faces(
    image: Image.Image, face_size: int, progress: ProgressCallback | None = None
) -> dict[str, Image.Image]:
    """360° 全景图 -> 六面。"""
    return equirect_to_faces(image, face_size, progress=progress)


def sky_texture_to_faces(image: Image.Image, face_size: int) -> dict[str, Image.Image]:
    """已符合 OptiFine 布局的 3×2 天空贴图 -> 六面（仅缩放）。"""
    rgb = ensure_rgb(image)
    faces = split_sky_texture(rgb, face_size=None)
    return {face: fit_square(faces[face], face_size) for face in FACE_ORDER}


def plain_3x2_to_faces(image: Image.Image, face_size: int) -> dict[str, Image.Image]:
    """普通图片 3×2 六等分 -> 六面（1-6 顺序 == FACE_ORDER）。"""
    rgb = ensure_rgb(image)
    cells = split_grid(rgb, SKY_GRID_COLS, SKY_GRID_ROWS)
    if len(cells) != len(FACE_ORDER):
        raise ImageError("切图失败：未得到 6 个格子")
    return {
        face: fit_square(cell, face_size) for face, cell in zip(FACE_ORDER, cells)
    }


def template_net_to_faces(image: Image.Image, face_size: int) -> dict[str, Image.Image]:
    """官方立方体贴图模板（每格朝向为 Ry(-90°) 旋转后的结果）-> OptiFine 六面。

    对每一格先找出「需要绕图片平面旋转多少次 + 是否镜像」才能把模板朝向
    变成 OptiFine 朝向，再用 PIL 实际旋转像素，避免手工猜方向。
    """
    rgb = ensure_rgb(image)
    width, height = rgb.size
    if width % SKY_GRID_COLS != 0 or height % SKY_GRID_ROWS != 0:
        raise ImageError(f"立方体贴图尺寸应为 3:2 且能被 3、2 整除，当前 {width}×{height}")
    cell_size = width // SKY_GRID_COLS
    if height // SKY_GRID_ROWS != cell_size:
        raise ImageError(f"立方体贴图六格不是正方形：宽 {width}、高 {height}")

    cells = split_grid(rgb, SKY_GRID_COLS, SKY_GRID_ROWS)
    faces: dict[str, Image.Image] = {}
    for face in FACE_ORDER:
        cell = cells[TEMPLATE_CELL_FOR_FACE[face]]
        rotated = _orient_to_face(cell, face)
        faces[face] = resize_lanczos(rotated, face_size)
    return faces


def template_face_basis(face: str) -> np.ndarray:
    """官方模板中某一格的 (outward, right, down) 世界方向，形状 (3, 3)。"""
    cell = TEMPLATE_CELL_FOR_FACE[face]
    source_face = FACE_ORDER[cell]
    basis = np.array(CUBE_BASIS[source_face], dtype=np.float64)
    return (RY_MINUS_90 @ basis.T).T


def _orientation_candidates(basis: np.ndarray) -> Iterable[tuple[tuple[int, bool], np.ndarray]]:
    """枚举顺时针旋转 0/90/180/270 次 + 是否水平镜像后的基向量。"""
    current = np.array(basis, dtype=np.float64)
    for quarter_turns in range(4):
        yield (quarter_turns, False), current.copy()
        mirrored = current.copy()
        mirrored[1] = -mirrored[1]
        yield (quarter_turns, True), mirrored
        # 顺时针旋转 90°：right' = -down, down' = right
        current = np.array([current[0], -current[2], current[1]], dtype=np.float64)


def find_orientation(face: str) -> tuple[int, bool]:
    """返回把官方模板该格转成 OptiFine 朝向所需的 (顺时针 90° 次数, 是否水平镜像)。"""
    desired = np.array(CUBE_BASIS[face], dtype=np.float64)
    source = template_face_basis(face)
    for (turns, mirrored), candidate in _orientation_candidates(source):
        if np.allclose(candidate, desired, atol=1e-6):
            return turns, mirrored
    raise ImageError(f"内部错误：无法把模板面 {face} 对齐到 OptiFine 朝向")


def _orient_to_face(cell: Image.Image, face: str) -> Image.Image:
    turns, mirrored = find_orientation(face)
    result = cell
    for _ in range(turns):
        result = result.transpose(Image.Transpose.ROTATE_270)  # 视觉上顺时针 90°
    if mirrored:
        result = result.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    return result


def render_sky_texture(faces: dict[str, Image.Image], face_size: int | None = None) -> Image.Image:
    """把六面拼成 sky0.png（3×2）。"""
    return compose_sky_texture(faces, face_size)


def write_sky_properties(properties: SkyProperties, path: str | Path) -> Path:
    """把天空参数写成 sky0.properties（UTF-8 文本）。"""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    text = sky_properties_text(properties)
    target.write_text(text, encoding="utf-8")
    return target


#: 关闭昼夜淡入淡出时写入的时间：天空可见 22 小时，只在黎明前后 2 小时柔和过渡。
#: 说明：OptiFine 的 isValid() 要求四段时长之和恰好为 24000 tick，
#: 因此不可能写出“严格 24 小时恒为 1.0”的配置，这里取最接近的全天可见方案。
ALWAYS_ON_TIMES = ("05:00", "06:00", "04:00", "05:00")


def sky_properties_text(properties: SkyProperties) -> str:
    """返回 sky0.properties 的文本内容（带注释，可直接给玩家阅读）。"""
    props = properties
    issues = props.validate()
    if issues:
        raise ImageError("；".join(issues))
    source = props.source or "./sky0.png"
    if props.use_fade:
        times = (
            props.start_fade_in,
            props.end_fade_in,
            props.start_fade_out,
            props.end_fade_out,
        )
        fade_comment = ["# 时间格式：hh:mm（24 小时制），按日出/日落淡入淡出。"]
    else:
        times = ALWAYS_ON_TIMES
        fade_comment = [
            "# 已关闭昼夜淡入淡出：使用“全天可见”时间，天空在 06:00-04:00 保持完全可见，",
            "# 04:00-06:00 为黎明柔和过渡（OptiFine 要求四段时长之和为 24000，无法做到严格 24h 恒亮）。",
        ]
    lines = [
        "# OptiFine 自定义天空配置（由 MC 天空材质包工具生成）",
        *fade_comment,
        f"source={source}",
        f"blend={props.blend}",
        f"rotate={'true' if props.rotate else 'false'}",
        f"speed={props.speed:g}",
        f"startFadeIn={times[0]}",
        f"endFadeIn={times[1]}",
        f"startFadeOut={times[2]}",
        f"endFadeOut={times[3]}",
        "",
    ]
    return "\n".join(lines)


def faces_from_settings(
    image: LoadedImage | Image.Image,
    settings: PackSettings,
    progress: ProgressCallback | None = None,
) -> ConversionResult:
    """按界面设置转换（内部会做一次参数校验）。"""
    settings.validate()
    return convert_image(image, settings, progress=progress)
