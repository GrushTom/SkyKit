"""图片加载与基础校验。"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageFile, ImageOps, UnidentifiedImageError

from ..utils.image_utils import (
    SUPPORTED_IMAGE_EXTS,
    ImageError,
    ensure_rgb,
    human_size,
)

#: 允许的最小图片尺寸（像素）
MIN_IMAGE_SIZE = 16
#: 允许的最大图片尺寸（像素，防止误载入超大文件导致内存耗尽）
MAX_IMAGE_SIZE = 32768

#: 容忍轻微损坏的 JPEG（常见于网上分享的全景图）
ImageFile.LOAD_TRUNCATED_IMAGES = True


@dataclass(frozen=True)
class LoadedImage:
    """已加载并转换为 RGB 的图片。"""

    path: Path | None
    image: Image.Image
    format: str

    @property
    def width(self) -> int:
        return self.image.width

    @property
    def height(self) -> int:
        return self.image.height

    @property
    def aspect_ratio(self) -> float:
        return self.width / self.height if self.height else 0.0

    @property
    def aspect_text(self) -> str:
        return f"{self.aspect_ratio:.2f}:1"

    @property
    def display_name(self) -> str:
        return self.path.name if self.path else "未命名图片"

    def summary_zh(self) -> str:
        """一行中文摘要，用于界面显示。"""
        source = str(self.path) if self.path else "内存图片"
        return f"{source}（{self.width}×{self.height} 像素，{self.aspect_text}）"


def load_image(path: str | Path | None) -> LoadedImage:
    """加载图片文件并做基础校验。

    所有异常统一转换为 :class:`ImageError`（中文消息），方便界面直接展示。
    """
    if path is None or str(path).strip() == "":
        raise ImageError("请选择要导入的图片文件")
    try:
        target = Path(path)
    except (TypeError, ValueError) as exc:
        raise ImageError(f"无效的图片路径：{path!r}") from exc

    if not target.exists():
        raise ImageError(f"图片文件不存在：{target}")
    if not target.is_file():
        raise ImageError(f"不是文件：{target}")
    if target.suffix.lower() not in SUPPORTED_IMAGE_EXTS:
        supported = " / ".join(ext.lstrip(".").upper() for ext in SUPPORTED_IMAGE_EXTS)
        raise ImageError(f"不支持的图片格式：{target.suffix or '无扩展名'}（支持 {supported}）")

    try:
        with Image.open(target) as opened:
            opened.load()
            fmt = (opened.format or target.suffix.lstrip(".")).upper()
            # 手机/相机拍摄的全景图常带 EXIF 方向标记，先按标记转正再处理
            oriented = ImageOps.exif_transpose(opened)
            width, height = oriented.size
            image = ensure_rgb(oriented)
    except UnidentifiedImageError as exc:
        raise ImageError(f"无法识别的图片文件（可能已损坏或不是图片）：{target.name}") from exc
    except Image.DecompressionBombError as exc:
        raise ImageError(
            f"图片尺寸过大，超出安全范围：{target.name}（请先裁剪/缩小后再导入）"
        ) from exc
    except OSError as exc:
        raise ImageError(f"读取图片失败：{target.name}（{exc}）") from exc

    _validate_size(width, height, target.name)
    return LoadedImage(path=target, image=image, format=fmt)


def load_pil(image: Image.Image, *, name: str | None = None) -> LoadedImage:
    """把内存中的 PIL 图片包装成 LoadedImage（用于测试/预览）。"""
    if image is None:
        raise ImageError("图片为空")
    rgb = ensure_rgb(image)
    _validate_size(rgb.width, rgb.height, name or "内存图片")
    return LoadedImage(path=Path(name) if name else None, image=rgb, format="PIL")


def describe_file(path: str | Path) -> str:
    """返回文件大小描述，失败时返回空字符串。"""
    try:
        return human_size(Path(path).stat().st_size)
    except OSError:
        return ""


def _validate_size(width: int, height: int, name: str) -> None:
    if width < MIN_IMAGE_SIZE or height < MIN_IMAGE_SIZE:
        raise ImageError(
            f"图片太小（{width}×{height}），至少需要 {MIN_IMAGE_SIZE}×{MIN_IMAGE_SIZE} 像素：{name}"
        )
    if width > MAX_IMAGE_SIZE or height > MAX_IMAGE_SIZE:
        raise ImageError(
            f"图片尺寸过大（{width}×{height}），最大支持 {MAX_IMAGE_SIZE}×{MAX_IMAGE_SIZE} 像素：{name}"
        )
