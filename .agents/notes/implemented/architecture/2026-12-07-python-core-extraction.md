# Agent Note: Python Core 抽取与无 Qt 服务层

Status: implemented

## Problem

旧应用的图像处理逻辑（检测、裁剪/缩放、全景转六面、OptiFine 资源包与 ZIP、CTS 六面导出）与 PySide6 界面代码混在同一个 `src/` 包树里：`src/core`、`src/models`、`src/utils` 本身不导入 Qt，但只能作为 `src/` 的顶层包被使用，CLI/后续 Sidecar 无法在不拉起 Qt 的情况下直接调用；同时 `convert_image()` 等 Core API 以内存 `PIL.Image` 为中心，缺少「路径输入、结构化输出」的边界，迁移协议时会被迫在 Rust/JS 侧拼装图像对象。

## Decision

1. 把业务模块原样迁到 `python-backend/src/sky_backend/{core,models,utils}`（`git mv`，仅把包内绝对导入改为相对导入），算法、面序、输出路径、properties 内容一行未改。
2. 在 `src/core`、`src/models`、`src/utils` 保留**静态 import 的兼容 shim**（`src/core/__init__.py` 等），既让旧 GUI 代码与旧测试零改动继续工作，也保证 PyInstaller 能静态分析依赖；`src/main.py`、`tests/conftest.py` 同时把两个 `src` 根加入 `sys.path`。
3. 新增 `sky_backend/services/`：以「文件路径进、结构化结果出」的门面包住 Core，服务层只做参数校验、落盘与结果序列化，不重写算法；`convert_to_directory` 输出约定的 `sky.png` + `cubemap/<face>.png`。
4. 新增 `python -m sky_backend` CLI 作为 Sidecar 前的入口：stdout 只输出单行 JSON（`{"ok":true,"result":...}` / `{"ok":false,"error":{code,message}}`），进度与日志全部写 stderr，参数错误/业务错误统一退出码 2。
5. 用 `test_no_qt.py` 在子进程里用 `MetaPathFinder` 屏蔽 `PySide6/PyQt5/PyQt6/shiboken6`，证明后端可导入并完成转换；同时保留旧的 110 个 GUI 依赖测试全部通过。

## Alternatives considered

- **直接删除旧 `src/core` 并一次性改写所有 GUI/测试导入**：最干净，但会把 Phase 1 变成大范围改写，放大回归风险，且违背「小步、可回滚」约束；shim 让迁移可逆且旧应用仍可运行。
- **把 Core 做成 pip 包并让 `src/` 依赖它**：引入打包/安装步骤，迁移期反而增加环境复杂度；当前只需同一仓库内两个 `src` 根。
- **在服务层直接接收/返回图像字节或 Base64**：会违反 AGENTS 的「不传大负载」约束，也让后续 JSON Lines 协议变脆；改为路径 + 元数据。
- **一步到位实现 JSON Lines 常驻协议（Task 02）**：Phase 1 验收只要求「无 Qt 可运行 + CLI smoke」；协议信封、task id、取消应作为独立 gate（Phase 2）实现，避免把协议 bug 混进算法迁移。
- **用协议层取代 CLI**：CLI 既是 smoke 工具，也是后续 Sidecar 的调试入口，保留成本低。

## Consequences

收益：后端可在无 Qt 环境运行（测试证明 `sys.modules` 无 Qt）；旧 GUI 与旧测试零改动通过，迁移可逐阶段验收；服务层与 CLI 是后续 Tauri/Rust 进程管理的稳定边界；路径输入天然满足「不传图片字节」约束。

代价与遗留：仓库同时存在两套导入路径（`sky_backend.*` 与 shim 的 `core.*`），迁移期间需要两份 `sys.path` 配置；PyInstaller spec 也要同时包含两个根。服务层文件命名（`sky.png`、`cubemap/<face>.png`）目前只是迁移期约定，尚未与旧 GUI 的临时目录命名统一；取消/进度节流、JSON Lines 协议、Sidecar 生命周期仍待 Phase 2/3。旧 GUI 在打包产物中仍会一并捆入 backend 包（体积增大），需在 Phase 8 决定是否移除或保留。
