"""JSON Lines 协议端到端测试（真实子进程，stdio 管道）。"""

from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable

import pytest

import backend_images

BACKEND_SRC = Path(__file__).resolve().parents[1] / "src"
PROTOCOL_VERSION = 1


class Session:
    """驱动 ``python -m sky_backend serve`` 的测试客户端。"""

    def __init__(self) -> None:
        env = os.environ.copy()
        env["PYTHONPATH"] = str(BACKEND_SRC)
        env["PYTHONIOENCODING"] = "utf-8"
        self.proc = subprocess.Popen(
            [sys.executable, "-u", "-m", "sky_backend", "serve"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
            env=env,
        )
        self.raw_lines: list[str] = []
        self.messages: list[dict[str, Any]] = []
        self._pending: list[dict[str, Any]] = []
        self._queue: queue.Queue[str] = queue.Queue()
        self._stderr_lines: list[str] = []
        self._reader = threading.Thread(target=self._read_stdout, daemon=True)
        self._reader.start()
        self._stderr_reader = threading.Thread(target=self._read_stderr, daemon=True)
        self._stderr_reader.start()

    # -- 进程 I/O ---------------------------------------------------------

    def _read_stdout(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            self._queue.put(line)
        self._queue.put("__EOF__")

    def _read_stderr(self) -> None:
        assert self.proc.stderr is not None
        for line in self.proc.stderr:
            self._stderr_lines.append(line.rstrip("\n"))

    def send_raw(self, text: str) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(text + "\n")
        self.proc.stdin.flush()

    def send(self, payload: dict[str, Any]) -> None:
        self.send_raw(json.dumps(payload, ensure_ascii=False))

    def request(
        self,
        method: str,
        params: dict[str, Any] | None = None,
        *,
        request_id: str,
        task_id: str | None = None,
    ) -> None:
        message: dict[str, Any] = {
            "protocol_version": PROTOCOL_VERSION,
            "type": "request",
            "request_id": request_id,
            "method": method,
            "params": params or {},
        }
        if task_id is not None:
            message["task_id"] = task_id
        self.send(message)

    def recv(
        self,
        *,
        timeout: float = 30.0,
        predicate: Callable[[dict[str, Any]], bool] | None = None,
    ) -> dict[str, Any]:
        """读取下一条满足 predicate 的消息；不匹配的消息保留在 _pending。"""
        for index, message in enumerate(self._pending):
            if predicate is None or predicate(message):
                return self._pending.pop(index)

        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(f"等待协议消息超时（已收到 {len(self.messages)} 条）")
            try:
                raw = self._queue.get(timeout=remaining)
            except queue.Empty as exc:  # pragma: no cover - 防御性
                raise TimeoutError("等待协议消息超时") from exc
            if raw == "__EOF__":
                raise EOFError(
                    f"后端进程提前退出，退出码 {self.proc.poll()}；stderr={self.stderr_text()}"
                )
            self.raw_lines.append(raw)
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError as exc:  # pragma: no cover - 协议纯净性失败
                raise AssertionError(f"stdout 出现非 JSON 行：{raw!r}") from exc
            assert isinstance(payload, dict), payload
            self.messages.append(payload)
            if predicate is None or predicate(payload):
                return payload
            self._pending.append(payload)

    def wait_response(self, request_id: str, *, timeout: float = 120.0) -> dict[str, Any]:
        return self.recv(
            timeout=timeout,
            predicate=lambda message: message.get("type") == "response"
            and message.get("request_id") == request_id,
        )

    def collect_events(
        self,
        task_id: str,
        *,
        until_response: str,
        timeout: float = 120.0,
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        """收集某个 task 的进度事件，直到指定请求的响应出现。"""
        events: list[dict[str, Any]] = []
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("收集事件超时")
            message = self.recv(
                timeout=remaining,
                predicate=lambda payload: (
                    payload.get("type") == "event"
                    and payload.get("task_id") == task_id
                )
                or (
                    payload.get("type") == "response"
                    and payload.get("request_id") == until_response
                ),
            )
            if message.get("type") == "event":
                events.append(message)
            else:
                return events, message

    # -- 生命周期 ---------------------------------------------------------

    def shutdown(
        self, *, request_id: str = "shutdown-1", timeout: float = 60.0
    ) -> dict[str, Any]:
        self.request("shutdown", request_id=request_id)
        return self.wait_response(request_id, timeout=timeout)

    def stderr_text(self) -> str:
        return "\n".join(self._stderr_lines[-80:])

    def close(self) -> None:
        try:
            if self.proc.poll() is None:
                self.proc.stdin.close()  # type: ignore[union-attr]
                try:
                    self.proc.wait(timeout=15)
                except subprocess.TimeoutExpired:  # pragma: no cover
                    self.proc.kill()
                    self.proc.wait(timeout=5)
        finally:
            self._reader.join(timeout=5)
            self._stderr_reader.join(timeout=5)


@pytest.fixture()
def session() -> Session:
    client = Session()
    try:
        yield client
    finally:
        client.close()


@pytest.fixture(scope="module")
def pano(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("protocol") / "pano.png"
    backend_images.write_equirect(path, width=512, height=256)
    return path


@pytest.fixture(scope="module")
def big_pano(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("protocol-big") / "pano-big.png"
    backend_images.write_equirect(path, width=2048, height=1024)
    return path


def test_health(session: Session) -> None:
    session.request("health", request_id="r-health")
    response = session.wait_response("r-health")
    assert response["ok"] is True
    assert response["protocol_version"] == PROTOCOL_VERSION
    result = response["result"]
    assert result["service"] == "sky_backend"
    assert result["qt_required"] is False
    assert result["protocol_version"] == PROTOCOL_VERSION
    assert "inspect_image" in result["methods"]


def test_malformed_json_does_not_break_stream(session: Session) -> None:
    session.send_raw("{not valid json")
    error = session.recv(predicate=lambda message: message.get("type") == "response")
    assert error["ok"] is False
    assert error["error"]["code"] == "INVALID_REQUEST"
    assert error["request_id"] is None

    session.request("health", request_id="r-health-after-bad")
    response = session.wait_response("r-health-after-bad")
    assert response["ok"] is True


def test_non_object_payload_rejected(session: Session) -> None:
    session.send_raw("[1, 2, 3]")
    error = session.recv(predicate=lambda message: message.get("type") == "response")
    assert error["error"]["code"] == "INVALID_REQUEST"


def test_unsupported_protocol_version(session: Session) -> None:
    session.send(
        {
            "protocol_version": 999,
            "type": "request",
            "request_id": "r-version",
            "method": "health",
            "params": {},
        }
    )
    response = session.recv(
        predicate=lambda message: message.get("type") == "response"
        and message.get("request_id") is None
    )
    assert response["ok"] is False
    assert response["error"]["code"] == "UNSUPPORTED_PROTOCOL_VERSION"


def test_unknown_method(session: Session) -> None:
    session.request("no_such_method", request_id="r-unknown")
    response = session.wait_response("r-unknown")
    assert response["ok"] is False
    assert response["error"]["code"] == "UNKNOWN_METHOD"


def test_invalid_params_rejected(session: Session, pano: Path, tmp_path: Path) -> None:
    session.request(
        "convert_image",
        {"path": str(pano)},  # 缺 output_dir
        request_id="r-missing",
    )
    missing = session.wait_response("r-missing")
    assert missing["error"]["code"] == "INVALID_ARGUMENT"

    session.request(
        "convert_image",
        {"path": str(pano), "output_dir": str(tmp_path / "x"), "face_size": 300},
        request_id="r-bad-face",
    )
    bad_face = session.wait_response("r-bad-face")
    assert bad_face["error"]["code"] == "INVALID_ARGUMENT"
    assert "face_size" in bad_face["error"]["message"]

    session.request(
        "convert_image",
        {"path": str(pano), "output_dir": str(tmp_path / "x"), "surprise": 1},
        request_id="r-unknown-param",
    )
    unknown = session.wait_response("r-unknown-param")
    assert unknown["error"]["code"] == "INVALID_ARGUMENT"
    assert "surprise" in unknown["error"]["message"]


def test_inspect_image(session: Session, pano: Path) -> None:
    session.request("inspect_image", {"path": str(pano)}, request_id="r-inspect")
    response = session.wait_response("r-inspect")
    assert response["ok"] is True
    result = response["result"]
    assert (result["width"], result["height"]) == (512, 256)
    assert result["kind"] == "equirectangular"
    assert result["needs_user_choice"] is False


def test_convert_image_streams_progress(
    session: Session, pano: Path, tmp_path: Path
) -> None:
    output = tmp_path / "converted"
    session.request(
        "convert_image",
        {
            "path": str(pano),
            "output_dir": str(output),
            "face_size": 256,
        },
        request_id="r-convert",
        task_id="t-convert",
    )
    events, response = session.collect_events("t-convert", until_response="r-convert")
    assert response["ok"] is True
    assert response["task_id"] == "t-convert"
    assert len(events) >= 2
    progress_values = [event["data"]["progress"] for event in events]
    assert progress_values == sorted(progress_values)
    assert progress_values[-1] >= 90
    assert all(event["data"]["stage"] == "convert" for event in events)
    result = response["result"]
    assert result["face_size"] == 256
    assert (result["texture_width"], result["texture_height"]) == (768, 512)
    assert (output / "sky.png").exists()
    assert len(result["face_paths"]) == 6


def test_duplicate_request_id_rejected(
    session: Session, big_pano: Path, tmp_path: Path
) -> None:
    params = {
        "path": str(big_pano),
        "output_dir": str(tmp_path / "dup"),
        "face_size": 1024,
    }
    session.request("convert_image", params, request_id="r-dup", task_id="t-dup")
    # 等任务真正开始（拿到第一条进度事件）后再发同 ID 请求。
    session.recv(predicate=lambda message: message.get("type") == "event")
    session.send(
        {
            "protocol_version": PROTOCOL_VERSION,
            "type": "request",
            "request_id": "r-dup",
            "method": "health",
            "params": {},
        }
    )
    duplicate = session.recv(
        predicate=lambda message: message.get("type") == "response"
        and message.get("request_id") == "r-dup"
        and message.get("ok") is False
    )
    assert duplicate["error"]["code"] == "DUPLICATE_REQUEST_ID"
    # 收尾：取消长任务，避免测试阻塞。
    session.request("cancel_task", {"task_id": "t-dup"}, request_id="r-dup-cancel")
    session.wait_response("r-dup-cancel")
    session.recv(
        predicate=lambda message: message.get("type") == "response"
        and message.get("request_id") == "r-dup"
        and message.get("task_id") == "t-dup"
        and message.get("ok") is False
    )


def test_cancel_task(session: Session, big_pano: Path, tmp_path: Path) -> None:
    session.request(
        "convert_image",
        {
            "path": str(big_pano),
            "output_dir": str(tmp_path / "cancel"),
            "face_size": 1024,
        },
        request_id="r-cancel",
        task_id="t-cancel",
    )
    session.recv(predicate=lambda message: message.get("type") == "event")
    session.request("cancel_task", {"task_id": "t-cancel"}, request_id="r-cancel-ack")
    ack = session.wait_response("r-cancel-ack")
    assert ack["ok"] is True
    assert ack["result"]["cancel_requested"] is True

    cancelled = session.recv(
        predicate=lambda message: message.get("type") == "response"
        and message.get("request_id") == "r-cancel"
        and message.get("task_id") == "t-cancel"
    )
    assert cancelled["ok"] is False
    assert cancelled["error"]["code"] == "CANCELLED"

    # 取消后服务器仍可继续服务。
    session.request("health", request_id="r-after-cancel")
    assert session.wait_response("r-after-cancel")["ok"] is True


def test_cancel_unknown_task(session: Session) -> None:
    session.request(
        "cancel_task", {"task_id": "t-missing"}, request_id="r-cancel-missing"
    )
    response = session.wait_response("r-cancel-missing")
    assert response["ok"] is False
    assert response["error"]["code"] == "TASK_NOT_FOUND"


def test_build_pack_legacy_zip_only(
    session: Session, pano: Path, tmp_path: Path
) -> None:
    output = tmp_path / "pack-out"
    session.request(
        "build_pack",
        {
            "path": str(pano),
            "output_dir": str(output),
            "face_size": 256,
            "pack_name": "ProtoPack",
            "mc_version": "1.8.9",
        },
        request_id="r-build",
        task_id="t-build",
    )
    events, response = session.collect_events("t-build", until_response="r-build")
    assert response["ok"] is True, response
    result = response["result"]
    assert result["pack_format"] == 1
    assert result["zip_only"] is True
    assert result["layout"].endswith("assets/minecraft/mcpatcher/sky/world0")
    zip_path = Path(result["zip_path"])
    assert zip_path.exists()
    assert output.exists()
    assert [item.name for item in output.iterdir()] == [zip_path.name]
    assert any(event["data"]["stage"] == "pack" for event in events)


def test_export_faces_cts(session: Session, pano: Path, tmp_path: Path) -> None:
    output = tmp_path / "cts"
    session.request(
        "export_faces",
        {
            "path": str(pano),
            "output_dir": str(output),
            "face_size": 256,
            "source_stem": "cloud1",
        },
        request_id="r-cts",
        task_id="t-cts",
    )
    _, response = session.collect_events("t-cts", until_response="r-cts")
    assert response["ok"] is True, response
    result = response["result"]
    names = [face["name"] for face in result["faces"]]
    assert names == ["bottom", "top", "back", "left", "front", "right"]
    for face in result["faces"]:
        assert Path(face["path"]).name == f"cloud1_{face['name']}.png"
        assert Path(face["path"]).exists()


def test_shutdown_graceful(pano: Path) -> None:
    session = Session()
    try:
        session.request(
            "inspect_image", {"path": str(pano)}, request_id="r-before-shutdown"
        )
        assert session.wait_response("r-before-shutdown")["ok"] is True
        response = session.shutdown()
        assert response["ok"] is True
        assert response["result"]["shutting_down"] is True
        code = session.proc.wait(timeout=30)
        assert code == 0
        assert session.raw_lines
    finally:
        session.close()


def test_stdout_is_protocol_only(pano: Path, tmp_path: Path) -> None:
    session = Session()
    try:
        session.request("health", request_id="r-pure")
        session.wait_response("r-pure")
        session.request(
            "convert_image",
            {
                "path": str(pano),
                "output_dir": str(tmp_path / "pure"),
                "face_size": 256,
            },
            request_id="r-pure-convert",
        )
        session.recv(
            predicate=lambda message: message.get("type") == "response"
            and message.get("request_id") == "r-pure-convert"
        )
        assert len(session.raw_lines) == len(session.messages)
        for message in session.messages:
            assert message["protocol_version"] == PROTOCOL_VERSION
            assert message["type"] in {"response", "event"}
    finally:
        try:
            session.shutdown()
        except Exception:  # pragma: no cover - 收尾失败不掩盖断言
            pass
        session.close()


def test_concurrent_requests(session: Session, pano: Path, tmp_path: Path) -> None:
    for index in range(2):
        session.request(
            "convert_image",
            {
                "path": str(pano),
                "output_dir": str(tmp_path / f"concurrent-{index}"),
                "face_size": 256,
            },
            request_id=f"r-concurrent-{index}",
            task_id=f"t-concurrent-{index}",
        )
    first = session.wait_response("r-concurrent-0")
    second = session.wait_response("r-concurrent-1")
    assert first["ok"] is True, first
    assert second["ok"] is True, second
