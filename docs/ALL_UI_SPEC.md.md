# SkyKit 全局 UI 设计与开发规范（ALL_UI_SPEC）

> **前置必读**：动手前先读 [`docs/SKYKIT_UI_SPEC.md.md`](SKYKIT_UI_SPEC.md.md)（硬性红线、三键规格、验收自检清单）；两者冲突时以 SKYKIT_UI_SPEC 为准，本文件是其可执行细则。

> **技术栈约束**：Tauri 2 + React + TypeScript + Vite + Tailwind CSS + shadcn/ui + Lucide React + Zustand + Three.js。  
> **职责边界红线**：本规范**仅约束视觉设计、窗口外壳、布局容器、主题系统与交互表现**。严禁借 UI 重绘修改 Python Core 图像处理算法、面映射、IPC 协议、资源包导出格式或既有业务逻辑。

---

## 1. 品牌标识与环境隔离红线

1. **软件显示名称**：应用内所有可见位置（自定义标题栏、HTML `<title>`、`tauri.conf.json` 窗口标题、关于弹窗、空状态引导）必须统一显示为 **`SkyKit`**。
2. **禁止开发信息泄露**：
   - 生产构建（`!import.meta.env.DEV`）的标题栏、状态栏、关于页严禁出现技术栈标签（`Tauri`、`React`、`Python`、`Three.js`）或「迁移进行中」等开发态文案。
   - 运行状态监控页、组件库展示页必须严格包裹在 `import.meta.env.DEV` 内，生产包零入口、零路由。
3. **核心设计原则**：
   - **视口优先（Viewport First）**：中央 3D 天空视口永远占据主视觉权重，周边功能模块以中性色卡片承载。
   - **卡片化与可拖出（Card-based & Tear-off）**：所有工具与参数以独立圆角卡片存在，支持折叠、拖拽排序、跨栏迁移与拖出为独立浮动面板。
   - **纯 Token 驱动**：组件内禁止硬编码色值（仅 3D 纯黑画布背景与窗口关闭按钮危险红 Hover 例外），全部颜色通过语义 CSS Variables 派生。

---

## 2. 无边框窗口与自绘三键规范（Tauri 2）

全面禁用 Windows 原生标题栏装饰，由前端绘制一体化标题栏与窗口控制三键。

### 2.1 Tauri 窗口与权限配置
- `apps/desktop/src-tauri/tauri.conf.json`：主窗口必须配置 `"title": "SkyKit"`、`"decorations": false`、`"resizable": true`、`"minWidth": 960`、`"minHeight": 620`。
- `apps/desktop/src-tauri/capabilities/default.json`：必须显式声明窗口控制权限：
  - `core:window:allow-start-dragging`
  - `core:window:allow-minimize`
  - `core:window:allow-maximize`
  - `core:window:allow-unmaximize`
  - `core:window:allow-toggle-maximize`
  - `core:window:allow-close`
  - `core:window:allow-is-maximized`

### 2.2 自绘标题栏结构（高度固定 `36px`）
标题栏背景 `var(--titlebar)`，底部 `1px solid var(--border)`，`select-none`，外层空白区绑定 `data-tauri-drag-region`（双击最大化由 Tauri 原生拖拽区或 `toggleMaximize()` 响应）；所有按钮/输入/菜单控件必须阻止拖拽冒泡。

| 区域 | 位置 | 内容规范 |
| :--- | :--- | :--- |
| **品牌与快捷菜单区** | 左侧 | `SkyKit` 品牌图标 + 加粗 `SkyKit` 名称（`13px / 600`）+ 版本号徽章 + 紧凑菜单入口（文件 / 视图 / 布局重置） |
| **模式与主状态区** | 居中 | 紧凑分段切换或开发模式页面切换（仅 DEV 显示运行状态/组件库）；生产态保持克制留白便于拖拽移动窗口 |
| **外观与窗口三键区** | 右侧 | 主题色自定义弹窗入口 + 明暗主题切换键 + 外链入口 + **自绘最小化 / 最大化还原 / 关闭三键** |

### 2.3 自绘窗口三键规格（缺一不可）
- 尺寸：宽 **`44px`** × 高 **`36px`**，直角无圆角，紧贴窗口最右上角，过渡 `120ms ease`。
- 图标：`lucide-react` 或 `10×10px` 精确矢量图标（`Minus`、`Square` / `Copy`、`X`），线宽 `1.5px`。
- 交互反馈：
  - **最小化（Minimize）**：调用 `getCurrentWindow().minimize()`；默认 `var(--muted-foreground)`，Hover 背景 `var(--surface-hover)`，前景 `var(--foreground)`。
  - **最大化 / 还原（Maximize / Restore）**：调用 `getCurrentWindow().toggleMaximize()`，监听窗口 resize 动态同步 `isMaximized()` 切换图标；Hover 背景 `var(--surface-hover)`。
  - **关闭（Close）**：调用 `getCurrentWindow().close()`；Hover 背景固定 `#E81123`、前景 `#FFFFFF`，按下 `#C50F1F`。
- 浏览器降级：非 Tauri 环境（Vitest / 浏览器预览）下三键安全降级，不抛未捕获异常。

---

## 3. 软件整体布局架构（参考 Blockbench）

采用 **五区卡片化工作台结构**，主工作区各区域之间通过 `6px` 槽位间距与 `1px solid var(--border)` 卡片描边自然区分，避免传统生硬的满屏分割线：

```text
+-------------------------------------------------------------------------+
| [Logo] SkyKit  v0.5.2  视图  布局      [模式/拖拽区]    [色板][☼] [─][□][×] | <- 36px 自绘标题栏
+-------------------------------------------------------------------------+
| [导入图片] [当前素材胶囊] | [调整] [转换预览] [生成材质包]   [左栏][右栏][重置] | <- 40px 主工具栏
+----------------+---------------------------------------+----------------+
|  左侧停靠槽     |                                       |  右侧停靠槽     |
|  (默认 280px)  |             中央 3D/2D 视口卡片         |  (默认 310px)  |
|  +----------+  |           (Three.js / 2D 贴图)         |  +----------+  |
|  | 卡片:素材 |  |                                       |  | 卡片:天空 |  |
|  +----------+  |           [底部悬浮 HUD 控件]           |  +----------+  |
|  +----------+  |                                       |  +----------+  |
|  | 卡片:设置 |  |                                       |  | 卡片:接缝 |  |
|  +----------+  |                                       |  +----------+  |
|                |                                       |  +----------+  |
|                |                                       |  | 卡片:资源包|  |
|                |                                       |  +----------+  |
|                |                                       |  +----------+  |
|                |                                       |  | 卡片:导出 |  |
|                |                                       |  +----------+  |
+----------------+---------------------------------------+----------------+
| [<] 转换引擎 · 已连接 | 就绪 / 进度条 / 错误提示      输出路径与快捷定位 [>] | <- 26px 底部状态栏
+-------------------------------------------------------------------------+
```

### 3.1 区域尺寸与响应式规范
1. **自绘标题栏**：高 `36px`。
2. **主工具栏（ActionBar）**：高 `40px`，集中呈现核心动作（导入、调整、转换、生成）、任务进度与左右停靠槽显隐开关。
3. **左右停靠槽（Dock Columns）**：使用 `react-resizable-panels` 支持鼠标拖拽调宽，背景 `var(--canvas)`，内部以 `gap: 6px` 垂直排布 `<DockCard>`；允许一键折叠/展开。
4. **中央视口卡片（Viewport Card）**：独立圆角卡片容器（`rounded-lg`，`border: 1px solid var(--border)`），内部承载 3D 实时预览（底部毛玻璃 HUD 浮条）或 2D 贴图六面网格。
5. **底部状态栏（StatusBar）**：高 `26px`，左右两侧提供一键收起/展开左右停靠槽的快捷按钮（参考 Blockbench），中间显示引擎状态与任务反馈，右侧展示最新产出物链接。

---

## 4. 卡片化与可拖拽停靠 / 浮出规范（Dockable & Tear-off）

所有左右侧功能模块必须封装为统一的 **`<DockCard>`** 组件，状态由独立 Zustand Store（`useDockStore`，持久化到 `localStorage`）管理，与业务状态完全解耦。

### 4.1 卡片视觉规格
- 容器：`rounded-lg`（`8px`），背景 `var(--card)`，描边 `1px solid var(--border)`，阴影 `var(--shadow-card)`。
- 卡片头部（`28px ~ 30px` 高）：
  - 背景 `var(--card-header)`，折叠时无底边框，展开时底部 `1px solid var(--border)`。
  - 左侧：拖拽握把图标（`GripVertical`）+ 功能图标 + 标题（`12px` / `font-semibold`）+ 可选状态徽章。
  - 右侧：折叠/展开按钮（`ChevronDown` / `ChevronRight`）+ **浮出 / 归位按钮**（停靠态显示 `ExternalLink` 浮出，浮出态显示 `Pin` / `CornerDownLeft` 归位）。
- 卡片内容区：内边距 `10px ~ 12px`，表单项间距 `8px`。

### 4.2 拖拽重排、跨栏停靠与浮出规则
1. **停靠态拖拽排序与跨栏迁移**：
   - 支持拖拽卡片头部在同侧停靠槽内上下换位，也支持直接拖入另一侧停靠槽（左 ↔ 右）。
   - 拖拽经过目标卡片或空停靠槽时，必须渲染 **`2px solid var(--primary)`** 与 **`var(--primary-soft)`** 高亮落点指示，禁止无反馈跳变。
2. **浮出为独立悬浮卡片（Tear-off / Floating）**：
   - **触发方式**：点击卡片头部「浮出」按钮，或将卡片拖出停靠槽释放到视口区域。
   - **视觉与交互**：浮出卡片采用 `position: fixed` 悬浮层，带 `var(--shadow-floating)` 阴影与 `1px solid var(--border-strong)` 边框；点击卡片自动置顶（递增 `zIndex`）；支持按住标题栏在窗口边界内自由拖动，并支持拖拽右下角手柄自由缩放（最小 `240 × 180px`）。
   - **归位方式**：点击浮出卡片头部的「归位」按钮，或拖动浮出卡片靠近左/右停靠槽释放，即刻自动吸附回停靠槽。
3. **布局重置**：标题栏与工具栏均提供「重置卡片布局」入口，一键将所有卡片恢复默认停靠位置、顺序与展开状态。

---

## 5. 双主题与用户自定义主题色规范

### 5.1 两套内置基础主题（明 / 暗）
通过 `<html>` 的 `.dark` 类切换，支持 `dark`（默认）、`light`、`system`（跟随系统），并在 `index.html` 首帧脚本同步恢复主题与主题色，杜绝首帧闪白。

| 语义 Token | 用途说明 | SkyKit Light（`:root`） | SkyKit Dark（`.dark`） |
| :--- | :--- | :--- | :--- |
| `--canvas` | 工作台最底层槽位与间隙底色 | `#E6E9EF` | `#121417` |
| `--titlebar` | 顶栏 `36px` 与底栏 `26px` 背景 | `#F1F3F7` | `#181B20` |
| `--background` | 工具栏与常规容器底色 | `#EEF0F4` | `#16191E` |
| `--panel` | 停靠槽/辅助面板底色 | `#F5F7FA` | `#1A1D23` |
| `--card` | 独立功能卡片主体背景 | `#FFFFFF` | `#20242B` |
| `--card-header` | 卡片 `28px` 拖拽标题栏背景 | `#F7F9FC` | `#252A33` |
| `--elevated` | 浮出卡片/弹窗/高亮控件背景 | `#FFFFFF` | `#282D37` |
| `--popover` | 下拉菜单/色板浮层背景 | `#FFFFFF` | `#242933` |
| `--surface-hover` | 标题栏/控件悬停底色 | `#E3E7EF` | `#303642` |
| `--foreground` | 主文本与主图标色 | `#161A22` | `#ECEFF4` |
| `--muted-foreground` | 次级标签与说明文字 | `#5B6475` | `#96A0B0` |
| `--border` | 卡片与分割线默认描边 | `#D9DFE8` | `#2C323D` |
| `--border-strong` | 浮出卡片/强调控件描边 | `#C3CBD8` | `#3C4452` |
| `--destructive` | 错误语义色与关闭键 Hover | `#DC2626` | `#E5484D` |
| `--success` | 成功语义色 | `#15803D` | `#30A46C` |
| `--warning` | 警告语义色 | `#B45309` | `#F5A623` |

### 5.2 用户自定义主题色（Custom Accent Color）派生规范
用户可在标题栏色板弹窗中选择内置预设（天空蓝 `#3B82F6`、琥珀金 `#E5A93C`、靛青 `#6366F1`、翠绿 `#10B981`、玫红 `#F43F5E`、紫罗兰 `#8B5CF6`、青碧 `#06B6D4`），或通过原生取色器 / HEX 输入框自由设定任意颜色，持久化至 `localStorage`（`skykit-accent`）。

每当主题色或明暗模式变更时，主题引擎自动派生并写入 `:root`：
- `--primary`：用户选定的主题主色（浅色模式下若主色过亮自动适当压暗以保证对比度）。
- `--primary-hover`：明度自动微调（暗色提亮 / 浅色压暗）。
- `--primary-foreground`：基于 WCAG 2.1 相对亮度计算自动切换 `#FFFFFF` 或 `#111827`，保证对比度 `>= 4.5:1`。
- `--primary-soft`：`color-mix(in srgb, var(--primary) 16%, transparent)`（用于拖拽落点框、选中胶囊、激活卡片高亮）。
- `--ring`：与 `--primary` 同步（用于输入框、滑块、按钮的 Focus 描边）。

---

## 6. 桌面高密度排版与控件尺寸规范

- **UI 字体**：`"Inter", "Microsoft YaHei UI", "Segoe UI", "PingFang SC", sans-serif`。
- **等宽数字字体**：`"Cascadia Mono", "JetBrains Mono", "Consolas", monospace`，所有坐标、分辨率、百分比、进度数值必须启用 `tabular-nums`。
- **尺寸规格**：
  - 标题栏品牌名：`13px` / `600`
  - 卡片标题：`12px` / `600`
  - 表单标签与控件正文：`12px` / `400`
  - 辅助说明与状态栏：`11px`
  - 输入框 / 下拉框：高 `28px`，圆角 `6px`
  - 常规按钮：高 `28px`，主导出按钮高 `34px`，工具栏图标按钮 `28×28px`
  - 动效时长：`110ms ~ 180ms`（`cubic-bezier(0.2, 0, 0, 1)`），遵守 `prefers-reduced-motion: reduce`。

---

## 7. 任务四态反馈规范

所有异步操作（图片检测、转换预览、裁剪/拉伸、资源包打包、CTS 六面导出）必须在 UI 层呈现完整四态：
1. **空闲态（Idle）**：主操作按钮可用，状态栏提示就绪或最近操作。
2. **进行态（Busy）**：工具栏与状态栏同步展示进度条与取消按钮，局部展示内联加载态，不阻塞主题切换与面板调整。
3. **成功态（Success）**：状态栏绿色提示 + 导出卡片展示输出路径与「打开输出位置」按钮。
4. **错误态（Error）**：使用 `--destructive` 清晰展示原因，保留用户已填参数。

---

## 8. 新手引导浮层（Onboarding Tour）规范

新手引导只在首次打开时自动播放，用「挖孔高亮 + 定位气泡」逐个指名功能区；它是纯前端覆盖层，不得调用后端或改动业务状态。

**结构与层级**
- Portal 到 `document.body`，根节点 `fixed inset-0 z-[10000]`，带 `data-tour-overlay` 与 `data-tour-step="{id}"` 便于 e2e 断言。
- 挖孔块：绝对定位、`8px` 外扩、`rounded-lg`、`border-primary` + `ring-2 ring-primary/40`，用 `boxShadow: 0 0 0 9999px var(--overlay)` 遮住其余区域；无目标时整屏使用 `var(--overlay)`。
- 气泡：`role="dialog" aria-modal="true"`，`data-tour-tooltip`，宽 `336px`（下限 `248px`），`bg-popover` / `border-border-strong` / `--radius-lg` / `shadow-floating`。

**内容与交互**
- 进度：顶部 `2px` 进度条 + 等宽数字 `n/13`；标题 `12px/600`，正文 `12px` 最多 3 行语义化说明。
- 右上：`跳过`（ghost，`11px`，直接跳到下一处功能区，末步隐藏）+ `X`（`aria-label="结束新手引导"`）。
- 底部：`← → 切换 · Esc 结束` 提示 + `上一步` / `下一步`；末步主按钮为 `完成`。
- 键盘：`Esc` 结束、`→`/`Enter` 前进、`←` 后退；结束或跳过完成后归还焦点。
- 播放期间遮罩拦截背景点击（`onMouseDown` 阻止默认行为），避免讲解中被改动参数。

**定位**
- 纯函数 `computeTourLayout(target, tooltip, viewport, placement)` 计算挖孔与气泡：优先目标下方，空间不足按 `top → bottom → right → left` 翻转，箭头内缩 `18px`；气泡始终被 `12px` 视口边距夹住。
- 目标选择器按顺序取第一个可见元素；窗口 resize、容器 scroll、目标 ResizeObserver 触发都重算。

**状态与存储**
- `localStorage["skykit-onboarding-v1"] = {"status":"done","version":1}`；存储不可用或数据损坏时退化为「未完成」，不崩溃、不静默跳过。
- 步骤定义集中在 `src/features/onboarding/steps.ts`（`TOUR_VERSION` 变更即视为需要重讲）。

---

## 9. 开发验收自检清单（PR / Commit 必查）

- [ ] `tauri.conf.json` 已设置 `decorations: false` 与标题 `SkyKit`，自绘最小化、最大化/还原、关闭三键及标题栏拖拽均可正常工作。
- [ ] 软件内所有可见品牌名称均统一为 **`SkyKit`**，生产构建无技术栈标签与开发态入口。
- [ ] 明暗两套主题可即时切换且首帧无闪白；用户可自定义任意主题色，主按钮、滑块、开关、拖拽落点框与聚焦环同步变色且对比度清晰。
- [ ] 左右工作区功能模块全部卡片化，支持折叠、同侧排序、跨栏拖拽、浮出为可移动/可缩放悬浮窗、以及一键归位与布局重置。
- [ ] 首次启动自动播放新手引导，逐个高亮讲解功能区；「跳过」进入下一块、`Esc` 结束、末步「完成」；结束后不再自动播放，工具栏 `?` 可重播。
- [ ] 前端 `typecheck`、`lint`、`test`、`build` 与 Rust `cargo check` 全部通过。
- [ ] 未修改任何 Python Core 算法、Rust Sidecar IPC 协议或导出文件契约。
