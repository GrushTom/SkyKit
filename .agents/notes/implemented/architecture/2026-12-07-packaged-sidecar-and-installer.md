# Agent Note: 自包含 Python Sidecar 与 Windows 安装包（Task 09）

Status: implemented

## Problem

Task 08 交付的 Tauri 发布候选虽然功能验证通过，但发布形态仍依赖开发者机器：Sidecar 只在开发模式下用
仓库 `.venv` + `python-backend/src` 启动，release 二进制没有随包分发 Python 后端，安装包也未启用
（`bundle.active=false`）。发布要求最终用户在**没有 Python / Node.js / Qt** 的 Windows 机器上安装、
启动、转换、导出与卸载；同时必须避免把开发路径、调试参数或源码带进产物。

## Decision

- 用 **PyInstaller onedir** 打包后端：新增 `python-backend/sidecar_entry.py`（无参数时默认 `serve`，
  因为 Rust 侧以空参数 spawn）与 `python-backend/sky-backend.spec`；产物
  `python-backend/dist/sky-backend/sky-backend.exe`（5,143,703 B）+ `_internal/`（合计 63.5 MB / 109 文件）。
- 产物复制到 `apps/desktop/src-tauri/resources/backend/`，由 `tauri.conf.json` 的
  `resources: ["resources/backend/**/*"]` 打进安装包；该目录与 `python-backend/{build,dist}` 加入 `.gitignore`。
- Rust 生产解析顺序（`SidecarConfig::resolve`）：`MCSKY_BACKEND_EXE` → 随包资源
  `<exe dir>/resources/backend/sky-backend.exe`（兼容 `backend/` 与 `../Resources/backend`）→ 开发模式。
  保留环境变量覆盖用于诊断与测试。
- 安装包：NSIS、`installMode=currentUser`（安装到 `%LOCALAPPDATA%\SkyKit`，无需管理员）、
  中英双语、`bundle.active=true`、`targets=["nsis"]`；应用 0.5.2 起产品名与标识统一为 SkyKit，未签名
  （见 [2026-12-08-skykit-rebrand.md](2026-12-08-skykit-rebrand.md)）。
- 验收采用“环境模拟”的干净环境：清空子进程环境变量、`PATH` 仅保留 `System32`，验证启动、Sidecar、
  首次转换、卸载；因为没有独立干净 VM，在报告中明确标注这一限制。

## Alternatives considered

- **PyInstaller onefile**：单文件分发简单，但每次启动解压到临时目录、首启更慢，且更容易触发杀软误报；
  本项目已有 Task 08 的启动时间指标，onedir 更符合可观测与可排查要求，故不采用。
- **Tauri `externalBin` + Sidecar API**：Tauri 要求在 `binaries/` 下按目标三元组命名并提供签名/权限配置，
  而本项目 Rust 侧本就手写 `std::process::Command` 管理生命周期，用 `externalBin` 收益很小、约束更多。
- **MSI（WiX）**：需要 WiX 工具链，安装包更大且对 per-user 安装不如 NSIS 直接；本轮任务只要求
  installer + 干净安装/卸载，NSIS 已满足。
- **直接发布 GitHub Release**：Task 09 约束明确“未经 owner 批准不得发布或打 tag”，因此只产出本地
  安装包、校验和与发布说明，等待批准。

## Consequences

- 收益：最终用户零 Python/Node 依赖；安装 3.3 s、安装后 64.4 MB；干净环境启动窗口 209 ms、sidecar
  1,657 ms；空闲内存 ~62 MB；关闭无孤儿进程；Unicode/空格路径可用；后端缺失时应用不崩溃。
- 代价/限制：仓库不保存 sidecar 产物，构建需先跑 PyInstaller 再 `tauri build`（README 已写明步骤）；
  安装包未签名（SmartScreen 警告），无自动更新；跨版本升级、标准用户令牌、干净 VM、WebView2 缺失
  场景未验证，详见 `reports/refactor/task-09-report.md` §6。
