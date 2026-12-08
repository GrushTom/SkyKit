# Agent Note: SkyKit 无边框外壳、可拖拽卡片停靠与自定义主题色

Status: implemented

## Problem

旧外壳沿用了 Windows 原生标题栏与固定三栏布局：标题栏由系统绘制（无法做成 Blockbench 那样的品牌条），
工作台左右两栏是固定面板（`LeftPanel` / `RightInspector` 各自一列固定卡片），用户无法折叠、换序、跨栏
搬运或把某块参数拖出来放大；主题只有明暗两套预设，无法改强调色。用户要求“全面重绘 UI、卡面化可拖出的
设计、不要 Windows 自带窗口、软件内自绘最小化/最大化/关闭”，并要一套可长期遵循的严格规范。

## Decision

外壳改为**无边框 + 全自绘标题栏 + 卡片停靠系统**，视觉参数以
[docs/ALL_UI_SPEC.md.md](../../../../docs/ALL_UI_SPEC.md.md) 为唯一权威：

- **无边框窗口**：`apps/desktop/src-tauri/tauri.conf.json` 设 `decorations: false`、`minWidth: 960`、
  `minHeight: 620`；标题栏高 36px（`h-9`），用 `data-tauri-drag-region` 承担拖拽，空白区域双击调用
  `getCurrentWindow().toggleMaximize()`。`capabilities/default.json` 追加
  `core:window:allow-start-dragging|allow-minimize|allow-maximize|allow-unmaximize|allow-toggle-maximize|allow-close|allow-is-maximized`，
  窗口拖动/三键只能走这些权限，React 不直接碰 Rust。
- **自绘三键**：`apps/desktop/src/components/window-controls.tsx` 渲染最小化/最大化还原/关闭（44×36px），
  通过 `isTauriRuntime()` 判断环境，浏览器（Vite dev / Playwright）下退化为禁用按钮而不是抛错；
  `isMaximized` 由 `onResized` 事件同步，图标在 `Maximize2` / `Copy`（还原）之间切换。关闭键 hover 用
  规范允许的唯一硬编码危险红 `#E81123`。
- **标题栏内容**（`apps/desktop/src/App.tsx`）：SkyKit 品牌块（云图标 + 名称 + `v{__APP_VERSION__}` 徽章）、
  「重置布局」、外链组、主题色选择器、明暗切换、窗口三键。运行状态页与组件库页仅在
  `const showDevPages = import.meta.env.DEV` 为真时渲染发行版无入口、无路由。
- **卡片停靠契约**（`apps/desktop/src/features/workspace/dock-store.ts`）：Zustand store 维护
  `PanelCardId = "import" | "image-settings" | "sky" | "seam" | "pack" | "export"` 每张卡的
  `zone: "left" | "right" | "floating"`、`order`、`lastDockedZone`、`collapsed`、`floatingRect`、`zIndex`，
  以及全局 `nextZ`；动作 `toggleCollapse / floatCard / dockCard(id, targetZone?, beforeId?) /
  moveFloatingCard / resizeFloatingCard / bringToFront / resetDockLayout`。浮出卡片最小 240×180，
  移动时 x/y 夹紧在窗口内（上沿 ≥ 36px 以避开标题栏）。布局持久化在
  `localStorage["skykit-dock-layout-v1"]`（`version: 1`），读取时逐字段校验并回填默认值，坏数据静默回退。
- **拖拽协议**：HTML5 DnD，MIME `application/x-skykit-dock-card`（`DOCK_DRAG_MIME`，`DockCard.tsx` 导出），
  同时写 `text/plain` 兜底；投放目标为另一列（`DockColumn`，按 `beforeId` 插入）或 3D 视口
  （`WorkspacePage` 的 `onDrop` → `floatCard` 记住浮出前的停靠侧）。卡片之间无全局拖拽库依赖。
- **主题色**（`apps/desktop/src/lib/accent.ts`）：`ACCENT_STORAGE_KEY = "skykit-accent"`，默认
  `DEFAULT_ACCENT = "#3B82F6"`，7 组预设；`deriveAccentTokens(hex, "dark" | "light")` 派生
  `primary / primaryHover / primaryForeground / primarySoft / ring`——悬停色按明暗分别向白/黑混合 14%/12%，
  前景色用 WCAG 2.1 相对亮度在 `#FFFFFF` 与 `#111827` 间择优，浅色模式下亮度过高（lum > 0.72）先压暗 22%。
  `applyAccentToDocument()` 写 `--primary/--primary-hover/--primary-foreground/--primary-soft/--ring`
  到 `documentElement`；`theme-provider.tsx` 在主题切换时重算，`index.html` 首帧脚本同时恢复 `.dark` 与
  强调色变量，避免闪白。

## Alternatives considered

- **保留原生标题栏 + 只改内容区**：改动最小、系统行为（贴边、双击、Snap）天然正确。放弃是因为用户明确
  要求“不要 win 自带的窗口”，且原生标题栏无法承载品牌条与自绘三键。
- **`tauri-plugin-window-state` + 系统装饰 + `titleBarStyle: "overlay"`**：可少写三键逻辑，但 overlay 在
  Windows 上仍是系统绘制的按钮区域，样式无法与 SkyKit 主题色联动。
- **引入 `react-grid-layout` / `dockview` / `golden-layout` 做停靠**：能力最全（网格、分割、序列化）。
  放弃是因为它们会带来与 Tailwind token 体系冲突的样式层和额外学习成本，而本项目卡片集合是**固定 6 张**、
  只有“左/右/浮出”三种位置；Zustand + HTML5 DnD 约 380 行即可覆盖，且持久化格式完全自控。
- **`react-resizable-panels` 的折叠态替代折叠卡片**：能实现折叠，但那张卡的“浮出”语义与拖拽跨栏都无法
  用它表达，最终仍要自建状态，故仅保留给视口分栏使用。
- **主题色只允许预设色板（不做自由取色）**：可控性最强、对比度天然达标。放弃是因为用户要求“可自定义
  主题色”，故改为任意 HEX + 自动派生，用派生算法守住对比度下限。

## Consequences

- 收益：标题栏、卡片、主题全部由 token 驱动，浅/深两套主题 + 任意强调色都不会出现白字压浅色底；
  用户可折叠卡片、跨栏搬运、把参数卡拖成悬浮窗放大，布局自动记忆，并可从标题栏一键重置。
- 代价：自绘标题栏不继承系统 Snap/Aero 手感，拖拽与三键行为由前端负责（浏览器模式下按钮禁用，
  Playwright 只能验证渲染与状态，不能验证真实窗口控制）；`decorations: false` 后必须维护窗口权限清单，
  漏一条权限会静默失效（`allow-start-dragging` 缺失时窗口拖不动且不报错）。
- 代价：新增三处持久化键（`skykit-dock-layout-v1`、`skykit-accent`、`mcsky-theme`），schema 变更需要写
  `version` 迁移；当前实现是“版本不符即回默认”，不保留迁移代码。
- 验证：`apps/desktop/src/lib/accent.test.ts`（派生规则与 HEX 规范化）、
  `apps/desktop/src/features/workspace/dock-store.test.ts`（停靠/浮出/重置）、既有 `primitives.test.tsx`；
  `pnpm --filter @skykit/desktop typecheck|lint|test:unit`（55 通过）与 `tauri build --bundles nsis` 均通过。
  Playwright E2E 与真实窗口最小化/最大化人工回归本轮未跑。
