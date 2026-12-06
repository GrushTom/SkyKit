# sky_backend — MC 天空材质包 Python Core

无 Qt 依赖的图片处理后端，从旧 PySide6 桌面应用中抽取而来。目标架构中由
Tauri 管理进程、通过 JSON Lines 协议调用；本阶段（Task 01）只完成 **核心隔离 +
服务门面 + CLI 入口**，尚未接入 Tauri，也尚未定义协议。

## 目录

```
python-backend/
├── pyproject.toml
├── README.md
├── src/sky_backend/
│   ├── __init__.py          # 版本
│   ├── __main__.py          # python -m sky_backend
│   ├── cli.py               # 自测/脚本 CLI（stdout 单行 JSON，日志 stderr）
│   ├── errors.py            # BackendError + 稳定错误码
│   ├── core/                # 算法（原 src/core，原样迁移，仅改导入路径）
│   ├── models/              # 常量与数据模型（原 src/models）
│   ├── utils/               # 图片/校验工具（原 src/utils）
│   └── services/            # 进程边界门面（路径输入 → 落盘 → 结构化输出）
└── tests/                   # 无 Qt 测试：服务、CLI、导入隔离
```

## 安装（开发）

```powershell
.venv\Scripts\python.exe -m pip install -e python-backend
# 仅运行测试时无需安装，PYTHONPATH 指向 python-backend/src 即可
```

## CLI

所有命令向 **stdout 输出一行 JSON**，日志写 stderr：

```powershell
$env:PYTHONPATH = "python-backend/src"
.venv\Scripts\python.exe -m sky_backend health
.venv\Scripts\python.exe -m sky_backend inspect -i input.png
.venv\Scripts\python.exe -m sky_backend convert -i input.png -o out\convert --face-size 1024
.venv\Scripts\python.exe -m sky_backend plan   -i input.png -o out\packs
.venv\Scripts\python.exe -m sky_backend build  -i input.png -o out\packs --pack-name MySkyPack --mc-version 1.20.1
.venv\Scripts\python.exe -m sky_backend export-cts -i input.png -o out\cts
.venv\Scripts\python.exe -m sky_backend adjust -i input.png -o out\cropped.png --mode crop --box 0,40,800,640
```

成功：`{"ok":true,"result":{...}}`；失败：`{"ok":false,"error":{"code":"...","message":"..."}}`，
退出码 2。

`build` 语义与旧 GUI 一致：默认 `--zip`（只保留 ZIP、不保留源文件目录）；加
`--no-zip` 可保留资源包目录。`--mc-version 1.8.9` 会使用 mcpatcher 旧布局与
`sky1.png/sky1.properties`、`pack_format=1`。

## 服务 API（Python）

```python
from sky_backend.services import inspect_image, convert_to_directory, build_pack_from_file

info = inspect_image("input.png")                 # InspectResult（可 .to_dict()）
result = convert_to_directory("input.png", "out", face_size=1024)
pack = build_pack_from_file("input.png", "out", mc_version="1.8.9")
```

所有服务接收文件路径、返回 dataclass（均可 JSON 序列化），异常统一为
`sky_backend.errors.BackendError`（稳定 `code` + 中文 `message`）。

## 测试

```powershell
.venv\Scripts\python.exe -m pytest python-backend/tests -q
```

其中 `test_no_qt.py` 会在子进程中用 import hook 屏蔽 PySide6/PyQt5/PyQt6，
再执行导入 + 检测 + 转换，证明后端不依赖 Qt。

## JSON Lines 协议服务（Sidecar，Phase 2）

```powershell
$env:PYTHONPATH = "python-backend/src"
.venv\Scripts\python.exe -m sky_backend serve
```

stdin/stdout 使用 UTF-8 JSON Lines（每行一条消息），stdout **只允许协议消息**，日志一律写
stderr。协议版本为 `1`，实现方法：`health`、`inspect_image`、`convert_image`、
`adjust_image`、`plan_pack`、`build_pack`、`export_faces`、`cancel_task`、`shutdown`。

请求示例（向 stdin 写入一行）：

```json
{"protocol_version":1,"type":"request","request_id":"r-1","method":"convert_image","task_id":"t-1","params":{"path":"input.png","output_dir":"out/convert","face_size":1024}}
```

响应成功后 stdout 会先收到若干 `progress` 事件，再收到：

```json
{"protocol_version":1,"type":"response","request_id":"r-1","task_id":"t-1","ok":true,"result":{"output_dir":"out/convert","sky_path":"out/convert/sky.png","face_size":1024,"texture_width":3072,"texture_height":2048,"seam_score":99.7}}
```

失败时为 `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"...","details":{}}}`。
取消用 `cancel_task`（协作式，在下一个进度检查点生效）；`shutdown` 会取消所有任务、等待
worker 结束后返回并退出（退出码 0）。协议细节见 `docs/ai/04-python-protocol.md`，协议测试见
`python-backend/tests/test_protocol.py`。
