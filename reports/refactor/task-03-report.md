# Task 03 报告 — Python Sidecar 桥接（Tauri 端）

日期：2026-12-07
状态：已完成，等待 Gate D 审核
范围：`apps/desktop/src-tauri`（Rust 进程管理 + 命令）、`apps/desktop/src`（前端桥接与状态页）

## 1. 目标与结果

任务目标：让 Tauri 应用可靠地管理一个长驻 Python Sidecar，通过 JSON Lines v1 协议完成
健康检查、请求/响应关联、进度事件转发、取消、优雅关闭、崩溃检测，并把能力暴露给前端。

结果：目标全部落地，且未修改任何 Python 算法、协议语义或导出结构。

- 单长驻进程：首次 `health` 触发懒启动，握手成功后状态为 `ready`，后续请求复用该进程。
- 开发模式启动：解析仓库 `.venv\Scripts\python.exe`（或 PATH 上的 `python`），执行
  `python -u -m sky_backend serve`，注入 `PYTHONPATH=python-backend/src` 与 UTF-8 环境变量。
- 生产/可执行文件模式已建模（`SidecarConfig::from_executable`，`MCSKY_BACKEND_EXE`），
  实际打包进安装包属 Task 08/09。
- 请求关联：`request_id = req-<pid>-<n>`；stdout 逐行 JSON，响应按 `request_id` 路由到等待者。
- 进度事件：协议 `event` 转发到 Tauri 通道 `backend://event`；状态变化发 `backend://status`；
  stderr 逐行发 `backend://log`；无法解析的行发 `backend://malformed`，不污染协议流。
- 取消：`cancel_task` 命令调用协议方法，不杀进程；Python 侧协作取消，输出状态确定。
- 关闭：先发协议 `shutdown`，等待 `shutdown_timeout` 轮询退出，超时再 kill；`RunEvent::Exit`
  与 `Drop` 均触发；已实测无孤儿进程。
- 崩溃检测：stdout EOF 且非主动停止 → 状态 `crashed`，唤醒所有等待请求并返回结构化错误；
  前端可一键 `backend_restart`。

## 2. 新增/修改文件

```text
apps/desktop/src-tauri/src/backend.rs        # 新增（约 950 行）：Sidecar 进程管理器 + 事件桥 + 4 个测试
apps/desktop/src-tauri/src/lib.rs            # 修改：注册命令与托管状态、退出清理
apps/desktop/src/lib/backend.ts              # 重写：类型、命令封装、事件订阅（返回取消函数）
apps/desktop/src/App.tsx                     # 重写：后端状态页（握手/进度/日志/控制按钮）
apps/desktop/src/styles.css                  # 补充日志、告警、按钮行样式
.agents/notes/implemented/architecture/2026-12-07-tauri-sidecar-bridge.md
reports/refactor/task-03-report.md           # 本文件
docs/ai/{01-architecture,02-migration-plan,04-python-protocol}.md   # 更新当前状态
tasks/refactor/03-python-bridge.md           # 状态清单
```

桥接命令（前端可见）：

| 命令 | 作用 |
| --- | --- |
| `health` | 懒启动 + 协议握手，返回 `ok/message/info`（含后端版本、协议版本、方法表、PID） |
| `backend_status` | 只读状态，不启动进程 |
| `backend_start` / `backend_restart` / `backend_stop` | 显式生命周期控制 |
| `backend_request(method, params?, timeoutMs?)` | 通用请求入口（供 Task 04+ 服务层复用） |
| `cancel_task(taskId)` | 协议级取消 |

前端桥接：`isTauriRuntime()` 保证浏览器预览模式安全降级；`onBackendStatus/Event/Log/Malformed`
均返回 `Unlisten`，React effect 在卸载时统一取消订阅。

## 3. 验证记录（精确命令与结果）

| 命令 | 结果 |
| --- | --- |
| `cargo test --lib`（`apps/desktop/src-tauri`） | **4 passed, 0 failed in 0.51s**：fake 后端握手+进度转发、错误 envelope 结构化、未知方法/畸形行后流仍可用、真实后端 `health`（不可用则跳过） |
| `pnpm -r typecheck` | 通过（`tsc --noEmit`，两个 workspace 包） |
| `pnpm -r lint` | 通过（ESLint `strictTypeChecked` + React hooks；修正了 `no-unnecessary-condition`、`no-confusing-void-expression`、`restrict-template-expressions`、`no-unnecessary-type-parameters` 等） |
| `pnpm --filter @mcsky/desktop build` | 通过：34 modules；`dist/index.html` 0.46 kB、CSS 2.08 kB、JS 228.97 kB（gzip 71.99 kB） |
| `pnpm tauri build --no-bundle` | `Finished release profile ... in 1m 11s`；产物 `apps/desktop/src-tauri/target/release/mcsky-desktop.exe` **3,479,552 B**（2026-12-07 00:32:40） |
| release exe 启动冒烟 | 进程存活、窗口标题「MC 天空材质包工具」、`Responding=True`；子进程为 `.venv\Scripts\python.exe -u -m sky_backend serve`（venv 启动器再派生基础解释器子进程，属 Windows venv 正常行为，逻辑上仍是 1 个 Sidecar）；握手成功（失败时管理器会回收进程，实测进程保持存活） |
| release exe 关闭冒烟 | `CloseMainWindow()` 后应用退出（≤5 s）；python 子进程数归零，**无孤儿进程** |
| `.venv\Scripts\python.exe -m pytest -q` | **145 passed in 34.97s**（Python 侧无回归） |

未运行项与原因：

- 未在自动化 UI 层断言「已连接」文案：Tauri 缺少稳定 UI 测试驱动，当前以 Rust 真实后端测试 +
  进程/握手行为 + 关闭零孤儿作为证据（标注为 limitation，Task 08 引入 Playwright 后补）。
- 未运行取消的端到端 UI 操作：取消语义由协议测试（Python 16 项）与 Rust fake 后端路径覆盖，
  但「前端按钮 → 取消长任务」链路尚无自动化用例（Task 04+ 服务层落地后补）。
- 未做生产 Sidecar 打包验证（Task 08/09）。

## 4. 关键设计决定

- 单进程 + 三线程：stdout 读线程、stderr 读线程、每个请求自身的 `recv_timeout`；进程状态与
  pending 表由 `Arc<Mutex<...>>` 共享，避免在 async 命令里阻塞事件循环。
- 先握手后 `ready`：`start()` 内部完成 `health` 往返，失败则回收子进程并返回错误，避免 UI 出现
  「假连接」。
- 取消走协议而非 kill：保持 Sidecar 对输出状态负责。
- 优雅关闭 + 兜底 kill：先 `shutdown`，超时才强杀；`Drop` 保底。
- 通道命名 `backend://status|event|log|malformed`，事件负载保持与协议一致（前端不解析 stdout）。
- 不新增依赖；不扩大 Tauri 权限（capabilities 仍仅 `core:default`）。

更完整的取舍记录见 `.agents/notes/implemented/architecture/2026-12-07-tauri-sidecar-bridge.md`。

## 5. 限制与已知风险

- 开发模式依赖仓库检出（`.venv`、`python-backend/src`）；最终用户版本必须走可执行文件模式。
- venv 的 `python.exe` 在 Windows 上会派生一个基础解释器子进程，任务管理器可见 2 个 python 进程，
  属正常；关闭时两者都会退出（已实测）。
- 无自动重启：崩溃后状态为 `crashed`，需 UI 触发 `backend_restart`（自动重启策略留待后续决策）。
- 事件通道逐个转发，未做高频节流；当前进度事件频率（转换约每秒数个）无问题，若后续出现高频
  日志事件需评估合并策略。
- `backend_request` 已具备通用能力，但 Task 04+ 仍需在前端建立按方法分型的服务层与 Zod 校验。

## 6. 建议下一步

Task 04 — 设计系统：将现有 Qt 设计 token（`src/ui/theme/tokens.py`）与 shadcn/ui 风格映射为
Tailwind + CSS 变量 token，先实现基础组件与组件展示页；随后 Task 05 工作区 UI 通过
`src/lib/services` 调用 `backend_request` 完成导入/转换/导出流程。
