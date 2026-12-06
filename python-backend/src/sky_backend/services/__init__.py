"""服务门面：进程边界上的稳定 API（文件路径输入、结构化输出、无 Qt）。"""

from __future__ import annotations

from .adjust import crop_to_file, stretch_to_file, suggested_crop, target_size_for_aspect
from .convert import FACES_DIR_NAME, SKY_FILE_NAME, convert_to_directory
from .inspect import inspect_image
from .pack import (
    build_pack_from_file,
    export_cts_faces_from_file,
    plan_pack_from_file,
)
from .results import (
    AdjustResult,
    ConvertResult,
    CtsExportResult,
    InspectResult,
    PackPlanResult,
    PackResult,
)

__all__ = [
    "FACES_DIR_NAME",
    "SKY_FILE_NAME",
    "AdjustResult",
    "ConvertResult",
    "CtsExportResult",
    "InspectResult",
    "PackPlanResult",
    "PackResult",
    "build_pack_from_file",
    "convert_to_directory",
    "crop_to_file",
    "export_cts_faces_from_file",
    "inspect_image",
    "plan_pack_from_file",
    "stretch_to_file",
    "suggested_crop",
    "target_size_for_aspect",
]
