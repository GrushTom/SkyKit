"""服务层返回结构（全部可 JSON 序列化）。

字段是进程边界上的稳定契约：路径使用绝对字符串，数值不做隐式取整，
以便后续 JSON Lines 协议直接复用；未来改名需保持向后兼容或升协议版本。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


def _edge_dict(edge: Any) -> dict[str, Any]:
    """把 ``core.cubemap.SeamEdge`` 转成可序列化 dict。"""
    return {
        "face_a": edge.face_a,
        "edge_a": edge.edge_a,
        "face_b": edge.face_b,
        "edge_b": getattr(edge, "edge_b", ""),
        "mean_diff": round(float(edge.mean_diff), 4),
        "max_diff": int(edge.max_diff),
    }


@dataclass(frozen=True)
class InspectResult:
    """图片导入检测结果（对应 UI 的「导入即分析」）。"""

    path: str
    format: str
    width: int
    height: int
    aspect_ratio: float
    kind: str
    kind_label: str
    confidence: float
    needs_user_choice: bool
    suggested_face_size: int
    is_custom_sky: bool
    notes: tuple[str, ...] = ()
    reasons: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "path": self.path,
            "format": self.format,
            "width": self.width,
            "height": self.height,
            "aspect_ratio": round(self.aspect_ratio, 6),
            "kind": self.kind,
            "kind_label": self.kind_label,
            "confidence": round(self.confidence, 6),
            "needs_user_choice": self.needs_user_choice,
            "suggested_face_size": self.suggested_face_size,
            "is_custom_sky": self.is_custom_sky,
            "notes": list(self.notes),
            "reasons": list(self.reasons),
        }


@dataclass(frozen=True)
class ConvertResult:
    """一次转换的路径化结果（面与总图写到工作目录）。"""

    source: str
    output_dir: str
    kind: str
    kind_label: str
    face_size: int
    texture_width: int
    texture_height: int
    face_paths: dict[str, str] = field(default_factory=dict)
    sky_path: str | None = None
    seam_score: float = 0.0
    seams: tuple[dict[str, Any], ...] = ()
    supersample: int = 1
    notes: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "output_dir": self.output_dir,
            "kind": self.kind,
            "kind_label": self.kind_label,
            "face_size": self.face_size,
            "texture_width": self.texture_width,
            "texture_height": self.texture_height,
            "face_paths": dict(self.face_paths),
            "sky_path": self.sky_path,
            "seam_score": round(self.seam_score, 4),
            "seams": [dict(item) for item in self.seams],
            "supersample": self.supersample,
            "notes": list(self.notes),
        }


@dataclass(frozen=True)
class PackPlanResult:
    """资源包导出预估（不写盘）。"""

    pack_dir: str
    zip_path: str
    pack_format: int
    face_size: int
    texture_width: int
    texture_height: int
    estimated_zip_size: int
    layout: str
    layout_label: str
    zip_only: bool
    entries: tuple[str, ...] = ()
    #: 资源包格式次版本（1.21.9+ 才有，例如 26.3 = 97.1）
    pack_format_minor: int = 0

    @property
    def pack_format_text(self) -> str:
        return f"{self.pack_format}.{self.pack_format_minor}" if self.pack_format_minor else str(self.pack_format)

    def to_dict(self) -> dict[str, Any]:
        return {
            "pack_dir": self.pack_dir,
            "zip_path": self.zip_path,
            "pack_format": self.pack_format,
            "pack_format_minor": self.pack_format_minor,
            "pack_format_text": self.pack_format_text,
            "face_size": self.face_size,
            "texture_width": self.texture_width,
            "texture_height": self.texture_height,
            "estimated_zip_size": self.estimated_zip_size,
            "layout": self.layout,
            "layout_label": self.layout_label,
            "zip_only": self.zip_only,
            "entries": list(self.entries),
        }


@dataclass(frozen=True)
class PackResult:
    """资源包构建结果（兼容旧 ``BuildResult`` 语义）。"""

    pack_dir: str
    zip_path: str
    pack_format: int
    face_size: int
    layout: str
    layout_label: str
    files: tuple[str, ...] = ()
    zip_size: int = 0
    warnings: tuple[str, ...] = ()
    zip_only: bool = False
    #: 资源包格式次版本（1.21.9+ 才有）
    pack_format_minor: int = 0

    @property
    def pack_format_text(self) -> str:
        return f"{self.pack_format}.{self.pack_format_minor}" if self.pack_format_minor else str(self.pack_format)

    def to_dict(self) -> dict[str, Any]:
        return {
            "pack_dir": self.pack_dir,
            "zip_path": self.zip_path,
            "pack_format": self.pack_format,
            "pack_format_minor": self.pack_format_minor,
            "pack_format_text": self.pack_format_text,
            "face_size": self.face_size,
            "layout": self.layout,
            "layout_label": self.layout_label,
            "files": list(self.files),
            "zip_size": self.zip_size,
            "warnings": list(self.warnings),
            "zip_only": self.zip_only,
        }


@dataclass(frozen=True)
class CtsExportResult:
    """CTS（bottom/top/back/left/front/right）六面导出结果。"""

    source: str
    output_dir: str
    source_stem: str
    faces: tuple[dict[str, str], ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "output_dir": self.output_dir,
            "source_stem": self.source_stem,
            "faces": [dict(item) for item in self.faces],
        }


@dataclass(frozen=True)
class RandomImageResult:
    """随机出图结果：本地已校验的图片路径 + 来源信息。"""

    path: str
    source_id: str
    source_label: str
    source_url: str
    format: str
    original_format: str
    width: int
    height: int
    bytes: int
    category: str = "random"
    category_label: str = "不限"
    content_type: str = ""
    converted: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "path": self.path,
            "source_id": self.source_id,
            "source_label": self.source_label,
            "source_url": self.source_url,
            "category": self.category,
            "category_label": self.category_label,
            "format": self.format,
            "original_format": self.original_format,
            "width": self.width,
            "height": self.height,
            "bytes": self.bytes,
            "content_type": self.content_type,
            "converted": self.converted,
        }


@dataclass(frozen=True)
class ComposeLayersResult:
    """图层合成结果：2:1 全景合成图写入工作目录后的路径与尺寸。"""

    path: str
    base: str
    width: int
    height: int
    layer_count: int
    bytes: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "path": self.path,
            "base": self.base,
            "width": self.width,
            "height": self.height,
            "layer_count": self.layer_count,
            "bytes": self.bytes,
        }


@dataclass(frozen=True)
class AdjustResult:
    """裁剪/缩放结果（写盘后返回路径与尺寸）。"""

    source: str
    output: str
    width: int
    height: int
    mode: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "output": self.output,
            "width": self.width,
            "height": self.height,
            "mode": self.mode,
        }
