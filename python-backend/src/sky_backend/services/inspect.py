"""图片导入检测服务：文件路径 → 检测元数据（不写盘）。"""

from __future__ import annotations

from pathlib import Path

from ..core.image_detector import detect_image
from ..core.image_loader import load_image
from ..errors import translate_image_error
from .results import InspectResult


def inspect_image(path: str | Path) -> InspectResult:
    """加载并分析一张图片，返回类型/比例/置信度/建议分辨率等元数据。

    与旧 GUI 的「导入即分析」完全一致：同一份 ``load_image`` + ``detect_image``。
    失败时抛出带稳定错误码的 :class:`~sky_backend.errors.BackendError`。
    """
    try:
        loaded = load_image(path)
        detection = detect_image(loaded.image)
    except Exception as exc:  # noqa: BLE001 - 统一转换为服务层错误
        raise translate_image_error(exc) from exc

    return InspectResult(
        path=str(Path(loaded.path) if loaded.path else Path(str(path))),
        format=loaded.format,
        width=loaded.width,
        height=loaded.height,
        aspect_ratio=loaded.aspect_ratio,
        kind=detection.kind.value,
        kind_label=detection.kind_label,
        confidence=detection.confidence,
        needs_user_choice=detection.needs_user_choice,
        suggested_face_size=detection.suggested_face_size,
        is_custom_sky=detection.is_custom_sky,
        notes=tuple(detection.notes),
        reasons=tuple(detection.reasons),
    )
