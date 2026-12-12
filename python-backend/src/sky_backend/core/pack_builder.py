"""生成 Minecraft Java 资源包（OptiFine 自定义天空）并打包成 ZIP。

资源包目录结构随目标版本变化：

- 现代版本（1.13+）::

    MySkyPack/
    ├── pack.mcmeta
    ├── README.txt
    ├── cubemap/                (可选：六面独立 PNG，方便二次编辑)
    │   ├── bottom.png ...
    └── assets/minecraft/optifine/sky/world0/
        ├── sky0.png
        └── sky0.properties

- Minecraft 1.8.9（OptiFine 旧版布局，编号从 1 开始）::

    └── assets/minecraft/mcpatcher/sky/world0/
        ├── sky1.png
        └── sky1.properties
"""

from __future__ import annotations

import json
import shutil
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from PIL import Image

from .optifine_converter import sky_properties_text
from ..models.settings import (
    CTS_FACE_FOR_NAME,
    CTS_FACE_ORDER,
    FACE_LABELS_ZH,
    FACE_ORDER,
    MODERN_SKY_LAYOUT,
    PackLayout,
    PackSettings,
    pack_format_label,
    pack_layout_for,
)
from ..utils.image_utils import ImageError, ensure_rgb, human_size, save_png
from ..utils.validation import (
    sanitize_file_stem,
    sanitize_pack_name,
    validate_faces_dict,
    zip_entry_name,
)

ProgressCallback = Callable[[int, str], None]

#: 默认（现代）布局常量，保留给外部代码/测试引用；实际布局请用 pack_layout_for()
SKY_DIR = Path(MODERN_SKY_LAYOUT.sky_dir)
SKY_TEXTURE_NAME = MODERN_SKY_LAYOUT.texture_name
SKY_PROPERTIES_NAME = MODERN_SKY_LAYOUT.properties_name
#: pack.mcmeta 文件名
PACK_MCMETA_NAME = "pack.mcmeta"

#: 资源包格式 >= 65（Minecraft 1.21.9+）改用 min_format / max_format
MODERN_PACK_FORMAT_SCHEME_MIN = 65


@dataclass(frozen=True)
class PackPlan:
    """导出前的预览信息（不写磁盘）。"""

    pack_dir: Path
    zip_path: Path
    pack_format: int
    face_size: int
    texture_width: int
    texture_height: int
    estimated_zip_size: int
    entries: tuple[str, ...]
    layout: PackLayout = MODERN_SKY_LAYOUT
    #: 勾选「打包为 ZIP」时只保留 ZIP，生成过程中的临时目录会被清理
    zip_only: bool = False
    #: 资源包格式次版本（1.21.9+ 才有，例如 26.3 = 97.1）
    pack_format_minor: int = 0

    @property
    def pack_format_text(self) -> str:
        return pack_format_label(self.pack_format, self.pack_format_minor)

    @property
    def estimated_zip_text(self) -> str:
        return human_size(self.estimated_zip_size)

    @property
    def texture_text(self) -> str:
        return f"{self.texture_width}×{self.texture_height}"

    @property
    def layout_label(self) -> str:
        return self.layout.label_zh


@dataclass(frozen=True)
class BuildResult:
    """资源包生成结果。"""

    pack_dir: Path
    zip_path: Path | None
    pack_format: int
    face_size: int
    files: tuple[Path, ...] = ()
    zip_size: int = 0
    warnings: tuple[str, ...] = ()
    layout_label: str = ""
    #: True 表示只输出了 ZIP（源文件与中间目录已删除）
    zip_only: bool = False
    #: 资源包格式次版本（1.21.9+ 才有）
    pack_format_minor: int = 0

    @property
    def pack_format_text(self) -> str:
        return pack_format_label(self.pack_format, self.pack_format_minor)

    @property
    def file_count(self) -> int:
        return len(self.files)

    @property
    def zip_size_text(self) -> str:
        return human_size(self.zip_size) if self.zip_size else "未生成 ZIP"

    def summary_zh(self) -> str:
        lines = [f"输出目录：{self.pack_dir}"]
        if self.zip_path is not None:
            lines.append(f"ZIP 文件：{self.zip_path}（{self.zip_size_text}）")
            if self.zip_only:
                lines.append("输出方式：只保留 ZIP（未在磁盘上保留源文件）")
        lines.append(f"pack_format：{self.pack_format_text}，单面 {self.face_size}px")
        if self.layout_label:
            lines.append(f"目录布局：{self.layout_label}")
        lines.extend(f"提示：{warning}" for warning in self.warnings)
        return "\n".join(lines)


def _now_text() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def build_pack_mcmeta(settings: PackSettings) -> dict:
    """生成 pack.mcmeta 内容。

    Minecraft 1.21.9（资源包格式 65）起改用 ``min_format`` / ``max_format``，
    且 ``pack_format`` 只在"同时支持旧版本"时才需要；本项目每个包只面向单一目标
    版本，因此新格式下只写 ``min_format`` / ``max_format``，旧版本仍写 ``pack_format``。
    """
    description = settings.pack_description or settings.pack_name
    if int(settings.pack_format) >= MODERN_PACK_FORMAT_SCHEME_MIN:
        full = [int(settings.pack_format), int(settings.pack_format_minor)]
        return {"pack": {"min_format": full, "max_format": list(full), "description": description}}
    return {"pack": {"pack_format": int(settings.pack_format), "description": description}}


def _readme_text(settings: PackSettings, layout: PackLayout | None = None) -> str:
    layout = layout or pack_layout_for(settings.mc_version)
    legacy_note = ""
    if layout is not MODERN_SKY_LAYOUT:
        legacy_note = (
            "注意：本资源包面向 Minecraft 1.8.9，使用 OptiFine 旧版 sky 目录，"
            "天空文件编号从 sky1 开始（sky0.* 不会被 1.8.9 读取）。"
        )
    return "\n".join(
        [
            f"{settings.pack_name}",
            "",
            "这是一个 Minecraft Java 版 OptiFine 自定义天空资源包。",
            f"目标版本：{settings.mc_version}（pack_format {settings.pack_format_text}）",
            f"单面分辨率：{settings.face_size}×{settings.face_size}",
            f"天空布局：{layout.label_zh}",
            f"生成时间：{_now_text()}",
            "",
            "安装方法：",
            "1. 确认已安装对应版本的 OptiFine（Custom Sky 功能依赖 OptiFine；"
            "1.8.9 需要使用 OptiFine 1.8.9）；",
            "2. 把压缩包（或本文件夹）放入 .minecraft/resourcepacks/；",
            "3. 在游戏「选项 → 资源包」中启用；",
            "4. 若天空不显示，检查天空参数与游戏内时间是否在淡入淡出区间内。",
            "",
            legacy_note,
            "",
            "目录说明：",
            f"  {layout.texture_relpath}       —— 天空贴图（3×2 六面）",
            f"  {layout.properties_relpath}    —— 天空参数",
            "  cubemap/                          —— 六面独立 PNG（可选，游戏不读取）",
            "",
        ]
    )


def plan_pack(faces: dict[str, Image.Image], settings: PackSettings) -> PackPlan:
    """计算导出路径与预估大小，不写磁盘。"""
    issues = settings.validate()
    if issues:
        raise ImageError("；".join(issues))
    _check_faces(faces, settings.face_size)
    raw_name = str(settings.pack_name or "").strip()
    name = sanitize_pack_name(raw_name)
    if name != raw_name:
        raise ImageError(
            "资源包名称不合法：不能包含 \\ / : * ? \" < > | 等字符，首尾不能有空格或句点"
        )
    layout = pack_layout_for(settings.mc_version)
    base = Path(settings.output_dir).expanduser() if settings.output_dir else Path.cwd() / "output"
    pack_dir = (base / name).resolve()
    zip_path = (base / f"{name}.zip").resolve()
    width = settings.face_size * 3
    height = settings.face_size * 2
    entries = list(_planned_entries(settings, layout))
    # 粗略估算：PNG 压缩后约为原始像素的 25%~40%，这里取 33% 再加配置与压缩包开销
    raw = width * height * 3
    estimated = int(raw * 0.33) + 8192
    return PackPlan(
        pack_dir=pack_dir,
        zip_path=zip_path,
        pack_format=int(settings.pack_format),
        face_size=settings.face_size,
        texture_width=width,
        texture_height=height,
        estimated_zip_size=estimated,
        entries=tuple(entries),
        layout=layout,
        zip_only=bool(settings.export_zip),
        pack_format_minor=int(settings.pack_format_minor),
    )


def _planned_entries(settings: PackSettings, layout: PackLayout | None = None) -> list[str]:
    layout = layout or pack_layout_for(settings.mc_version)
    entries = [
        PACK_MCMETA_NAME,
        "README.txt",
        layout.texture_relpath,
        layout.properties_relpath,
    ]
    if settings.export_faces:
        entries.extend(f"cubemap/{face}.png" for face in FACE_ORDER)
    return [zip_entry_name("", entry) for entry in entries]


def build_pack(
    faces: dict[str, Image.Image],
    settings: PackSettings,
    *,
    progress: ProgressCallback | None = None,
) -> BuildResult:
    """在磁盘上生成资源包目录，并按需打包成 ZIP。"""
    issues = settings.validate()
    if issues:
        raise ImageError("；".join(issues))
    _check_faces(faces, settings.face_size)
    plan = plan_pack(faces, settings)

    def report(value: int, message: str) -> None:
        if progress is not None:
            progress(max(0, min(100, value)), message)

    report(2, "正在准备输出目录…")
    output_base = plan.pack_dir.parent
    output_base.mkdir(parents=True, exist_ok=True)
    # 勾选「打包为 ZIP」时，源文件只作为临时产物，打完 ZIP 后清理掉，只留下 ZIP
    zip_only = bool(settings.export_zip)
    if zip_only and plan.pack_dir.exists():
        # 旧版本可能留下了同名资源包目录；ZIP 模式下不再保留源文件目录
        shutil.rmtree(plan.pack_dir, ignore_errors=True)
    if zip_only:
        build_dir = output_base / f".{plan.pack_dir.name}_building"
    else:
        build_dir = plan.pack_dir
    if build_dir.exists():
        shutil.rmtree(build_dir)
    build_dir.mkdir(parents=True, exist_ok=True)

    layout = plan.layout
    sky_dir = build_dir / layout.sky_dir
    sky_dir.mkdir(parents=True, exist_ok=True)

    report(10, "正在写入 pack.mcmeta…")
    mcmeta = build_pack_mcmeta(settings)
    _write_json(build_dir / PACK_MCMETA_NAME, mcmeta)
    (build_dir / "README.txt").write_text(
        _readme_text(settings, layout), encoding="utf-8"
    )

    report(25, "正在写入天空贴图…")
    texture = _compose_checked(faces, settings.face_size)
    save_png(texture, sky_dir / layout.texture_name)

    report(55, f"正在写入 {layout.properties_name}…")
    # source 始终指向同目录下的贴图文件名（1.8.9 为 ./sky1.png）
    properties = settings.sky.replace(source=f"./{layout.texture_name}")
    (sky_dir / layout.properties_name).write_text(
        sky_properties_text(properties), encoding="utf-8"
    )

    if settings.export_faces:
        report(70, "正在导出六面 PNG…")
        faces_dir = build_dir / "cubemap"
        faces_dir.mkdir(parents=True, exist_ok=True)
        for face in FACE_ORDER:
            save_png(ensure_rgb(faces[face]), faces_dir / f"{face}.png")

    files = tuple(sorted(path for path in build_dir.rglob("*") if path.is_file()))
    problems = validate_pack_structure(build_dir, settings)
    warnings = tuple(problems)

    zip_path: Path | None = None
    zip_size = 0
    if settings.export_zip:
        report(85, "正在打包 ZIP…")
        zip_path = plan.zip_path
        try:
            zip_size = create_zip(build_dir, zip_path)
        finally:
            if zip_only:
                shutil.rmtree(build_dir, ignore_errors=True)
        if zip_only:
            files = ()
            report(95, "已清理源文件，仅保留 ZIP…")

    report(100, "资源包生成完成")
    return BuildResult(
        pack_dir=output_base if zip_only else build_dir,
        zip_path=zip_path,
        pack_format=int(settings.pack_format),
        face_size=settings.face_size,
        files=files,
        zip_size=zip_size,
        warnings=warnings,
        layout_label=layout.label_zh,
        zip_only=zip_only,
        pack_format_minor=int(settings.pack_format_minor),
    )


def create_zip(pack_dir: str | Path, zip_path: str | Path) -> int:
    """把资源包目录打包成 ZIP（pack.mcmeta 位于压缩包根目录），返回字节数。"""
    source = Path(pack_dir)
    target = Path(zip_path)
    if not source.is_dir():
        raise ImageError(f"资源包目录不存在：{source}")
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        target.unlink()
    files = sorted(path for path in source.rglob("*") if path.is_file())
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for path in files:
            archive.write(path, arcname=path.relative_to(source).as_posix())
    return target.stat().st_size


def cts_face_filenames(source_stem: str) -> list[tuple[str, str]]:
    """按 CubeTheSphere 方位命名，返回 ``[(方位名, 文件名), ...]``。

    文件名形如 ``cloud1_bottom.png``、``cloud1_top.png``、``cloud1_back.png``、
    ``cloud1_left.png``、``cloud1_front.png``、``cloud1_right.png``。
    """
    stem = sanitize_file_stem(source_stem)
    return [(name, f"{stem}_{name}.png") for name in CTS_FACE_ORDER]


def cts_face_preview_text(source_stem: str) -> str:
    """界面上展示用的示例文件名（两行，避免过长）。"""
    names = [filename for _, filename in cts_face_filenames(source_stem)]
    return "、".join(names[:3]) + " …\n" + "、".join(names[3:])


def export_cts_faces(
    faces: dict[str, Image.Image],
    output_dir: str | Path,
    source_stem: str = "",
) -> list[Path]:
    """把六面图按 CTS 方位命名导出到 ``output_dir``。

    输出文件名为 ``{源文件名}_{方位名}.png``，方位名依次为
    bottom / top / back / left / front / right（与 CubeTheSphere 一致）。
    返回写出的文件路径列表。
    """
    problems = validate_faces_dict(faces)
    if problems:
        raise ImageError("；".join(problems))
    if not str(output_dir).strip():
        raise ImageError("请先选择输出目录")
    target = Path(output_dir)
    if target.exists() and not target.is_dir():
        raise ImageError(f"输出路径已存在且不是文件夹：{target}")
    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise ImageError(f"无法创建输出目录：{target}（{exc}）") from exc

    written: list[Path] = []
    for cts_name, filename in cts_face_filenames(source_stem):
        face = CTS_FACE_FOR_NAME[cts_name]
        path = target / filename
        try:
            save_png(ensure_rgb(faces[face]), path)
        except OSError as exc:
            raise ImageError(f"写入六面图失败：{path}（{exc}）") from exc
        written.append(path)
    return written


def validate_pack_structure(pack_dir: str | Path, settings: PackSettings | None = None) -> list[str]:
    """检查资源包目录结构是否完整，返回问题列表（空列表表示通过）。"""
    root = Path(pack_dir)
    problems: list[str] = []
    if not root.is_dir():
        return [f"资源包目录不存在：{root}"]

    mcmeta_path = root / PACK_MCMETA_NAME
    if not mcmeta_path.is_file():
        problems.append("缺少 pack.mcmeta")
    else:
        try:
            meta = json.loads(mcmeta_path.read_text(encoding="utf-8"))
            pack = meta.get("pack", {})
            has_legacy = isinstance(pack.get("pack_format"), int)
            has_modern = pack.get("min_format") is not None and pack.get("max_format") is not None
            if not has_legacy and not has_modern:
                problems.append("pack.mcmeta 缺少 pack_format 或 min_format/max_format")
            if not str(pack.get("description", "")).strip():
                problems.append("pack.mcmeta 缺少 description")
            if settings is not None:
                if int(settings.pack_format) >= MODERN_PACK_FORMAT_SCHEME_MIN:
                    expected = [int(settings.pack_format), int(settings.pack_format_minor)]
                    if pack.get("min_format") != expected:
                        problems.append(
                            f"pack.mcmeta 的 min_format={pack.get('min_format')} 与设置 {expected} 不一致"
                        )
                elif pack.get("pack_format") != settings.pack_format:
                    problems.append(
                        f"pack.mcmeta 的 pack_format={pack.get('pack_format')} 与设置 {settings.pack_format} 不一致"
                    )
        except (OSError, json.JSONDecodeError) as exc:
            problems.append(f"pack.mcmeta 无法解析：{exc}")

    layout = pack_layout_for(settings.mc_version) if settings is not None else MODERN_SKY_LAYOUT
    sky_dir = root / layout.sky_dir
    texture = sky_dir / layout.texture_name
    props = sky_dir / layout.properties_name
    if not texture.is_file():
        problems.append(f"缺少 {layout.texture_relpath}")
    if not props.is_file():
        problems.append(f"缺少 {layout.properties_relpath}")
    if texture.is_file() and settings is not None:
        try:
            with Image.open(texture) as image:
                expected = (settings.face_size * 3, settings.face_size * 2)
                if image.size != expected:
                    problems.append(
                        f"{layout.texture_name} 尺寸 {image.size[0]}×{image.size[1]} 与预期 "
                        f"{expected[0]}×{expected[1]} 不一致"
                    )
        except OSError as exc:
            problems.append(f"{layout.texture_name} 无法读取：{exc}")
    if props.is_file():
        text = props.read_text(encoding="utf-8", errors="replace")
        if "source=" not in text:
            problems.append(f"{layout.properties_name} 缺少 source 配置")
        else:
            source_value = ""
            for line in text.splitlines():
                stripped = line.strip()
                if stripped.startswith("source="):
                    source_value = stripped.partition("=")[2].strip()
                    break
            if source_value and Path(source_value).name != layout.texture_name:
                problems.append(
                    f"{layout.properties_name} 的 source 指向 {source_value}，"
                    f"与布局要求的 {layout.texture_name} 不一致"
                )
    return problems


def _check_faces(faces: dict[str, Image.Image], face_size: int) -> None:
    missing = validate_faces_dict(faces, face_size)
    if missing:
        raise ImageError(missing[0])


def _compose_checked(faces: dict[str, Image.Image], face_size: int) -> Image.Image:
    from .cubemap import compose_sky_texture

    return compose_sky_texture(faces, face_size)


def _write_json(path: Path, payload: dict) -> None:
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
