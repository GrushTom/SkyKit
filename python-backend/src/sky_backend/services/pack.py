"""资源包导出服务：文件路径 → OptiFine 资源包 / CTS 六面图。

复用 ``core.optifine_converter`` 与 ``core.pack_builder``；不改变目录布局、
properties 内容、ZIP 结构或 1.8.9 旧布局语义。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

from ..core.image_loader import load_image
from ..core.optifine_converter import convert_image
from ..core.pack_builder import (
    build_pack,
    cts_face_filenames,
    export_cts_faces,
    pack_layout_for,
    plan_pack,
)
from ..errors import TaskCancelled, invalid_argument, translate_image_error
from ..models.settings import (
    DEFAULT_FACE_SIZE,
    DEFAULT_MC_VERSION,
    DEFAULT_PACK_NAME,
    FACE_ORDER,
    ImageKind,
    PackSettings,
    SkyProperties,
)
from .results import CtsExportResult, PackPlanResult, PackResult

ProgressCallback = Callable[[int, str], None]

#: 允许通过服务层覆盖的天空参数键（白名单，避免任意属性注入）。
_SKY_FIELDS = frozenset(
    {
        "blend",
        "rotate",
        "speed",
        "use_fade",
        "start_fade_in",
        "end_fade_in",
        "start_fade_out",
        "end_fade_out",
    }
)


def _parse_kind(kind: str | ImageKind | None) -> ImageKind | None:
    if kind is None or isinstance(kind, ImageKind):
        return kind
    text = str(kind).strip().lower()
    try:
        return ImageKind(text)
    except ValueError as exc:
        choices = ", ".join(item.value for item in ImageKind)
        raise invalid_argument(f"无效的图片类型：{kind!r}（可选：{choices}）") from exc


def _make_sky(overrides: dict[str, Any] | None) -> SkyProperties:
    sky = SkyProperties()
    if not overrides:
        return sky
    unknown = set(overrides) - _SKY_FIELDS
    if unknown:
        raise invalid_argument(
            f"不支持的天空参数：{', '.join(sorted(unknown))}",
            supported=sorted(_SKY_FIELDS),
        )
    try:
        return sky.replace(**overrides)
    except TypeError as exc:
        raise invalid_argument(f"天空参数类型错误：{exc}") from exc


def _convert_for_pack(
    source: str | Path,
    *,
    kind: str | ImageKind | None,
    face_size: int,
    progress: ProgressCallback | None = None,
):
    """加载 + 转换，异常统一成服务层错误。"""
    try:
        loaded = load_image(source)
        result = convert_image(
            loaded,
            kind=_parse_kind(kind),
            face_size=face_size,
            progress=progress,
        )
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc) from exc
    return loaded, result


def _make_settings(
    *,
    output_dir: str | Path,
    face_size: int,
    pack_name: str,
    mc_version: str,
    source_stem: str,
    export_zip: bool,
    export_faces: bool,
    export_sky_png: bool,
    sky: dict[str, Any] | None,
) -> PackSettings:
    settings = PackSettings(
        face_size=face_size,
        source_stem=source_stem,
        pack_name=pack_name,
        mc_version=mc_version,
        output_dir=str(output_dir),
        export_zip=export_zip,
        export_faces=export_faces,
        export_sky_png=export_sky_png,
        sky=_make_sky(sky),
    )
    settings.sync_pack_format()
    return settings


def _source_stem(source: str | Path, source_stem: str | None) -> str:
    return (source_stem or Path(source).stem or "sky").strip()


def plan_pack_from_file(
    source: str | Path,
    output_dir: str | Path,
    *,
    kind: str | ImageKind | None = None,
    face_size: int = DEFAULT_FACE_SIZE,
    pack_name: str = DEFAULT_PACK_NAME,
    mc_version: str = DEFAULT_MC_VERSION,
    source_stem: str | None = None,
    export_zip: bool = True,
    export_faces: bool = True,
    export_sky_png: bool = True,
    sky: dict[str, Any] | None = None,
) -> PackPlanResult:
    """计算资源包输出路径与预估大小（不写盘）。"""
    loaded, converted = _convert_for_pack(source, kind=kind, face_size=face_size)
    settings = _make_settings(
        output_dir=output_dir,
        face_size=face_size,
        pack_name=pack_name,
        mc_version=mc_version,
        source_stem=_source_stem(source, source_stem),
        export_zip=export_zip,
        export_faces=export_faces,
        export_sky_png=export_sky_png,
        sky=sky,
    )
    try:
        plan = plan_pack(converted.faces, settings)
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc, default="EXPORT_FAILED") from exc
    layout = pack_layout_for(settings.mc_version)
    return PackPlanResult(
        pack_dir=str(plan.pack_dir),
        zip_path=str(plan.zip_path),
        pack_format=settings.pack_format,
        pack_format_minor=settings.pack_format_minor,
        face_size=settings.face_size,
        texture_width=plan.texture_width,
        texture_height=plan.texture_height,
        estimated_zip_size=plan.estimated_zip_size,
        layout=layout.sky_dir,
        layout_label=layout.label_zh,
        zip_only=bool(settings.export_zip),
        entries=tuple(str(item).lstrip("/") for item in plan.entries),
    )


def build_pack_from_file(
    source: str | Path,
    output_dir: str | Path,
    *,
    kind: str | ImageKind | None = None,
    face_size: int = DEFAULT_FACE_SIZE,
    pack_name: str = DEFAULT_PACK_NAME,
    mc_version: str = DEFAULT_MC_VERSION,
    source_stem: str | None = None,
    export_zip: bool = True,
    export_faces: bool = True,
    export_sky_png: bool = True,
    sky: dict[str, Any] | None = None,
    progress: ProgressCallback | None = None,
) -> PackResult:
    """转换并生成 OptiFine 资源包（可选仅保留 ZIP）。"""
    loaded, converted = _convert_for_pack(
        source, kind=kind, face_size=face_size, progress=progress
    )
    settings = _make_settings(
        output_dir=output_dir,
        face_size=face_size,
        pack_name=pack_name,
        mc_version=mc_version,
        source_stem=_source_stem(source, source_stem),
        export_zip=export_zip,
        export_faces=export_faces,
        export_sky_png=export_sky_png,
        sky=sky,
    )
    try:
        report = build_pack(converted.faces, settings, progress=progress)
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc, default="EXPORT_FAILED") from exc
    return PackResult(
        pack_dir=str(report.pack_dir),
        zip_path=str(report.zip_path),
        pack_format=report.pack_format,
        pack_format_minor=getattr(report, "pack_format_minor", 0),
        face_size=report.face_size,
        layout=pack_layout_for(settings.mc_version).sky_dir,
        layout_label=report.layout_label,
        files=tuple(str(item) for item in report.files),
        zip_size=int(report.zip_size),
        warnings=tuple(report.warnings),
        zip_only=bool(report.zip_only),
    )


def export_cts_faces_from_file(
    source: str | Path,
    output_dir: str | Path,
    *,
    kind: str | ImageKind | None = None,
    face_size: int = DEFAULT_FACE_SIZE,
    source_stem: str | None = None,
    progress: ProgressCallback | None = None,
) -> CtsExportResult:
    """按 CubeTheSphere 方位命名导出六面 PNG（bottom/top/back/left/front/right）。"""
    loaded, converted = _convert_for_pack(
        source, kind=kind, face_size=face_size, progress=progress
    )
    stem = _source_stem(source, source_stem)
    try:
        paths = export_cts_faces(converted.faces, output_dir, stem)
    except TaskCancelled:
        raise
    except Exception as exc:  # noqa: BLE001
        raise translate_image_error(exc, default="EXPORT_FAILED") from exc
    names = [names for names, _filename in cts_face_filenames(stem)]
    faces = tuple(
        {"name": name, "path": str(path)}
        for name, path in zip(names, paths, strict=True)
    )
    return CtsExportResult(
        source=str(Path(loaded.path) if loaded.path else Path(str(source))),
        output_dir=str(Path(output_dir).resolve()),
        source_stem=stem,
        faces=faces,
    )


__all__ = [
    "FACE_ORDER",
    "build_pack_from_file",
    "export_cts_faces_from_file",
    "plan_pack_from_file",
]
