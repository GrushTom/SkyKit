# Task 02 报告 — Tauri 2 + React 引导

- 日期：2026-12-07
- 任务：`tasks/refactor/02-tauri-bootstrap.md`
- 结论：**通过 Task 02 验收**。开发窗口可可靠启动，生产前端构建成功，Tauri 安全配置已文档化，启动/关闭冒烟通过。Sidecar 生命周期属于 Task 03，未在本任务实现。

## 1. 前置条件核验

| 项 | 结果 |
| --- | --- |
| Node.js | v24.12.0（`D:\nodeJS`） |
| pnpm | 10.28.0 |
| Rust | rustup 1.29.3；rustc / cargo 1.100.1（`stable-x86_64-pc-windows-msvc`） |
| MSVC | 14.44.35207（HostX64/x64 `cl.exe` / `link.exe`） |
| Windows SDK | 10.0.26100.0（`Include` 与 `Lib\um\x64`，含 kernel32.lib / dbghelp.lib） |
| WebView2 Runtime | 158.0.4370.61 |
| Tauri CLI | 2.13.0 |

工具链说明：本机已存在由 PCL 管理的 Visual Studio Build Tools 实例
（`D:\Demo\java\PCL-NoRestriction\.build\VSBuildTools`）。`winget` 拒绝安装第二个 Build Tools
实例，因此对该既有实例执行增量 `modify --add Microsoft.VisualStudio.Workload.VCTools
--includeRecommended`，装入 MSVC 与 Windows SDK。该做法为**增量安装**，不删除既有组件；风险与
备选方案记录在 `.agents/notes/implemented/architecture/2026-12-07-tauri-bootstrap.md`。

## 2. 新增内容

```text
package.json                          # 根脚本：dev / build / typecheck / lint / format / tauri
pnpm-workspace.yaml                   # workspace: apps/*、packages/*
.npmrc                                # isolated node linker 等
pnpm-lock.yaml
apps/desktop/
  package.json  index.html  vite.config.ts  eslint.config.js
  tsconfig.json  tsconfig.node.json
  src/main.tsx  src/App.tsx  src/styles.css  src/vite-env.d.ts
  src/lib/backend.ts                  # isTauriRuntime + fetchHealth（调用 Rust health 命令）
  src-tauri/
    Cargo.toml  Cargo.lock  build.rs
    tauri.conf.json                   # 窗口、CSP、bundle inactive、图标
    capabilities/default.json         # 仅 core:default
    icons/*                           # 由 assets/icons/app_icon.png 生成并裁剪
    src/main.rs  src/lib.rs           # 仅 read-only health 命令
```

- 根 `.gitignore` 增加 Node/Tauri 段（`node_modules/`、`apps/desktop/dist/`、
  `apps/desktop/src-tauri/target/`、`src-tauri/gen/schemas/` 等）。
- 前端为最小状态页：显示应用版本、Tauri 版本、Python 后端状态（当前 `not-configured`）、
  协议版本；浏览器预览下自动降级并给出提示。
- 严格 TypeScript（`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 等）、
  ESLint `strictTypeChecked` + React hooks 规则、Prettier 格式化。
- Rust 侧不包含任何图像处理逻辑，也不启动 Python 进程。

## 3. 验证记录（精确命令与结果）

| 命令 | 结果 |
| --- | --- |
| `pnpm install` | 180 个包，约 12 s；esbuild 构建脚本经 `pnpm.onlyBuiltDependencies` 放行 |
| `pnpm -r typecheck` | 通过（`tsc --noEmit`） |
| `pnpm -r lint` | 通过（`eslint src vite.config.ts`） |
| `pnpm build` | 通过：33 modules；`dist/index.html` 0.46 kB、CSS 1.66 kB、JS 226.19 kB（gzip 71.12 kB） |
| `cargo check`（`apps/desktop/src-tauri`） | `Finished dev profile ... in 12.80s` |
| `pnpm tauri build --no-bundle` | `Finished release profile ... in 1m 42s`；产物 `target/release/mcsky-desktop.exe` **3,414,016 B** |
| 发布版启动冒烟 | 窗口标题「MC 天空材质包工具」，`Responding=True`，子进程 `msedgewebview2.exe`；`CloseMainWindow()` 后进程正常退出（`HasExited=True`） |
| `pnpm tauri dev` 冒烟 | 开发窗口启动，标题正确、响应正常；关闭后无残留 `mcsky-desktop.exe` / vite 进程 |
| `.venv\Scripts\python.exe -m pytest -q` | **145 passed**（Python 侧回归不受影响） |

## 4. 安全配置

- `apps/desktop/src-tauri/capabilities/default.json`：仅 `core:default`，未授予文件系统、Shell、
  HTTP 等宽泛权限；自定义 `health` 命令不需要额外 capability。
- `tauri.conf.json` CSP：`default-src 'self'; img-src 'self' asset: data:; style-src 'self'
  'unsafe-inline'; script-src 'self'`。
- `bundle.active=false`：本任务只验证 `--no-bundle` 构建，安装包与签名留到 Task 09。
- 未加入任何 updater、shell 或 fs 插件。

## 5. 限制与已知风险

- 尚未启动 Python Sidecar，也没有请求/进度/取消通道（Task 03）。
- `health` 返回静态外壳信息，`backend` 固定 `not-configured`。
- 复用 PCL 专用 BuildTools 实例安装 MSVC/SDK 属共享环境修改；若该实例被清理，需要重新安装
  独立 Build Tools（`winget install Microsoft.VisualStudio.2022.BuildTools`）。
- `node_modules/` 与 `target/` 体积较大（不在 git 中）。
- 既有 `.gitignore` 的 `docs/` 忽略改动仍保留在工作区未提交；`AGENTS.md`、`tasks/`、`reports/`
  的版本化策略由 owner 决定。

## 6. 建议下一步

Task 03 — Python bridge：在 Rust 侧实现 Sidecar 进程管理（单长驻进程、stdin/stdout JSON Lines、
stderr 日志、请求路由、进度事件转发、取消与优雅关闭、崩溃检测），并通过 Tauri 事件桥接到前端。
