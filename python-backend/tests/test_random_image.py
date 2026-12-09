"""随机出图服务的单元测试（本地 HTTP 服务器，不访问外网）。"""

from __future__ import annotations

import http.server
import io
import threading
from pathlib import Path
from typing import Iterator

import pytest
from PIL import Image

from sky_backend.errors import BackendError
from sky_backend.services import random_image as ri
from sky_backend.services.random_image import RandomSource, fetch_random_image


def _png_bytes(size: int = 64) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (size, size), (40, 90, 160)).save(buffer, "PNG")
    return buffer.getvalue()


def _jpeg_bytes(size: int = 96) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (size, size), (200, 140, 60)).save(buffer, "JPEG")
    return buffer.getvalue()


class _Handler(http.server.BaseHTTPRequestHandler):
    routes: dict[str, tuple[str, bytes]] = {}

    def do_GET(self) -> None:  # noqa: N802 - http.server 命名约定
        content_type, payload = self.routes.get(self.path, ("text/html", b"<html>nope</html>"))
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_args: object) -> None:  # 静默测试日志
        return


@pytest.fixture()
def server() -> Iterator[str]:
    routes = {
        "/a.png": ("image/png", _png_bytes()),
        "/b.jpg": ("image/jpeg", _jpeg_bytes()),
        "/c.avif": ("image/avif", _avif_bytes()),
        "/huge.bin": ("application/octet-stream", b"0" * (2 * 1024 * 1024)),
        "/junk": ("text/html", b"<html>not an image</html>"),
    }
    handler = type("_TestHandler", (_Handler,), {"routes": routes})
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{httpd.server_address[1]}"
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


def _avif_bytes() -> bytes:
    buffer = io.BytesIO()
    try:
        Image.new("RGB", (48, 48), (90, 200, 120)).save(buffer, "AVIF")
    except (KeyError, OSError):  # 打包 Pillow 未带 AVIF 插件
        return b""
    return buffer.getvalue()


def _allow(base: str, *paths: str) -> tuple[RandomSource, ...]:
    return tuple(
        RandomSource(
            f"local{index}",
            f"本地图源 {index}",
            f"{base}{path}",
            {"random": f"{base}{path}"},
        )
        for index, path in enumerate(paths)
    )


def test_fetch_saves_image(tmp_path: Path, server: str) -> None:
    allowed = _allow(server, "/a.png")
    result = fetch_random_image("local0", tmp_path, allowed=allowed)

    saved = Path(result.path)
    assert saved.is_file()
    assert saved.suffix == ".png"
    assert saved.parent == tmp_path
    assert result.format == "PNG"
    assert result.converted is False
    assert (result.width, result.height) == (64, 64)
    assert result.bytes == saved.stat().st_size > 0
    assert result.source_label == "本地图源 0"


def test_fetch_accepts_url_instead_of_id(tmp_path: Path, server: str) -> None:
    allowed = _allow(server, "/b.jpg")
    result = fetch_random_image(f"{server}/b.jpg", tmp_path, allowed=allowed)
    assert Path(result.path).suffix == ".jpg"
    assert result.original_format == "JPEG"


def test_unknown_source_is_rejected(tmp_path: Path, server: str) -> None:
    allowed = _allow(server, "/a.png")
    with pytest.raises(BackendError) as excinfo:
        fetch_random_image("https://example.invalid/x.png", tmp_path, allowed=allowed)
    assert excinfo.value.code == "SOURCE_NOT_ALLOWED"


def test_junk_response_is_rejected(tmp_path: Path, server: str) -> None:
    allowed = _allow(server, "/junk")
    with pytest.raises(BackendError) as excinfo:
        fetch_random_image("local0", tmp_path, allowed=allowed)
    assert excinfo.value.code == "INVALID_IMAGE"


def test_download_limit_is_enforced(
    tmp_path: Path, server: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ri, "MAX_DOWNLOAD_BYTES", 64 * 1024)
    allowed = _allow(server, "/huge.bin")
    with pytest.raises(BackendError) as excinfo:
        fetch_random_image("local0", tmp_path, allowed=allowed)
    assert excinfo.value.code == "IMAGE_TOO_LARGE"


def test_network_failure_is_reported(tmp_path: Path) -> None:
    allowed = (
        RandomSource(
            "dead",
            "关闭的端口",
            "http://127.0.0.1:9/x.png",
            {"random": "http://127.0.0.1:9/x.png"},
        ),
    )
    with pytest.raises(BackendError) as excinfo:
        fetch_random_image("dead", tmp_path, allowed=allowed)
    assert excinfo.value.code == "NETWORK_FAILED"


def test_avif_is_transcoded_to_png(tmp_path: Path, server: str) -> None:
    if not _avif_bytes():
        pytest.skip("当前 Pillow 不支持 AVIF")
    allowed = _allow(server, "/c.avif")
    result = fetch_random_image("local0", tmp_path, allowed=allowed)
    assert Path(result.path).suffix == ".png"
    assert result.converted is True
    assert result.original_format == "AVIF"


def test_prune_keeps_newest_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ri, "KEEP_FILES", 3)
    created = []
    for index in range(6):
        path = tmp_path / f"random-test-{index}.png"
        path.write_bytes(_png_bytes(8))
        created.append(path)

    ri._prune(tmp_path)

    remaining = sorted(item.name for item in tmp_path.iterdir())
    assert len(remaining) == 3


def test_bundled_sources_are_https_and_unique() -> None:
    ids = [item.id for item in ri.SOURCES]
    urls = [item.url for item in ri.SOURCES]
    assert len(ids) == len(set(ids))
    assert len(urls) == len(set(urls))
    assert all(url.startswith("https://") for url in urls)
    for item in ri.SOURCES:
        assert item.variants, f"{item.id} 至少要有一个类型"
        assert all(url.startswith("https://") for url in item.variants.values())


def test_every_category_has_at_least_one_source() -> None:
    support = {entry["id"]: entry for entry in ri.category_support()}
    assert set(support) == {item.id for item in ri.CATEGORIES}
    for category, entry in support.items():
        assert entry["sources"], f"类型 {category} 没有任何图源"
        assert all(isinstance(name, str) and name for name in entry["sources"])


def test_category_routes_to_the_variant_url(tmp_path: Path, server: str) -> None:
    source = RandomSource(
        "multi",
        "多类型图源",
        f"{server}/a.png",
        {"random": f"{server}/a.png", "landscape": f"{server}/b.jpg"},
    )
    result = fetch_random_image(
        "multi", tmp_path, category="landscape", allowed=(source,)
    )
    assert result.category == "landscape"
    assert result.category_label == "风景"
    assert result.source_url == f"{server}/b.jpg"
    assert Path(result.path).suffix == ".jpg"


def test_unsupported_category_is_rejected(tmp_path: Path, server: str) -> None:
    allowed = _allow(server, "/a.png")
    with pytest.raises(BackendError) as excinfo:
        fetch_random_image("local0", tmp_path, category="ai", allowed=allowed)
    assert excinfo.value.code == "SOURCE_NOT_ALLOWED"


def test_unknown_category_is_rejected(tmp_path: Path, server: str) -> None:
    allowed = _allow(server, "/a.png")
    with pytest.raises(BackendError) as excinfo:
        fetch_random_image("local0", tmp_path, category="火星", allowed=allowed)
    assert excinfo.value.code == "INVALID_ARGUMENT"
