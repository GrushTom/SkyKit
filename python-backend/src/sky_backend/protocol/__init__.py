"""Python Sidecar 的 JSON Lines 协议（版本 1）。

设计目标（与 ``docs/ai/04-python-protocol.md`` 对齐）：

- 一条消息一行 UTF-8 JSON；stdout 只允许协议消息，日志写 stderr；
- 每个请求都有稳定 ``request_id``；长任务额外有 ``task_id``；
- 进度以 ``event`` 消息推送，处理结果以 ``response`` 返回；
- 错误使用稳定 ``error.code``，单条坏消息不会污染后续流；
- 支持取消（协作式，通过进度回调检查）与优雅关闭。
"""

from .server import ProtocolServer, serve_stdio
from .spec import (
    PROTOCOL_ERROR_CODES,
    PROTOCOL_VERSION,
    EventMessage,
    RequestMessage,
    ResponseMessage,
)

__all__ = [
    "PROTOCOL_ERROR_CODES",
    "PROTOCOL_VERSION",
    "EventMessage",
    "ProtocolServer",
    "RequestMessage",
    "ResponseMessage",
    "serve_stdio",
]
