# Agent Note: Tauri 2 桌面外壳引导（Task 02）

Status: implemented

## Problem

项目要从 PySide6 单体桌面应用迁移到 Tauri 2 + React + TypeScript + Python Core。迁移计划要求
先建立一个最小、可运行、权限最小的桌面外壳与前端工作区，验证 Windows 上的工具链、启动/关闭
生命周期与安全配置，再在其上接入 Python Sidecar（Task 03）。现有仓库只有 Python/PySide6 代码，
没有任何 Node/Rust 工程或 workspace。

## Decision

- 仓库根改为 **pnpm workspace**（`apps/*`、`packages/*`）；前端在 `apps/desktop`，Tauri 外壳在
  `apps/desktop/src-tauri`。
- 前端采用 React 19 + TypeScript 5.9（strict 全开）+ Vite 7；ESLint `strictTypeChecked` +
  React hooks 规则 + Prettier 作为强制检查。
- Rust 侧只暴露一个只读 `health` 命令，返回应用版本、Tauri 版本、`backend: "not-configured"`、
  `protocolVersion: 1`；**不**在 Rust 中放任何图像处理逻辑，也暂不启动 Python。
- Tauri capabilities 仅授予 `core:default`；`tauri.conf.json` 写显式 CSP；`bundle.active=false`
  直到 Task 09 的发布打包阶段。
- 图标由 `assets/icons/app_icon.png` 经 `pnpm exec tauri icon` 生成，裁剪为 Windows 所需的最小
  集合（32/128/128@2x、icon.ico、icon.png）。
- 工具链：rustup 安装 Rust stable（MSVC target）；本机已有 PCL 管理的 Visual Studio Build Tools
  实例，`winget` 拒绝第二实例，故对该实例做**增量** `modify --add ... VCTools` 安装 MSVC 与
  Windows SDK 10.0.26100。

## Alternatives considered

- **继续用 PySide6，只做 UI 重构**：能最快交付，但完全背离 AGENTS.md 与迁移计划的目标架构
  （Tauri + React + Python Core），也会让后续 Task 03–09 失去意义，因此不采用。
- **Electron 替代 Tauri**：生态更成熟，但安装体积、内存占用与安全面明显更大，且迁移计划已把
  Tauri 2 定为 Accepted ADR；没有证据支持改路线。
- **安装独立 Visual Studio Build Tools 实例**：更干净、不依赖 PCL 目录，但 `winget` 在当前
  机器上直接拒绝（检测到已安装 Build Tools），而卸载/重建 PCL 实例属于破坏性操作，需要 owner
  批准。故先采用对既有实例的增量安装；把“独立 Build Tools”记为回退方案与风险项。
- **把 Sidecar 管理也放进 Task 02**：会让本任务同时承担进程协议与安全边界设计，超出 Task 02
  验收范围，且 Task 03 已有独立验收标准；因此保持职责分离。

## Consequences

收益：

- Windows 上已有可重复的桌面端构建链路（`pnpm tauri dev`、`pnpm tauri build --no-bundle`），
  并有 release 启动/关闭冒烟证据（见 `reports/refactor/task-02-report.md`）。
- 前端严格类型/静态检查与最小权限配置从第一天生效，后续加 Sidecar 时不需要放松安全边界。
- 迁移期间的旧 PySide6 应用与 145 个 Python 测试完全不受影响。

代价与风险：

- 新增 Node/pnpm 与 Rust 工具链要求，`node_modules/` 与 `target/` 体积较大。
- 依赖共享的 PCL BuildTools 实例：该目录被第三方工具管理，存在被清理或升级破坏的风险；回退
  方案是安装独立 Build Tools，或改用 CI 中的干净环境。
- 当前外壳功能极少（静态 health 页），不能作为功能进度宣称；UI 与真实工作流在 Task 04–07。
- `bundle.active=false` 意味着还没有安装包与签名验证，发布风险留到 Task 09 处理。
