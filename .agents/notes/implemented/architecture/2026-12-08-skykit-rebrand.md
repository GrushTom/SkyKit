# Agent Note: 产品标识统一为 SkyKit（0.5.2）

Status: implemented

## Problem

重绘后的界面已经自报家门为 **SkyKit**，但产物身份仍是旧的 `mcSky Overlay Maker`：

- `tauri.conf.json` 的 `productName` / `identifier` 分别是 `mcSky Overlay Maker` 与
  `com.grushtom.mcskyoverlaymaker`，导致安装目录、卸载注册表项、开始菜单项、安装包文件名全部是旧名；
- 窗口标题、Rust `APP_NAME`、根 `package.json`、`apps/desktop/package.json`、`Cargo.toml`（crate 名与
  lib 名）仍是 `MC 天空材质包工具` / `mcsky-*`；
- Python 生成的 `pack.mcmeta` 描述与 OptiFine `sky0.properties` 注释里也写着“由 MC 天空材质包工具生成”。

用户明确要求“全面修改为 SkyKit，取消原本的 mcSky Overlay Maker 的命名，安装标识也改为 SkyKit”，
并在本机重新打包，旧版由用户手动卸载。

## Decision

产品身份层全部改为 SkyKit，纯 UI/文案与打包标识，不触碰算法与 IPC 协议：

- `apps/desktop/src-tauri/tauri.conf.json`：`productName: "SkyKit"`、`identifier: "com.grushtom.skykit"`。
  由此安装目录与用户数据目录变为 `%LOCALAPPDATA%\SkyKit` 与 `%LOCALAPPDATA%\com.grushtom.skykit`。
- `apps/desktop/src-tauri/Cargo.toml`：crate `skykit-desktop`、lib `skykit_desktop_lib`；主程序
  `skykit-desktop.exe`（`ProductName=SkyKit`），`main.rs` 同步调用 `skykit_desktop_lib::run()`。
- `apps/desktop/src-tauri/src/lib.rs`：`APP_NAME: &str = "SkyKit"`（`health` 返回的 `appName` 随之为 SkyKit）。
- 工作区包名：根 `package.json` `name: "skykit"`、`apps/desktop/package.json` `name: "@skykit/desktop"`；
  根脚本 `--filter` 同步更新，`pnpm-lock.yaml` 通过 `pnpm install --lockfile-only` 刷新（importers 按路径
  记录，改名不影响依赖图）。
- Python Core 品牌字符串：`DEFAULT_PACK_DESCRIPTION = "由 SkyKit 生成的 OptiFine 自定义天空"`、
  OptiFine 配置首行注释“由 SkyKit 生成”。`tests` 只断言 `description` 非空，黄金哈希仅覆盖 PNG，
  因此不改任何图像输出。
- 旧 PySide6 入口 `src/ui/main_window.py` 的 `APP_TITLE` 同为 `SkyKit`。

显式保留（不随品牌改名）：

- 环境变量 `MCSKY_BACKEND_EXE` / `MCSKY_PROJECT_ROOT`：属于 Sidecar 诊断契约，已有发布验证与文档引用，
  改名会静默破坏降级路径。
- GitHub 仓库地址 `https://github.com/GrushTom/mcSkyOverlayMaker`：真实远端地址，URL 不随产品名变化。
- `localStorage` 键（`mcsky-theme`、`mcsky-workspace`、`skykit-dock-layout-v1`）：属于运行数据键，改名会
  丢用户设置，收益为零。

## Alternatives considered

- **保留 `identifier`，只改 `productName`**：不动数据目录、旧版可直接“就地升级”。放弃是因为用户要求
  安装标识也改，而且两版并存时旧注册表项会把升级路径搅乱；代价是 `%LOCALAPPDATA%\com.grushtom.mcskyoverlaymaker`
  下的旧 WebView 数据与临时工作目录成为孤儿（用户手动卸载旧版即可清理）。
- **写一次性迁移：把旧数据目录内容复制到新目录**：可保住旧版的 WebView 本地存储（主题、工作区设置）。
  放弃是因为旧版将被手动卸载，且这些设置可由新 UI 重建（主题/布局重置成本极低），迁移代码的维护面
  与出错面（半复制、权限、锁文件）大于收益。
- **连 `MCSKY_BACKEND_EXE` 一并改名**：语义上更干净，但会打断 README、`docs/ai` 与排障流程里既有的
  覆盖变量名，属于无收益的兼容性破坏。
- **改 GitHub 仓库名**：需要 owner 操作远端与发布页，超出本机改名范围。

## Consequences

- 收益：安装包 `SkyKit_0.5.2_x64-setup.exe`（20,016,561 B，SHA-256
  `E101C235AA8FB36577E654DFC00C18155009EFD5F9DC458DEBBB3405EFE9EE07`）、安装目录、开始菜单、卸载项、
  窗口标题、`health.appName`、导出包描述全部对齐 SkyKit；旧版可共存，互不干扰。
- 代价：`identifier` 变更使新版本是“另一个应用”——不复用旧版的 WebView 存储与工作目录，也不覆盖安装
  旧版；用户需手动卸载旧版（用户已确认）。crate 改名触发一次整包重编译；Sidecar 因描述字符串变化需
  重新 PyInstaller 打包（仍 109 文件 / 63.5 MB）。
- 验证：`pnpm --filter @skykit/desktop typecheck` / `lint` / `test:unit`（55 通过）、`tauri build --bundles nsis`
  退出码 0、`.venv\Scripts\python.exe -m pytest -q` 149 通过、release 主程序启动冒烟（标题 `SkyKit`、
  Sidecar 正常拉起、关闭无孤儿进程）。安装/卸载回归与 Playwright E2E 本轮未跑。

## 后续：0.5.3 图标与发布（2026-12-08 补充）

- 桌面图标改用 `needed/icon.png`（1254×1254 RGB），用 Pillow LANCZOS 重采样生成
  `apps/desktop/src-tauri/icons/{32x32,128x128,128x128@2x(256),icon(512)}.png` 与多尺寸 `icon.ico`
  （16/24/32/48/64/128/256）。未用 `tauri icon`，避免它额外生成 android/ios mipmap 目录污染仓库。
  应用**窗口内**的标题栏品牌图标（云朵 SVG）刻意不改——owner 明确要求“窗口内图标不变”。
- 版本统一 0.5.3（`tauri.conf.json`、`apps/desktop/package.json`、根 `package.json`、`src-tauri/Cargo.toml`）。
- 一个已踩过的坑：用 PowerShell `Set-Content -Encoding UTF8` 回写 `package.json` / `tauri.conf.json`
  会带 BOM，Vite 7 加载配置时报 `SyntaxError: Unexpected token '﻿'`，`tauri build` 在 `beforeBuildCommand`
  阶段失败。回写 JSON 配置请用 `System.Text.UTF8Encoding($false)`。
- 0.5.3 产物：`SkyKit_0.5.3_x64-setup.exe` 20,014,793 B，SHA-256
  `B4B0E0A766510716CB71AF3D555B640BC22ED7648C677C7671F43A4616A14CBE`；`skykit-desktop.exe` 的
  ProductName/FileVersion/ProductVersion 均为 SkyKit/0.5.3，嵌入图标经 `ExtractAssociatedIcon` 回读确认
  与 `needed/icon.png` 一致。
- 分支收敛：`master` 上的 `b3dbdf9/ab8e5f7/e1b57d9/f5eeacc` 是 rebase 前的旧副本（内容已以新 SHA 存在于
  `test`），因此 `master` 直接重置到 `test`（`7cf8f45`）后快进推送（`327c314..7cf8f45`），未 force push；
  远端默认分支 `master` 现与 `test` 同一提交。


