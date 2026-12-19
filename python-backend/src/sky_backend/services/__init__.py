"""服务门面：进程边界上的稳定 API（文件路径输入、结构化输出、无 Qt）。"""

from __future__ import annotations

from .adjust import crop_to_file, stretch_to_file, suggested_crop, target_size_for_aspect
from .convert import FACES_DIR_NAME, SKY_FILE_NAME, convert_to_directory
from .inspect import inspect_image
from .layers import KEEP_FILES as LAYERS_KEEP_FILES
from .layers import MAX_LAYERS as LAYERS_MAX_LAYERS
from .layers import compose_layers
from .pack import (
    build_pack_from_file,
    export_cts_faces_from_file,
    plan_pack_from_file,
)
from .random_image import CATEGORIES as RANDOM_IMAGE_CATEGORIES
from .random_image import SOURCES as RANDOM_IMAGE_SOURCES
from .random_image import category_support, fetch_random_image
from .recolor import MODES as RECOLOR_MODES
from .recolor import recolor_image
from .results import (
    AdjustResult,
    ComposeLayersResult,
    ConvertResult,
    CtsExportResult,
    InspectResult,
    PackPlanResult,
    PackResult,
    RandomImageResult,
)

__all__ = [
    "FACES_DIR_NAME",
    "SKY_FILE_NAME",
    "LAYERS_KEEP_FILES",
    "LAYERS_MAX_LAYERS",
    "RANDOM_IMAGE_CATEGORIES",
    "RANDOM_IMAGE_SOURCES",
    "RECOLOR_MODES",
    "AdjustResult",
    "ComposeLayersResult",
    "ConvertResult",
    "CtsExportResult",
    "InspectResult",
    "PackPlanResult",
    "PackResult",
    "RandomImageResult",
    "build_pack_from_file",
    "category_support",
    "compose_layers",
    "convert_to_directory",
    "crop_to_file",
    "export_cts_faces_from_file",
    "fetch_random_image",
    "inspect_image",
    "plan_pack_from_file",
    "recolor_image",
    "stretch_to_file",
    "suggested_crop",
    "target_size_for_aspect",
]
