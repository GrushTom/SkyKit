"""图片转换服务：文件路径 → 六面 + sky0.png 写到工作目录。

语义严格复用 ``core.optifine_converter.convert_image``：不重写算法、
不改六面顺序/朝向、不改超采样策略。服务层只负责「路径输入 / 落盘 / 结构化输出」。
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable

from ..core.image_loader import load_image
from ..core.optifine_converter import ConversionResult, convert_image
from ..errors import TaskCancelled, invalid_argument, translate_image_error
from ..models.settings import FACE_ORDER, FACE_SIZES, ImageKind
from ..utils.image_utils import save_png
from .results import ConvertResult

ProgressCallback = Callable[[int, str], None]

#: 服务输出约定的目录/文件命名（迁移期稳定契约，供 CLI 与后续协议复用）。
SKY_FILE_NAME = "sky.png"
FACES_DIR_NAME = "cubemap"


def _parse_kind(kind: str | ImageKind | None) -> ImageKind | None:
    """把字符串类型转换为 ``ImageKind``（None 表示交给自动检测）。"""
    if kind is None or isinstance(kind, ImageKind):
        return kind
    text = str(kind).strip().lower()
    try:
        return ImageKind(text)
    except ValueError as exc:
        choices = ", ".join(item.value for item in ImageKind)
        raise invalid_argument(f"无效的图片类型：{kind!r}（可选：{choices}）") from exc


def convert_to_directory(
    source: str | Path,
    output_dir: str | Path,
    *,
    kind: str | ImageKind | None = None,
    face_size: int = 1024,
    write_sky: bool = True,
    write_faces: bool = True,
    progress: ProgressCallback | None = None,
) -> ConvertResult:
    """转换图片并把结果写入 ``output_dir``。

    写出内容：
    - ``sky.png``：3×2 六面总图（可用 ``write_sky=False`` 关闭）；
    - ``cubemap/<face>.png``：六个独立面，顺序/命名遵循 ``FACE_ORDER``。

    返回路径均为绝对路径字符串；失败抛 :class:`BackendError`。
    """
    if face_size not in FACE_SIZES:
        raise invalid_argument(
            f"单面分辨率必须是 {', '.join(str(size) for size in FACE_SIZES)} 之一：{face_size!r}"
        )
    if not str(output_dir).strip():
        raise invalid_argument("输出目录不能为空")
    try:
        target_dir = Path(output_dir)
        target_dir.mkdir(parents=True, exist_ok=True)
        loaded = load_image(source)
        result: ConversionResult = convert_image(
            loaded,
            kind=_parse_kind(kind),
            face_size=face_size,
            progress=progress,
        )
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc) from exc

    sky_path: str | None = None
    try:
        if write_sky:
            sky_path = str(save_png(result.sky_texture, target_dir / SKY_FILE_NAME))
        face_paths: dict[str, str] = {}
        if write_faces:
            faces_dir = target_dir / FACES_DIR_NAME
            for face in FACE_ORDER:
                face_paths[face] = str(save_png(result.faces[face], faces_dir / f"{face}.png"))
    except OSError as exc:
        raise translate_image_error(exc) from exc
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc, default="EXPORT_FAILED") from exc

    seams = tuple(
        {
            "face_a": edge.face_a,
            "edge_a": edge.edge_a,
            "face_b": edge.face_b,
            "edge_b": edge.edge_b,
            "mean_diff": round(float(edge.mean_diff), 4),
            "max_diff": int(edge.max_diff),
        }
        for edge in result.seam_report.edges
    )

    return ConvertResult(
        source=str(Path(loaded.path) if loaded.path else Path(str(source))),
        output_dir=str(target_dir.resolve()),
        kind=result.kind.value,
        kind_label=result.kind.label_zh,
        face_size=result.face_size,
        texture_width=result.sky_texture.width,
        texture_height=result.sky_texture.height,
        face_paths=face_paths,
        sky_path=sky_path,
        seam_score=result.seam_report.score,
        seams=seams,
        supersample=result.supersample,
        notes=tuple(result.notes),
    )
