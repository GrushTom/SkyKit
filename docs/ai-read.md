# PySide6 项目 shadcn/ui 风格现代化重构 —— 执行方案（v2）

> 本文档由原计划优化而来：把「原则性要求」改写成**可执行、可验收**的任务清单，并锁定技术决策。
> 执行顺序：阶段 0 → 5，每个阶段都有明确产物与验收标准。业务逻辑（图片转换、资源包生成、预览、导出）**一行不改**。

## 〇、阶段 1 分析结论（已完成，作为方案依据）

### 0.1 技术栈（已确认）

| 项 | 值 |
| --- | --- |
| Python | 3.12.10 |
| Qt 绑定 | **PySide6 6.12.0**（Qt 6.12.0），不是 PyPy/Qt5/PyQt6 |
| 窗口技术 | Qt Widgets + QtWebEngine（3D 预览） |
| 现有 UI 库 | fluent-blue 0.2.0（**迁移完成后移除**） |
| 测试 | pytest，110 passed |

### 0.2 项目结构（src 布局，6496 行 Python）

```text
src/
├─ main.py                  # 入口：QApplication + 主题 + 主窗口
├─ core/                    # 业务核心（不动）：cubemap/equirectangular/detector/optifine_converter/pack_builder/image_adjust/image_loader
├─ models/                  # 数据模型（不动）
├─ utils/                   # 图片与校验工具（不动）
└─ ui/                      # 本次重构范围
   ├─ main_window.py   1671 行  主窗口：信息栏/三栏 QSplitter/预览 Tab/右侧卡片/菜单/后台线程/导出流程
   ├─ settings_panel.py  873 行  左侧参数面板：导入区、功能设置、天空参数、制作按钮
   ├─ image_editor.py    714 行  图片调整页：AspectCropView + ImageEditorWidget（QGraphicsView 自绘选框）
   └─ preview_widget.py  665 行  QtWebEngine 3D 预览容器（与业务耦合低，只做容器与错误提示样式）
```

### 0.3 现有 UI 组件与耦合

- **窗口/页面**：1 个主窗口；主窗口内 3 个区域（左设置面板 / 中预览与图片调整 2 个 Tab / 右结果·接缝·导出·日志卡片）；1 个图片编辑器自绘视图；1 个 WebEngine 预览容器。无独立对话框页面（仅 QMessageBox 弹窗）。
- **原生控件使用**（重构时需统一风格）：`QLabel`(45)、`QComboBox`(15)、`QFrame`(13)、`QPushButton`(10)、`QScrollBar`(9)、`QTimeEdit`(7)、`QSlider`(6)、`QTabWidget`(6)、`QLineEdit`(5)、`QListWidget`(5)、`QScrollArea`(5)、`QProgressBar`(4)、`QSplitter`(4)、`QCheckBox`(QSS 中)、`QPlainTextEdit`、`QDoubleSpinBox`、`QGraphicsView`。
- **UI ↔ 业务耦合点**：`main_window.py` 直接 import `core/models/utils` 并持有 3 个 QThread worker；`settings_panel.py` 只依赖 `models`；`image_editor.py` 依赖 `core.image_adjust`；`preview_widget.py` 无业务依赖。→ **重构只能替换视觉层与控件封装，保留全部信号、槽、方法名、QSettings 键与拖拽事件。**
- **样式现状**：`main_window.py` 内 1 处 `setStyleSheet(DARK_STYLE)` 大段 QSS（约 200 行，硬编码颜色）；`image_editor.py`/`preview_widget.py` 各有 1–2 处局部 `setStyleSheet`；fluent-blue 仅 3 个 import 点（`main.py`、`main_window.py`、`settings_panel.py`）。
- **测试对 UI 的依赖**：`tests/` 不 import `ui.*`，仅 pytest 业务测试（110 个），因此 UI 重构不影响现有测试；另需补充 UI 冒烟脚本（非 pytest，临时脚本 + 截图验收）。

### 0.4 QtShadcn 可行性评估（结论：不采用）

- `qtshadcn` 1.1.0（MIT）已核实：定位是**样式/主题引擎**，通过 XML token + Jinja2 生成 QSS 并 apply 到 QApplication；**不提供** Card/Badge/Dialog/Toast/Table 等组件封装，也不提供图标系统。
- 采用它会新增 `jinja2/pydantic/darkdetect` 依赖，且仍需自写组件层，等于再引入一套框架；与「不要未经验证就引入多个 UI 框架」冲突。
- **决策**：自建轻量 shadcn 风格系统（`ui/theme` + `ui/components` + `ui/layouts` + `ui/pages` + `ui/icons`），完全基于原生 Qt Widgets，无第三方 UI 依赖；迁移完成后从依赖中移除 `fluent-blue`。

## 一、设计系统（Design Tokens）

### 1.1 颜色 Token（shadcn 命名，深/浅两套）

`background`、`foreground`、`card`、`card-foreground`、`popover`、`popover-foreground`、`primary`、`primary-foreground`、`secondary`、`secondary-foreground`、`muted`、`muted-foreground`、`accent`、`accent-foreground`、`destructive`、`destructive-foreground`、`border`、`input`、`ring`。

深色（默认，slate 色系）：`background #0b0f17`、`foreground #f4f4f5`、`card #111827`、`primary #e4e4e7`（primary-foreground `#0b0f17`）、`secondary #1b2432`、`muted #1f2937`、`muted-foreground #94a3b8`、`border #243041`、`ring #38bdf8`、`destructive #ef4444`。
浅色：`background #ffffff`、`foreground #0f172a`、`card #ffffff`、`primary #0f172a`、`secondary #f1f5f9`、`muted #f8fafc`、`muted-foreground #64748b`、`border #e2e8f0`、`ring #0ea5e9`。

### 1.2 尺寸与字体 Token

- `spacing`: 4 的倍数（4/8/12/16/24/32）；`radius`: sm 6 / md 8 / lg 12；`control-height`: sm 28 / md 32 / lg 40；`sidebar-width` 320–380 可拖拽；`header-height` 56。
- `font-family`："Microsoft YaHei UI", "Segoe UI", sans-serif；字号：xs 11 / sm 12 / base 13 / lg 15 / xl 18；行高 1.5；字重 400/500/600。

### 1.3 主题实现

- `ui/theme/tokens.py`：两套 `dict[str, str]`，`TOKENS: dict[str, dict]`。
- `ui/theme/theme_manager.py`：单例 `ThemeManager`，`mode` ∈ dark/light/system；`set_mode()` / `toggle()` 切换并 `QApplication.setStyleSheet(build_qss())`，发 `theme_changed` 信号；token 读取 API：`color("primary")`、`dim("radius_md")`、`font_size("base")`。
- `ui/theme/styles.py`：集中生成全量 QSS（唯一允许写 QSS 的地方），覆盖 QMainWindow/QWidget/QLabel/QPushButton/QLineEdit/QComboBox/QTimeEdit/QDoubleSpinBox/QSlider/QCheckBox/QRadioButton/QTabWidget/QTabBar/QScrollArea/QScrollBar/QListWidget/QPlainTextEdit/QProgressBar/QSplitter/QToolTip/QMenu 等；`QMessageBox` 与 `QFileDialog` 也随之统一。
- 页面/组件**禁止**再写 `setStyleSheet`（自绘控件除外，必须用 token 取色）。

## 二、组件库（ui/components）

必须实现（基于 Qt Widgets 的轻量封装，保留原生事件/信号/键盘交互）：

| 组件 | 类/API 要点 | 变体 |
| --- | --- | --- |
| Button | `Button(text, variant="default", size="md", icon=None, tooltip=None)`；继承 QPushButton，variant 存动态属性供 QSS 生效 | default / secondary / outline / ghost / destructive / link；disabled |
| Input | `Input(placeholder="", text="", error=False, password=False)`；继承 QLineEdit，`set_error(bool)` | 普通 / 密码 / 错误 / 禁用 |
| Card | `Card()` + `CardHeader(title, description)` + `CardContent()` + `CardFooter()`（QVBox 容器，统一内边距） | — |
| Badge | `Badge(text, variant="default")` | default / secondary / outline / destructive |
| Switch | `Switch(text="", checked=False)`：自绘滑块 + 动画 120ms，继承 QAbstractButton，保留 `toggled/isChecked/setChecked` | on/off/disabled |
| Checkbox | `Checkbox(text, checked=False)`：QCheckBox + 主题指示器 | checked/indeterminate/disabled |
| RadioGroup | `RadioGroup(options)` + `add_option`，`value` / `value_changed` | — |
| Select | `Select(options)`：QComboBox 封装，支持 `(label, value)` 与 `set_value/value` | default/size |
| Tabs | `Tabs()`：QTabWidget 封装，`add_tab(widget, text, icon=None)` | underline 风格 |
| Tooltip | `attach_tooltip(widget, text)`（QToolTip 样式由主题控制） | — |
| Toast | `Toast.show(parent, text, variant="default", duration=3000)`：右上角浮层，支持多队列 | default/success/destructive |
| Table | `Table(headers)`：QTableWidget 封装（表头/斑马纹/选中态） | — |
| Separator | `Separator(horizontal=True)` | — |
| Progress | `Progress(value=0)`：QProgressBar 封装 | determinate |
| Dialog | `Dialog(title, content_widget, confirm_text="确定", cancel_text="取消")`：QDialog + 底部操作区；`exec()` 返回是否确认 | — |

`ui/components/__init__.py` 统一导出。

## 三、图标（ui/icons）

- 内置 **Lucide 风格 SVG**（MIT，shadcn/ui 默认图标集）以内联 path 字符串嵌入 `ui/icons/__init__.py`：`icon(name, color=None, size=16) -> QIcon`。
- 首批图标：`code`(GitHub)、`message`(QQ群)、`globe`(博客)、`play`(B站)、`close`、`sun`、`moon`、`folder`、`image`、`settings`、`layout`、`chevron-down`、`check`、`x`、`external-link`、`rotate`、`zoom-in`、`zoom-out`、`download`。
- 颜色由主题 token 决定（图标按当前主题着色，切换主题时重建）。

## 四、布局与页面（ui/layouts、ui/pages）

- `ui/layouts/app_shell.py`：`Header`（高 56、左侧 logo+标题、右侧主题切换与链接图标按钮）与 `AppShell`（header + 内容区 QSplitter/堆叠，支持 header 隐藏后内容自动占满）。
- `ui/layouts/settings_layout.py`：`SettingsLayout`（标签左、控件右的两列表单网格，统一 86px 标签宽与 24px 行高）。
- `ui/pages/gallery.py`：组件展示页（新增「帮助 → 组件库」入口或开发快捷键），展示全部组件与深浅主题效果，带主题切换按钮。
- 主窗口现有三栏（左设置 / 中预览+图片调整 Tabs / 右结果卡片）保持信息架构，但改为 `AppShell` + 统一 header，右侧卡片改用 Card 组件。

## 五、迁移顺序与验收

### 阶段 3：Design System（先做）

1. `ui/theme/`：tokens、QSS 生成、ThemeManager（深/浅切换、持久化到 QSettings）。
2. `ui/icons/`：图标系统。
3. `ui/components/`：上表全部组件 + `__init__`。
4. `ui/pages/gallery.py`：组件展示页。
5. 验收：gallery 深/浅主题截图；`python -c "import ui.theme, ui.components, ui.pages.gallery"` 通过；无 fluent-blue 依赖。

### 阶段 4：逐页迁移（一次一页，每页后跑测试）

1. `main_window.py`：header/信息栏 → AppShell、视图菜单、右侧卡片、预览工具条、状态栏、QMessageBox → 保持方法与信号不变。
2. `settings_panel.py`：导入区、表单（SettingsLayout）、天空参数开关、制作按钮。
3. `image_editor.py`：工具栏按钮、底部操作区、自绘选框颜色改为 token 取色。
4. `preview_widget.py`：仅替换提示条样式与背景色 token。
5. `main.py`：移除 fluent-blue，改为 `ThemeManager` 初始化；窗口图标沿用 `assets/icons/app_icon.png`。
6. 验收：每步 `pytest tests -q` 全绿；临时 UI 冒烟脚本（实例化主窗口、加载图片、转换、导出）通过。

### 阶段 5：视觉验收

- 截图：深色/浅色 × 1580×960、1180×760；含图片调整页与右侧导出卡片。
- 检查项：布局对齐、间距（4 的倍数）、圆角一致（8/12）、边框颜色、字体层级、控件禁用/悬停/聚焦态、Tab 与卡片边界、无溢出截断。
- 迭代到满足后更新 `docs/screenshot*.png` 与 README。

### 阶段 6：收尾

- 移除 `fluent-blue` 依赖（requirements / pyproject / mcsky.spec 的数据收集与 hiddenimports 同步删除；`PySide6.QtSvg` 保留给图标系统使用）。
- README 增加「Design System / 组件库 / 主题切换」章节与截图。
- 重建 EXE 并做启动冒烟（窗口标题、主界面截图）。

## 六、风险与保护措施

| 风险 | 措施 |
| --- | --- |
| 重构破坏业务功能 | 只改 UI 层；不改 `core/models/utils`；保留全部公开方法、信号、QSettings 键；每页迁移后跑 pytest + 冒烟脚本 |
| QSS 全局化互相污染 | 所有 QSS 集中在 `ui/theme/styles.py`；组件只设 `variant` 动态属性，不写内联样式 |
| 自绘控件与主题不同步 | 自绘控件（Switch、选框、Toast）监听 `ThemeManager.theme_changed` 重绘 |
| 打包后缺 Qt 模块 | 图标系统继续使用 QtSvg；`mcsky.spec` 保留 `PySide6.QtSvg/QtSvgWidgets` hiddenimports |
| 移植后控件尺寸变化导致截断 | 阶段 5 多尺寸截图验收，必要时调整 `minimumSizeHint`/布局 stretch |
| 无 GPU 环境截图黑块 | 沿用现有 `_DummyPreview` 桩件 + offscreen 截图脚本 |

## 七、交付清单

1. 统一 Design System（tokens + 深浅主题 + 唯一 QSS 源）。
2. 可复用组件库（上表 14 类）+ 组件展示页。
3. 迁移后的主窗口/设置面板/图片调整页/预览容器（业务逻辑与入口不变）。
4. 深浅主题切换（视图菜单 + 持久化）。
5. 更新后的依赖、README、截图。
6. 全部测试通过（pytest 110+）与重新打包的 EXE。

## 八、执行状态（v1.4.0，已完成）

| 阶段 | 状态 | 证据 |
| --- | --- | --- |
| 0 分析 | ✅ | 结论见本文件第一部分 |
| 1 方案 | ✅ | 本文件（v2 执行方案） |
| 2 Design System | ✅ | `src/ui/theme/{tokens,styles,theme_manager}.py`、`src/ui/icons/`、`src/ui/layouts/` |
| 3 组件库 | ✅ | `src/ui/components/`（Button/Input/Card/Badge/Switch/Checkbox/Select/Tabs/Tooltip/Toast/Table/Dialog/Separator/Progress）+ `src/ui/pages/gallery.py` |
| 4 逐页迁移 | ✅ | `main_window.py` / `settings_panel.py` / `image_editor.py` / `preview_widget.py` / `main.py` 已迁移；`src/ui` 内 0 处 `setStyleSheet`、0 处 `fluent_blue` |
| 5 视觉验收 | ✅ | `docs/screenshot.png`、`screenshot_editor.png`、`screenshot_cts.png`、`screenshot_gallery.png`、`screenshot_gallery_light.png` |
| 6 收尾 | ✅ | requirements/pyproject/spec 已移除 fluent-blue（venv 中亦已卸载）；README 新增 Design System 章节；EXE 重新打包 |

验证记录：

- `pytest tests -q` → **110 passed**（业务核心未改动）。
- 卸载 `fluent-blue` 后独立运行：`python src/main.py` 相关导入与 17 项 GUI 端到端检查全部通过（样式表生成、组件库、图标、信息栏、面板显隐、天空参数开关、自动转换 3072×2048、接缝 99.9、ZIP-only 仅剩 `MySkyPack.zip`、CTS 六面导出、浅色主题）。
- 打包含 `PySide6.QtSvg` hiddenimports，启动冒烟通过。

