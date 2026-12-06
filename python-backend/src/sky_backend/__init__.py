"""MC 天空材质包 Python Core（无 Qt 依赖）。

本包是图片处理业务逻辑的权威实现，可独立于 PySide6 运行：
- ``sky_backend.core``：算法（检测/投影/六面布局/资源包/ZIP）。
- ``sky_backend.models``：数据模型与常量。
- ``sky_backend.utils``：图片与校验工具。
- ``sky_backend.services``：面向进程边界（文件路径输入、结构化输出）的服务门面。
- ``sky_backend.cli``：自测/脚本用命令行入口（JSON 输出，日志走 stderr）。

约束：本包及子包不得 import PySide6/PyQt；stdout 留给协议/CLI 的 JSON，
日志一律写 stderr（为后续 Sidecar 协议预留）。
"""

from __future__ import annotations

__version__ = "0.1.0"

__all__ = ["__version__"]
