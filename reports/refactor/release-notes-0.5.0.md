# mcSky Overlay Maker 0.5.0 — 迁移预览版发布说明

> 这是 **Tauri 2 + React + TypeScript + Python Core** 迁移的发布候选版本，替换旧的 PySide6 桌面外壳（v1.4.0）。
> 转换算法、六面朝向、OptiFine 布局与导出结构保持不变。

## 亮点

- **全新桌面外壳**：Tauri 2（Rust）+ React 19 + TypeScript + Tailwind v4/shadcn 风格设计系统，深/浅主题、可调整三栏布局、布局与设置持久化。
- **Python 核心随安装包分发**：PyInstaller onedir 打包的 `sky-backend.exe`，用户机器无需安装 Python / Node / Qt。
- **工作台**：导入（按钮 / 拖拽 / 原生文件对话框）、自动类型识别、2×/3×2 预览、天空参数、接缝检查、资源包与导出。
- **图片调整**：100% 原尺寸查看、锁定比例的框选、一键裁剪、一键缩放、恢复原图。
- **3D 实时预览**：three.js 天空球（拖动旋转、滚轮缩放、亮度/背景/接缝/方向标签/自动旋转）。
- **导出**：ZIP（可只保留 ZIP）、sky PNG、六面 PNG、OptiFine properties、`pack.mcmeta`、1.8.9 `mcpatcher` 旧布局、CTS 六面（`{源文件名}_{方位名}.png`）。
- **测试**：pytest 149 / Vitest 37 / Playwright 6 / Rust 7，黄金输出哈希一致。

## 系统要求

- Windows 10 / 11（64 位）
- Microsoft Edge WebView2 Runtime（Windows 10/11 通常已自带；Tauri 安装包默认会在缺失时引导下载）
- 支持 WebGL 的显卡驱动（3D 预览需要）

## 安装

1. 运行 `mcSky Overlay Maker_0.5.0_x64-setup.exe`（按用户安装，无需管理员权限）。
2. 默认安装到 `%LOCALAPPDATA%\mcSky Overlay Maker`。
3. 从开始菜单或安装目录启动「MC 天空材质包工具」。

## 卸载

设置 → 应用 → 「mcSky Overlay Maker」→ 卸载，或运行安装目录下的 `uninstall.exe`。
用户数据（`%LOCALAPPDATA%\com.grushtom.mcskyoverlaymaker`）不会被自动删除。

## 产物校验

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `mcSky Overlay Maker_0.5.0_x64-setup.exe` | 20,016,319 B | `C8F93DA229F6447104502F4064068E96C3BDC5B80D6EA1685BF215D1DB7A93A7` |

## 已知问题 / 限制

- 安装包**未签名**：首次运行可能出现 SmartScreen 提示。
- 未提供自动更新；升级需重新安装新版本安装包。
- 单实例未强制：开发版与安装版同时运行会共享 WebView2 数据目录，可能异常退出；请一次只运行一个实例。
- 3D 预览需要可用的 WebGL 上下文；不可用时界面会提示并降级为 2D 视图。
- 版本升级路径（跨版本覆盖安装）尚未在旧版安装包上验证。
- 迁移相关的开发文档位于仓库 `docs/ai/`（本地忽略，不作为安装包内容）。
