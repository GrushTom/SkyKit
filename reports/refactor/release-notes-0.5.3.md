# SkyKit 0.5.3 — 全面 UI 重绘 + 品牌更名发布说明

> 本次 0.5.3 是**界面重绘 + 产品更名**更新：窗口外壳、主题系统、工作台卡片布局全部重做，
> 应用标识由 `mcSky Overlay Maker / MC 天空材质包工具` 统一变更为 **`SkyKit`**，并启用全新桌面图标。
> 转换算法、六面朝向、OptiFine 布局、导出结构与 IPC 协议**均未改动**（`pytest` 149 项、金黄哈希回归全绿）。

## 主要变更

### 1. 无边框外壳与自绘窗口控制

- 关闭系统原生标题栏（`decorations: false`），自绘 36px 标题栏：品牌图标 + `SkyKit` + 模式切换（工作台 / 关于）。
- 自绘最小化、最大化/还原、关闭三键；关闭键悬停为 `#E81123`，其余为中性悬停。
- 拖拽移动由 `data-tauri-drag-region` 承担，交互控件全部阻止冒泡。

### 2. 主题系统

- 明 / 暗双主题，首帧无闪白（`index.html` 内联脚本在 React 挂载前写入 `data-theme`）。
- 用户可自定义主题色：色板 / 取色器 / **Hex 直输**（支持 `#RRGGBB`、`#RGB` 与省略 `#` 的写法，非法输入回退默认色），
  主题色经由 `deriveAccentTokens()` 派生 `--accent-hover/-soft/-border/-fg/-on-accent`，`--accent-fg` 按 WCAG 相对亮度自动选黑/白，
  保证按钮文字对比度 ≥ 4.5:1；主题色持久化在 `localStorage["skykit-accent"]`。

### 3. Blockbench 风格可拖拽卡片工作台

- 左 / 中 / 右三栏卡片停靠：`导入图片`、`导出设置`、`预览`、`颜色映射`、`更多资源包选项`、`导出/转换`。
- 卡片可折叠、可同栏拖拽换位、可跨栏迁移、可 `↗` 浮出为独立卡片窗口（非系统窗口），浮窗内拖动/缩放，一键归位。
- 拖拽落点显示虚线高亮预览；布局持久化在 `localStorage["skykit-dock-layout-v1"]`，标题栏「重置布局」可恢复默认。

### 4. 品牌与图标

- 产品名 `SkyKit`；`identifier` 改为 `com.grushtom.skykit`；主程序 `skykit-desktop.exe`。
- 桌面 / 开始菜单 / 安装包图标改用 `needed/icon.png`（多尺寸重采样至 `32/128/256/512` 与 `icon.ico`）。
- 应用内标题栏图标（云朵 SVG）保持不变。
- 导出的 `pack.mcmeta` 描述改为「由 SkyKit 生成的 OptiFine 自定义天空」。

## 系统要求

- Windows 10 / 11（64 位）
- Microsoft Edge WebView2 Runtime（Windows 10/11 通常已自带）
- 支持 WebGL 的显卡驱动（3D 预览需要）

## 安装

1. 运行 `SkyKit_0.5.3_x64-setup.exe`（按用户安装，无需管理员权限）。
2. 默认安装到 `%LOCALAPPDATA%\SkyKit`。
3. 从开始菜单或安装目录启动「SkyKit」。

## 卸载

设置 → 应用 → 「SkyKit」→ 卸载，或运行安装目录下的 `uninstall.exe`。
用户数据（`%LOCALAPPDATA%\com.grushtom.skykit`）不会被自动删除。

## 产物校验

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `SkyKit_0.5.3_x64-setup.exe` | 20,014,793 B | `B4B0E0A766510716CB71AF3D555B640BC22ED7648C677C7671F43A4616A14CBE` |

## 升级说明

`identifier` 由 `com.grushtom.mcskyoverlaymaker` 改为 `com.grushtom.skykit`，系统会把本版本视为**新的应用**：
不会覆盖旧版本、不会迁移旧版数据（主题色、停靠布局、导出路径等设置需重新配置）。请先手动卸载旧版
（设置 → 应用 → 「MC 天空材质包工具」），旧数据目录需自行清理。

## 已知问题 / 限制

- 安装包**未签名**：首次运行可能出现 SmartScreen 提示。
- 未提供自动更新；升级需重新安装新版本安装包。
- 3D 预览需要可用的 WebGL 上下文；不可用时界面会提示并降级为 2D 视图。
- Playwright E2E 断言已随标题文案同步更新，但**本版本未实跑 E2E**；真实安装→启动→卸载回归亦未覆盖（见
  `reports/refactor/task-09-report.md` 第 6、9 节）。
