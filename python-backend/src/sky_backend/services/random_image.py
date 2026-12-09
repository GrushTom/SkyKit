"""随机出图：从固定白名单站点抓取一张图片，校验可解码后落到工作目录。

安全边界：本模块只接受 :data:`SOURCES` 中登记的 URL，不做任意地址抓取，
因此协议层参数无法被用来访问内网或任意主机。
"""

from __future__ import annotations

import io
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Sequence

from PIL import Image, UnidentifiedImageError

from ..core.image_loader import MAX_IMAGE_SIZE, MIN_IMAGE_SIZE
from ..errors import BackendError, translate_image_error
from ..utils.image_utils import human_size
from .results import RandomImageResult

#: 单张图片的下载上限（防御超大响应）。
MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024
#: 单次下载的网络超时（秒）。
DOWNLOAD_TIMEOUT = 20.0
#: 可直接落盘的格式 → 扩展名；其余格式统一转成 PNG。
_DIRECT_EXTS: dict[str, str] = {"PNG": ".png", "JPEG": ".jpg", "WEBP": ".webp"}
#: 抓取目录里最多保留多少个文件（按修改时间从新到旧）。
KEEP_FILES = 24

_USER_AGENT = "Mozilla/5.0 (compatible; SkyKit/random-image; +https://github.com/QingZhuanXin/mcSkyOverlayMaker)"


@dataclass(frozen=True)
class RandomSource:
    """一个可用的随机图源。"""

    id: str
    label: str
    url: str

    def to_dict(self) -> dict[str, str]:
        return {"id": self.id, "label": self.label, "url": self.url}


#: 权威图源白名单（前端另有一份展示用副本，两处必须一致）。
SOURCES: tuple[RandomSource, ...] = (
    RandomSource("alcy", "t.alcy.cc · 二次元横图", "https://t.alcy.cc/pc"),
    RandomSource(
        "uapis",
        "uapis.cn · ACG 横图",
        "https://uapis.cn/api/v1/random/image?category=acg&type=pc",
    ),
    RandomSource("zhuqiy", "rimg.zhuqiy.top · 随机壁纸", "https://rimg.zhuqiy.top/api/random"),
    RandomSource("paugram", "api.paugram.com · 随机壁纸", "https://api.paugram.com/wallpaper/"),
)


def _resolve_source(source: str, allowed: Sequence[RandomSource]) -> RandomSource:
    wanted = source.strip()
    if not wanted:
        raise BackendError("INVALID_ARGUMENT", "缺少图源：source 不能为空")
    for item in allowed:
        if wanted in (item.id, item.url):
            return item
    raise BackendError(
        "SOURCE_NOT_ALLOWED",
        f"未登记的图源：{wanted}",
        {"allowed": [item.id for item in allowed]},
    )


def _download(url: str) -> tuple[bytes, str]:
    request = urllib.request.Request(url, headers={"User-Agent": _USER_AGENT, "Accept": "image/*"})
    try:
        with urllib.request.urlopen(request, timeout=DOWNLOAD_TIMEOUT) as response:
            content_type = (response.headers.get("Content-Type") or "").lower()
            chunks: list[bytes] = []
            total = 0
            while True:
                chunk = response.read(262144)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_DOWNLOAD_BYTES:
                    raise BackendError(
                        "IMAGE_TOO_LARGE",
                        f"图片超过下载上限（{human_size(MAX_DOWNLOAD_BYTES)}）",
                    )
                chunks.append(chunk)
    except BackendError:
        raise
    except urllib.error.HTTPError as exc:
        raise BackendError("NETWORK_FAILED", f"站点返回 HTTP {exc.code}：{exc.reason}") from exc
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", exc)
        raise BackendError("NETWORK_FAILED", f"无法连接图源：{reason}") from exc
    except TimeoutError as exc:
        raise BackendError("NETWORK_FAILED", "图源响应超时，请稍后重试") from exc
    except OSError as exc:
        raise BackendError("NETWORK_FAILED", f"网络请求失败：{exc}") from exc

    data = b"".join(chunks)
    if not data:
        raise BackendError("NETWORK_FAILED", "图源返回了空内容")
    return data, content_type


def _probe(data: bytes) -> tuple[str, int, int]:
    """用 Pillow 校验并返回 (format, width, height)。"""
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.load()
            return (probe.format or "PNG").upper(), probe.width, probe.height
    except UnidentifiedImageError as exc:
        raise BackendError("INVALID_IMAGE", "图源返回的不是可识别的图片") from exc
    except Image.DecompressionBombError as exc:  # type: ignore[attr-defined]
        raise BackendError("IMAGE_TOO_LARGE", "图源图片尺寸超出安全范围") from exc
    except OSError as exc:
        raise BackendError("INVALID_IMAGE", f"图片解码失败：{exc}") from exc


def _save(data: bytes, output_dir: Path, stem: str, image_format: str) -> tuple[Path, str, bool]:
    """按格式落盘；非直存格式统一转 PNG。返回 (路径, 实际格式, 是否转码)。"""
    ext = _DIRECT_EXTS.get(image_format)
    if ext is not None:
        target = output_dir / f"{stem}{ext}"
        target.write_bytes(data)
        return target, image_format, False

    target = output_dir / f"{stem}.png"
    with Image.open(io.BytesIO(data)) as opened:
        opened.convert("RGB").save(target, "PNG")
    return target, "PNG", True


def _prune(output_dir: Path) -> None:
    try:
        files = sorted(
            (item for item in output_dir.iterdir() if item.is_file()),
            key=lambda item: item.stat().st_mtime,
            reverse=True,
        )
    except OSError:
        return
    for stale in files[KEEP_FILES:]:
        try:
            stale.unlink()
        except OSError:
            continue


def fetch_random_image(
    source: str,
    output_dir: str | Path,
    *,
    progress: Callable[[int, str], None] | None = None,
    allowed: Sequence[RandomSource] | None = None,
) -> RandomImageResult:
    """抓取一张随机图片到 ``output_dir``。

    ``source`` 可以是图源 id 或 URL；``allowed`` 仅供测试注入白名单。
    """
    sources = SOURCES if allowed is None else tuple(allowed)
    resolved = _resolve_source(source, sources)
    directory = Path(output_dir)
    try:
        directory.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise translate_image_error(exc, default="IO_ERROR") from exc

    _emit(progress, 10, f"连接 {resolved.label}")
    data, content_type = _download(resolved.url)

    _emit(progress, 55, "校验图片")
    image_format, width, height = _probe(data)
    if width < MIN_IMAGE_SIZE or height < MIN_IMAGE_SIZE:
        raise BackendError("IMAGE_TOO_SMALL", f"图源图片太小（{width}×{height}）")
    if width > MAX_IMAGE_SIZE or height > MAX_IMAGE_SIZE:
        raise BackendError("IMAGE_TOO_LARGE", f"图源图片过大（{width}×{height}）")

    _emit(progress, 80, "写入本地")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    stem = f"random-{resolved.id}-{stamp}"
    path, saved_format, converted = _save(data, directory, stem, image_format)
    _prune(directory)

    _emit(progress, 100, "已就绪")
    return RandomImageResult(
        path=str(path),
        source_id=resolved.id,
        source_label=resolved.label,
        source_url=resolved.url,
        format=saved_format,
        original_format=image_format,
        width=width,
        height=height,
        bytes=path.stat().st_size,
        content_type=content_type,
        converted=converted,
    )


def _emit(progress: Callable[[int, str], None] | None, percent: int, message: str) -> None:
    if progress is not None:
        progress(percent, message)


__all__ = [
    "DOWNLOAD_TIMEOUT",
    "KEEP_FILES",
    "MAX_DOWNLOAD_BYTES",
    "SOURCES",
    "RandomSource",
    "fetch_random_image",
]
