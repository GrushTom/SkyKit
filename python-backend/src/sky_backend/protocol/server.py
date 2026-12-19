"""JSON Lines 协议服务器：stdin 读请求，stdout 写响应/事件。

设计约束（见 ``docs/ai/04-python-protocol.md``）：

- stdout 只写协议消息；所有日志走 stderr；
- 每行一个完整 JSON 对象；坏行只产生一条错误响应，不影响后续；
- 长任务在独立线程执行，支持进度事件与协作式取消；
- ``shutdown`` 优雅退出：取消运行中的任务并等待线程收尾后再返回。
"""

from __future__ import annotations

import json
import logging
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import IO, Any

from ..errors import BackendError
from .methods import HANDLERS, TaskCancelled, TaskContext
from .spec import (
    ASYNC_METHODS,
    PROTOCOL_VERSION,
    EventMessage,
    RequestMessage,
    ResponseMessage,
    get_str,
    parse_request,
)

LOGGER = logging.getLogger("sky_backend.protocol")

#: 方法名 → 进度事件里的 stage 标签。
_METHOD_STAGES = {
    "convert_image": "convert",
    "plan_pack": "plan",
    "build_pack": "pack",
    "export_faces": "export",
    "adjust_image": "adjust",
    "inspect_image": "inspect",
    "random_image_fetch": "random",
    "recolor_image": "recolor",
    "layers_compose": "layers",
    "health": "health",
}

#: 单行最大字节数（防止畸形输入耗尽内存）。
MAX_LINE_BYTES = 1_048_576


def _error_payload(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"code": code, "message": message}
    if details:
        payload["details"] = details
    return payload


class _Writer:
    """串行化 stdout 写入，保证每行一个完整 JSON。"""

    def __init__(self, stream: IO[str]) -> None:
        self._stream = stream
        self._lock = threading.Lock()
        self.broken = False

    def write(self, payload: dict[str, Any]) -> None:
        if self.broken:
            return
        line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with self._lock:
            if self.broken:
                return
            try:
                self._stream.write(line + "\n")
                self._stream.flush()
            except (BrokenPipeError, ValueError, OSError):
                self.broken = True
                LOGGER.warning("stdout 已关闭，停止写入")


@dataclass
class _TaskRecord:
    task_id: str
    request_id: str
    method: str
    stage: str
    cancel_event: threading.Event = field(default_factory=threading.Event)
    last_progress: float = -1.0
    thread: threading.Thread | None = None


class ProtocolServer:
    """单进程 JSON Lines 服务端（供 Sidecar 或测试直接驱动）。"""

    def __init__(
        self,
        instream: IO[str],
        outstream: IO[str],
        *,
        max_workers: int = 2,
    ) -> None:
        self._instream = instream
        self._writer = _Writer(outstream)
        self._max_workers = max(1, int(max_workers))
        self._executor = ThreadPoolExecutor(
            max_workers=self._max_workers, thread_name_prefix="sky-task"
        )
        self._lock = threading.Lock()
        self._tasks: dict[str, _TaskRecord] = {}
        self._active_requests: set[str] = set()
        self._stopping = False

    # -- 生命周期 ---------------------------------------------------------

    def serve(self) -> int:
        """阻塞读取请求直到 EOF 或 shutdown；返回进程退出码。"""
        LOGGER.info("协议服务器启动（protocol_version=%s）", PROTOCOL_VERSION)
        try:
            for raw in self._instream:
                if self._stopping:
                    break
                self._handle_line(raw)
                if self._stopping:
                    break
            if not self._stopping:
                LOGGER.info("stdin 已关闭，准备退出")
        finally:
            self._cancel_all()
            try:
                self._executor.shutdown(wait=True, cancel_futures=True)
            except RuntimeError:  # pragma: no cover - shutdown 已执行
                pass
        LOGGER.info("协议服务器已退出")
        return 0

    def _cancel_all(self) -> None:
        with self._lock:
            records = list(self._tasks.values())
        for record in records:
            record.cancel_event.set()

    # -- 行处理 -----------------------------------------------------------

    def _handle_line(self, raw: str) -> None:
        line = raw.rstrip("\r\n")
        if not line.strip():
            return
        if len(line.encode("utf-8", errors="replace")) > MAX_LINE_BYTES:
            self._write_error(None, "INVALID_REQUEST", f"请求行超过 {MAX_LINE_BYTES} 字节上限")
            return

        try:
            payload = json.loads(line)
        except json.JSONDecodeError as exc:
            self._write_error(
                None,
                "INVALID_REQUEST",
                f"无法解析 JSON：{exc.msg}（第 {exc.lineno} 行第 {exc.colno} 列）",
            )
            return

        if isinstance(payload, dict) and isinstance(payload.get("type"), str) and payload["type"] == "shutdown":
            # 容忍只带 type 的关闭消息（便于调试工具），视作合法 shutdown 请求。
            payload = {
                "protocol_version": payload.get("protocol_version", PROTOCOL_VERSION),
                "type": "request",
                "request_id": payload.get("request_id") or "shutdown",
                "method": "shutdown",
            }

        try:
            request = parse_request(payload)
        except BackendError as exc:
            self._write_error(None, exc.code, exc.message, exc.details)
            return

        self._dispatch(request)

    def _dispatch(self, request: RequestMessage) -> None:
        if request.method == "cancel_task":
            self._handle_cancel(request)
            return
        if request.method == "shutdown":
            self._handle_shutdown(request)
            return
        if request.method not in HANDLERS:
            self._write_error(
                request.request_id,
                "UNKNOWN_METHOD",
                f"未知方法：{request.method}",
                {"supported": sorted(HANDLERS) + ["cancel_task", "shutdown"]},
            )
            return

        task_id = request.task_id or f"task-{request.request_id}"
        record = _TaskRecord(
            task_id=task_id,
            request_id=request.request_id,
            method=request.method,
            stage=_METHOD_STAGES.get(request.method, "task"),
        )

        with self._lock:
            if self._stopping:
                self._write_error(request.request_id, "SHUTTING_DOWN", "服务器正在关闭")
                return
            if request.request_id in self._active_requests:
                self._write_error(
                    request.request_id,
                    "DUPLICATE_REQUEST_ID",
                    f"request_id 已在处理中：{request.request_id}",
                )
                return
            if task_id in self._tasks:
                self._write_error(
                    request.request_id,
                    "DUPLICATE_REQUEST_ID",
                    f"task_id 已被占用：{task_id}",
                    {"task_id": task_id},
                )
                return
            self._active_requests.add(request.request_id)
            self._tasks[task_id] = record

        if request.method in ASYNC_METHODS:
            self._executor.submit(self._run_task, record, request)
        else:
            self._run_task(record, request, inline=True)

    # -- 任务执行 ---------------------------------------------------------

    def _run_task(
        self, record: _TaskRecord, request: RequestMessage, *, inline: bool = False
    ) -> None:
        context = TaskContext(
            record.task_id,
            stage=record.stage,
            emit_progress=self._emit_progress,
            cancel_event=record.cancel_event,
        )
        handler = HANDLERS[request.method]
        try:
            if record.cancel_event.is_set():
                raise TaskCancelled()
            result = handler(request.params, context)
            if record.cancel_event.is_set():
                raise TaskCancelled()
            self._writer.write(
                ResponseMessage(
                    request_id=record.request_id,
                    ok=True,
                    result=result,
                    task_id=record.task_id,
                ).to_dict()
            )
        except TaskCancelled:
            self._write_error(
                record.request_id,
                "CANCELLED",
                f"任务已取消：{record.task_id}",
                {"task_id": record.task_id},
                task_id=record.task_id,
            )
        except BackendError as exc:
            self._write_error(
                record.request_id,
                exc.code,
                exc.message,
                {**exc.details, "task_id": record.task_id} if exc.details else {"task_id": record.task_id},
                task_id=record.task_id,
            )
        except Exception as exc:  # noqa: BLE001 - 绝不把异常泄露进协议流
            LOGGER.exception("处理 %s 失败", request.method)
            self._write_error(
                record.request_id,
                "INTERNAL_ERROR",
                f"内部错误：{exc}",
                {"task_id": record.task_id},
                task_id=record.task_id,
            )
        finally:
            with self._lock:
                self._tasks.pop(record.task_id, None)
                self._active_requests.discard(record.request_id)

    def _emit_progress(
        self, task_id: str, stage: str, percent: int | float, message: str
    ) -> None:
        """把进度转成 event 消息；单调钳制到 0–100。"""
        try:
            value = float(percent)
        except (TypeError, ValueError):
            return
        value = max(0.0, min(100.0, value))
        with self._lock:
            record = self._tasks.get(task_id)
            if record is None:
                return
            if value < record.last_progress:
                value = record.last_progress
            record.last_progress = value
        self._writer.write(
            EventMessage(
                task_id=task_id,
                event="progress",
                data={"stage": stage, "progress": int(value), "message": str(message)},
            ).to_dict()
        )

    # -- 辅助 -------------------------------------------------------------

    def _write_error(
        self,
        request_id: str | None,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
        *,
        task_id: str | None = None,
    ) -> None:
        self._writer.write(
            ResponseMessage(
                request_id=request_id,
                ok=False,
                error=_error_payload(code, message, details),
                task_id=task_id,
            ).to_dict()
        )

    def _handle_cancel(self, request: RequestMessage) -> None:
        try:
            task_id = get_str(request.params, "task_id", required=True)
        except BackendError as exc:
            self._write_error(request.request_id, exc.code, exc.message, exc.details)
            return
        assert task_id is not None
        with self._lock:
            record = self._tasks.get(task_id)
        if record is None:
            self._write_error(
                request.request_id,
                "TASK_NOT_FOUND",
                f"任务不存在或已结束：{task_id}",
                {"task_id": task_id},
            )
            return
        record.cancel_event.set()
        self._writer.write(
            ResponseMessage(
                request_id=request.request_id,
                ok=True,
                result={"task_id": task_id, "cancel_requested": True},
                task_id=task_id,
            ).to_dict()
        )

    def _handle_shutdown(self, request: RequestMessage) -> None:
        LOGGER.info("收到 shutdown 请求，开始优雅退出")
        with self._lock:
            self._stopping = True
            records = list(self._tasks.values())
        for record in records:
            record.cancel_event.set()
        # 等待运行中的任务收尾（取消会让他们尽快返回 CANCELLED）。
        try:
            self._executor.shutdown(wait=True, cancel_futures=True)
        except RuntimeError:  # pragma: no cover - 已关闭
            pass
        self._writer.write(
            ResponseMessage(
                request_id=request.request_id,
                ok=True,
                result={"shutting_down": True},
                task_id=request.task_id,
            ).to_dict()
        )


def serve_stdio(
    instream: IO[str] | None = None,
    outstream: IO[str] | None = None,
    *,
    max_workers: int = 2,
    log_level: int = logging.INFO,
) -> int:
    """在标准输入/输出上运行 Sidecar 协议（供 ``python -m sky_backend serve``）。"""
    instream = instream if instream is not None else sys.stdin
    outstream = outstream if outstream is not None else sys.stdout
    for stream in (instream, outstream):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            try:
                reconfigure(encoding="utf-8", newline="" if stream is instream else "\n")
            except (ValueError, OSError):
                pass
    logging.basicConfig(
        level=log_level,
        stream=sys.stderr,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    server = ProtocolServer(instream, outstream, max_workers=max_workers)
    return server.serve()


__all__ = ["ProtocolServer", "serve_stdio"]
