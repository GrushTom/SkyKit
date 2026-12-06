# 00 — 项目审计报告（只读基线）

- 审计对象：`mcSkyOverlayMaker` / MCSkyPackTool（当前工作目录）
- 审计日期：2026-12-06
- 审计提交：`327c314 feat(theme): implement shadcn style design system with theme management`（分支 `master`）
- 审计模式：**只读**（未修改任何源代码、依赖或项目结构；本轮仅新增本报告并更新 `docs/ai/03-feature-matrix.md`）
- 任务来源：`tasks/refactor/00-project-audit.md`；约束来源：`AGENTS.md`

---

## 1. 执行摘要

**结论：项目可以迁移，且迁移条件总体良好。**

关键事实：

1. **Python Core 已经与 Qt 解耦。** `src/core/*`、`src/models/*`、`src/utils/*` 中不存在任何 PySide6/Qt import（全量 grep 验证），可以无 GUI 运行。本轮在**未导入 PySide6** 的情况下完成了「检测 → 转换 → 打包」全流程（见 §11）。
2. **行为契约清晰且有测试。** 110 个 pytest 用例覆盖检测、六面朝向、OptiFine 布局、1.8.9 legacy 路径、properties、ZIP、CTS 命名、图片裁剪/缩放语义。
3. **主要迁移风险不在算法，而在边界**：当前 Core API 以内存中的 `PIL.Image` 为中心（`convert_image` 不接受路径）、3D 预览依赖 QtWebEngine 的本地页面 + 临时 PNG（`file://`）、UI 逻辑集中在一个 1509 行的 `MainWindow`、没有取消机制、没有协议层。
4. **仓库治理存在问题**：`AGENTS.md`、`tasks/` 未纳入版本控制；`docs/` 被 `.gitignore` 忽略，导致 `docs/ai/*.md` 不在仓库内；无 CI；README/pyproject 声明 MIT 但**没有 LICENSE 文件**；PySide6 的 LGPL/GPL 义务未在分发物中体现。

**建议下一步（等待审批）**：Gate A 通过后进入 P1 —— 先固化 golden fixtures，再把 `src/core` 抽成 `python-backend/src/sky_backend/core`（API 从「内存 Image」补齐为「路径/工作目录」门面），不改算法、不改输出。

---

## 2. 审计范围与方法

做了什么：

- 阅读 `AGENTS.md`、`docs/ai/`（00–07）、`tasks/refactor/00-project-audit.md`、`README.md`（447 行）。
- 盘点仓库树、`git status`、提交历史、被跟踪/被忽略文件、依赖版本与许可证。
- 逐模块阅读 `src/`（41 个 .py / 7973 行）与 `tests/`（10 个 .py / 1193 行）。
- 静态追踪 UI 动作 → 信号 → handler → Core 调用 → 输出文件。
- 运行现有测试：`.venv\Scripts\python.exe -m pytest tests -q` → **110 passed in 2.26s**。
- 运行无 Qt 的 Core 探针脚本（临时脚本放在 `%TEMP%`，输出只写到 `%TEMP%`）：验证 Core 可在不导入 PySide6 时完成检测/转换/打包，并记录耗时与 ZIP 内容。
- 导入冒烟：`QT_QPA_PLATFORM=offscreen python -c "import ui.main_window, ..."` → `ui import ok`, PySide6 6.12.0。

没有做什么（诚实声明）：

- 没有启动完整 GUI 窗口（审计只做只读分析，且无交互桌面/WebGL 环境）。
- 没有重建 EXE（沿用仓库内已有产物与历史冒烟记录）。
- 没有测量峰值内存、冷启动时间、真实 GPU 下的预览帧率。
- 没有在所有目标 MC 版本/真实 OptiFine 客户端中做端到端验证（仅有单元测试与历史实机反馈）。

---

## 3. 仓库与版本基线

### 3.1 Git 状态

| 项 | 值 |
|---|---|
| 分支 | `master`（与 `origin/master` 同步） |
| HEAD | `327c314 feat(theme): implement shadcn style design system with theme management` |
| 未提交 | `M .gitignore`（把空行改成 `docs/`）、`?? AGENTS.md`、`?? tasks/` |
| Tag | `v1.4.0`（已推送并发布 GitHub Release） |
| 跟踪文件数 | 70 |
| CI | 无（无 `.github/`） |

### 3.2 仓库治理风险（已核实）

- `docs/` 被 `.gitignore` 忽略；`git ls-files docs` 只包含 `docs/ai-read.md` 与 5 张截图。**`docs/ai/*.md`（架构/迁移/协议规范）不在版本控制中**，与 `AGENTS.md` 的 source-of-truth 秩序冲突。
- `AGENTS.md`、`tasks/refactor/*.md` 未跟踪；克隆仓库后无法获得迁移约束与任务。
- 无 `LICENSE` 文件（`Test-Path LICENSE,LICENSE.md,COPYING` 全为 False），但 `pyproject.toml` 声明 MIT、README 有「许可证 MIT」章节。
- `.gitignore` 的这处改动（`docs/`）是未提交工作区状态，审计未改动它。

### 3.3 目录结构（顶层）

```text
mcSkyPack/
  src/          # Python 源码（入口 + UI + Core + models + utils）
  tests/        # pytest（10 文件 / 110 用例）
  assets/       # icons/app_icon.png、preview/{preview.html,preview.js,preview.css,three.min.js}
  docs/         # ai-read.md、ai/*.md、screenshot*.png
  tasks/refactor/# 00–09 迁移任务（未跟踪）
  needed/       # 用户提供的 CTS 参考素材（被 .gitignore 忽略）
  dist/         # onedir 打包产物 + v1.4.0 release zip（被忽略）
  .venv/        # Python 3.12.10 虚拟环境（被忽略）
  AGENTS.md     # 迁移约束（未跟踪）
  build_exe.ps1 / mcsky.spec / pyproject.toml / requirements*.txt
```

### 3.4 代码规模

| 目录 | 文件数 | 行数 |
|---|---|---|
| `src/core/` | 7 | 1249 |
| `src/models/` | 2 | 275 |
| `src/utils/` | 3 | 267 |
| `src/ui/`（含 theme/components/icons/layouts/pages） | 27 | 4553 |
| `src/main.py` | 1 | 77 |
| **`src/` 合计** | **41** | **7973** |
| `tests/` | 10 | 1193 |

UI 中最大的三个文件：`main_window.py` 1509 行、`settings_panel.py` 873 行、`image_editor.py` 798 行。

---

## 4. 技术栈、依赖与打包

### 4.1 运行时依赖（实测版本）

| 依赖 | 版本 | 许可证（实测元数据） | 用途 |
|---|---|---|---|
| Python | 3.12.10 | PSF | 运行时 |
| PySide6 | 6.12.0（Qt 6.12.0） | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only | GUI + QtWebEngine + QtSvg |
| Pillow | 13.0.0 | MIT-CMU | 图像 IO/重采样/PNG |
| numpy | 2.5.5 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 | 方向向量/投影计算 |
| pytest | 9.2.0 | MIT | 测试（dev） |
| PyInstaller | 6.22.3 | GPLv2-or-later + 特例 | 打包（dev） |
| three.js | r150（仓库内 `assets/preview/three.min.js`，613,740 B） | MIT | 3D 预览 |

> 结论：迁移到 Tauri 后 PySide6 将从前端移除；**Python Core 仅保留 Pillow + numpy**，依赖体积与许可证复杂度都会显著下降。

### 4.2 打包配置

- `mcsky.spec`（151 行）：PyInstaller **onedir**，entry `src/main.py`，pathex `[src, 根]`，datas 显式 4 个 `assets/preview` 文件 + `assets/icons`；icon 候选；hiddenimports 含 `PySide6.QtWebEngineWidgets/QtWebEngineCore/QtWebChannel/QtSvg/QtSvgWidgets`；EXE/COLLECT 名 `MCSkyPackTool`、`console=False`、UPX 关闭。
- `build_exe.ps1`（130 行）：优先 `.venv` 解释器；`importlib.util.find_spec` 探测 PyInstaller；执行 `python -m PyInstaller --noconfirm mcsky.spec`；校验产物并打印大小；提示整目录分发。
- 现有产物：`dist/MCSkyPackTool/` 共 **635,927,488 B**，`MCSkyPackTool.exe` **5,360,996 B**；v1.4.0 发布 zip **242,725,078 B**。
- 迁移含义：Sidecar 可继续用 PyInstaller onedir（PyInstaller + Pillow + numpy，约几十 MB 量级，远小于当前含 QtWebEngine 的 636 MB）；Tauri 安装器只需携带 WebView2（Windows 10/11 通常已装）。

---

## 5. 当前应用架构（PySide6）

### 5.1 启动生命周期

`src/main.py` → `main()`：

1. 把 `src` 插入 `sys.path`（`src/main.py:12-13`）。
2. 解析 `--open/-o/--open=`（`src/main.py:24-44`）。
3. 创建 `QApplication`，设置应用名/显示名/版本/图标（`:53-57`）。
4. `ThemeManager.instance().load_state()` + `apply_to_app(app)`（`:59-61`，主题从 QSettings `ui/theme` 恢复，应用全局 QSS）。
5. `MainWindow().show()`（`:63-64`），可选启动载入图片（`:66-71`）。
6. `app.exec()`。

### 5.2 主窗口结构（`src/ui/main_window.py`）

- 顶部：可关闭的 `Header`（图标 + 标题/副标题 + GitHub/QQ 群/博客/B 站链接 + 主题按钮 + `×`）。
- 三栏 `QSplitter`：左 `SettingsPanel`（固定/最小宽 360，滚动）、中 `QTabWidget`（「3D 预览」= `PreviewWidget` + 工具条；「图片调整」= `ImageEditorWidget`）、右 `QScrollArea`（转换结果 / 接缝检查 / 导出设置 / 日志）。
- 状态栏：状态文本 + 进度条。
- 菜单：文件（导入、生成材质包、退出）、视图（横幅/三面板/天空参数开关、恢复布局、深/浅主题）、帮助（关于）。
- 未使用 `QMainWindow` 的 dock 机制；布局自定义靠显隐 + `QSplitter.sizes()` + QSettings 持久化（`main_window.py:413-452`）。

### 5.3 线程模型（关键）

三个 `QThread` worker，均在 `run()` 内同步执行 Core 调用，通过 Qt Signal 回传：

| Worker | 输入 | 调用 | 信号 |
|---|---|---|---|
| `LoadWorker` | 路径 | `load_image()` + `detect_image()` | `loaded(LoadedImage, DetectionResult)` / `failed(str)` |
| `ConvertWorker` | `LoadedImage` + `PackSettings` | `convert_image(..., progress=...)` | `progress_changed(int, str)` / `converted(ConversionResult)` / `failed(str)` |
| `ExportWorker` | `ConversionResult` + `PackSettings` | `build_pack(..., progress=...)` | `progress_changed` / `exported(BuildResult)` / `failed` |

- 同一时刻只保留一个 worker（`self._worker`），`_busy` 期间禁用相关控件。
- `closeEvent` 会 `requestInterruption()` + `wait(2000)`（`main_window.py:1464-1485`），但 **Core/转换循环不检查中断标志，因此长任务实际不可取消**（见风险 R-H3）。

### 5.4 数据流

```text
拖拽/选择文件
  → MainWindow._start_load → LoadWorker → load_image(path) + detect_image()
  → _on_loaded: 更新左栏缩略图/元信息；比例不符或需用户选择时切到「图片调整」并停止自动转换
  → 比例符合 → _start_convert → ConvertWorker → convert_image()
  → ConversionResult{faces(6×PIL), sky_texture(PIL), seam_report, notes, supersample}
  → 右栏结果/接缝/预计输出 + PreviewWidget.set_cubemap(faces)
  → 导出：plan_pack() 预检/估算 → 确认框 → ExportWorker → build_pack() → ZIP/目录
  → CTS：export_cts_faces(faces, output_dir, source_stem)
```

图片全程在内存中以 `PIL.Image` 传递（不落盘）；**只有预览**会把六面写成临时 PNG（`tempfile.mkdtemp`），再把 `file://` URL 交给页面（`preview_widget.py:590-616`）。

---

## 6. 核心模块职责与 API（迁移边界的直接依据）

| 模块 | 职责 | 关键 API（签名要点） | 副作用 | Qt 依赖 | 测试 |
|---|---|---|---|---|---|
| `core/image_loader.py` | 文件→RGB `LoadedImage`，EXIF 自动转正，尺寸护栏 | `load_image(path)`, `load_pil(image, name=None)`, `LoadedImage(path,image,format)` | 读文件 | 无 | test_utils |
| `core/image_detector.py` | 类型识别（2:1 / 3:2 / 其他）与建议分辨率 | `detect_image(source) -> DetectionResult(kind, confidence, ratio, needs_user_choice, is_custom_sky, …)` | 无 | 无 | test_image_detector |
| `core/equirectangular.py` | 经纬度投影 → 六面（分块行渲染 + 可选 2× 超采样） | `equirect_to_faces(image, face_size, progress=None, supersample=None)` | 无 | 无 | test_optifine_converter/test_cubemap |
| `core/cubemap.py` | 六面基向量/方向↔UV/3×2 合成/拆分/12 边接缝评分 | `CUBE_BASIS`, `compose_sky_texture`, `split_sky_texture`, `check_seams -> SeamReport` | 无 | 无 | test_cubemap |
| `core/optifine_converter.py` | 统一转换入口：AUTO/全景/模板/普通三路 + properties 文本 | `convert_image(source, settings=None, *, kind=None, face_size=None, progress=None) -> ConversionResult`；`sky_properties_text`；`template_net_to_faces` | 无（纯内存） | 无 | test_optifine_converter |
| `core/image_adjust.py` | 比例裁剪/拉伸/选区规范化（纯几何） | `aspect_for_kind`, `target_size_for`, `largest_centered_crop`, `normalize_crop`, `apply_crop`, `apply_stretch` | 无 | 无 | test_image_adjust |
| `core/pack_builder.py` | 资源包规划/构建/ZIP/结构校验/CTS 六面导出 | `plan_pack`, `build_pack`, `create_zip`, `validate_pack_structure`, `cts_face_filenames`, `export_cts_faces` | **写文件/删目录/建 ZIP** | 无 | test_pack_builder + test_zip_export + test_cts_export |
| `models/settings.py` | 常量与设置数据类（面序、版本表、布局、颜色无关的枚举） | `FACE_ORDER`, `MC_VERSIONS`, `PackLayout`, `pack_layout_for`, `ImageKind`, `SkyProperties`, `PackSettings` | 无 | 无 | 多处 |
| `utils/image_utils.py` | 图像基础工具（双线性采样、网格切分/合成、PNG 保存） | `sample_bilinear`, `split_grid`, `compose_grid`, `save_png`, `ensure_rgb` | 写 PNG | 无 | test_utils |
| `utils/validation.py` | 名称/尺寸/面字典校验 | `sanitize_pack_name`, `validate_pack_name`, `validate_faces_dict`, `sanitize_file_stem` | 无 | 无 | test_utils |

**重要 API 事实（本轮实测）**：`convert_image(source)` 只接受 `LoadedImage` 或 `PIL.Image`，**传入 `pathlib.Path` 会抛 `AttributeError: 'WindowsPath' object has no attribute 'mode'`**（`optifine_converter.py:127` → `load_pil`）。Sidecar 必须在服务层先 `load_image(path)`，或扩展门面（不推荐直接改算法函数签名）。

---

## 7. UI 动作 → Core 追踪（命令/服务的雏形）

| UI 动作 | 触发点 | handler | Core 调用 | 输出/副作用 |
|---|---|---|---|---|
| 选择图片 | 「选择图片」按钮 / 菜单 Ctrl+O / 窗口拖拽 | `_choose_image` / `dropEvent` → `_start_load` | `LoadWorker` → `load_image`, `detect_image` | 左栏缩略图/元信息、日志、可能弹「确认图片类型」 |
| 载入后自动转换 | `_on_loaded` 尾部 `QTimer.singleShot(0, _start_convert)` | `_start_convert` | `convert_image` | 右栏结果/接缝、预览贴图、状态栏 |
| 调整图片 | 左栏「调整图片…」→ `adjust_requested`；或比例不符自动切页 | `_open_image_editor`；页内 `edit_applied` → `_on_image_edited` | `image_editor` 内部用 `core.image_adjust`（`apply_crop`/`apply_stretch`/`target_size_for`） | 生成调整后的 `PIL.Image`，重新检测并自动转换 |
| 恢复原图 | 调整页「恢复原图」 | `_on_revert_image` | `detect_image` | 回滚到原始图片并重新转换 |
| 更改类型/分辨率/天空参数 | 左栏控件 → `kind_changed`/`face_size_changed`/`settings_changed` | `_on_panel_changed` | 无 Core 调用（仅收集设置） | 记录日志；分辨率变化提示需重新「制作图片」 |
| 预览交互 | 工具条（视角/缩放/亮度/背景/接缝/方向/旋转/自动旋转） | `_preview.set_options` / `set_sky_rotation` / `reset_view` | 无（纯 JS） | QtWebEngine 页面状态 |
| 生成材质包 | 菜单 Ctrl+S / 「生成材质包」 | `_start_export` → `ExportWorker` | `plan_pack`（预检/估算）→ `build_pack` | 写目录/ZIP；成功对话框 + 可打开目录 |
| 按 CTS 方位导出六面 | 右栏按钮 | `_export_cts_faces` | `export_cts_faces` | 输出 `{源stem}_{bottom…right}.png` |
| 打开输出目录 | 按钮 | `_open_output_dir` / `_open_path` | 无（`os.startfile`） | 唤起资源管理器 |
| 主题/布局 | 视图菜单、分隔条、关闭横幅 | `_set_*_visible` / `_switch_theme` / `_reset_layout` | 无 | QSettings 持久化（`GrushTom/MCSkyPackTool`） |

**可迁移性判断**：以上动作几乎都能一对一映射为协议方法（`inspect_image` / `import_image` / `adjust_image` / `convert_image` / `check_seams` / `plan_pack` / `build_pack` / `export_faces` / `cancel_task`），不需要改算法。

---

## 8. 3D 预览实现与数据流（迁移重点）

- 载体：`QWebEngineView` 加载本地 `assets/preview/preview.html`（`QUrl.fromLocalFile`），启用 `LocalContentCanAccessFileUrls=True`、禁用远程 URL。
- 页面：`window.SkyPreview`（`assets/preview/preview.js`，约 864 行）暴露 `init / setCubemap / setOptions / setView / resetView / setSkyRotation / debugSample / getState`；`FACE_ORDER = ['bottom','top','east','south','west','north']`；three.js r150 的 `WebGLRenderer + Scene + PerspectiveCamera + requestAnimationFrame`；六面用显式基向量建面，纹理 `flipY=false`，相机在原点，+X=东/+Y=上/+Z=南。
- 选项：brightness（0.2–3）、background（checker/black/gradient）、showSeams、showLabels、autoRotate、autoRotateSpeed、fov（30–100）、skyRotation（`main_window.py:1337-1347` 实际只下发 brightness/background/showSeams/showLabels/autoRotate）。
- 贴图传输：Python 把六面写临时 PNG，经 `file://` URL 传给页面（**当前就避免了 Base64 大负载**，与 AGENTS 规则方向一致）。
- 交互：指针拖拽（yaw/pitch）、滚轮调 fov、双击复位、右键菜单屏蔽、`webglcontextlost` 提示；`debugSample(yaw,pitch)` 纯 CPU 计算落面与 UV（不依赖 WebGL，可用于自动化校验）。
- 已知限制：无 GPU/未启用 WebGL 时预览空白并显示中文提示；页面错误只上报控制台 error 级消息（去重）；方向标签半径 0.86、不使用 `skyRotation` 参与 debugSample。
- 迁移判断：Three.js 代码可整体移植到 React feature（`features/sky-preview`），但需要**为 UV/朝向/接缝/选项建立自动化测试**（当前只有历史手动断言，仓库中没有 JS 测试）。

---

## 9. 输出契约（必须逐字节/逐像素保留）

### 9.1 `sky0.png` 六面布局（OptiFine，3 列 × 2 行）

| 行 | 列 1 | 列 2 | 列 3 |
|---|---|---|---|
| 0 | `bottom`（底面/down） | `top`（顶面/up） | `east`（东面/+X） |
| 1 | `south`（南面/+Z） | `west`（西面/-X） | `north`（北面/-Z） |

每面 `(out, right, down)` 基向量（世界系 +X=东、+Y=上、+Z=南，`out = right × down`）：

- bottom `(0,-1,0) / (0,0,-1) / (1,0,0)`；top `(0,1,0) / (0,0,-1) / (-1,0,0)`；east `(1,0,0) / (0,0,1) / (0,-1,0)`；south `(0,0,1) / (-1,0,0) / (0,-1,0)`；west `(-1,0,0) / (0,0,-1) / (0,-1,0)`；north `(0,0,-1) / (1,0,0) / (0,-1,0)`。

### 9.2 输入类型语义

- 2:1 → 等距柱状全景（u=0 左/1 右环绕，v=0 顶；u=0.5 北，u=0.75 东），球面反投影。
- 3:2 → 通用立方体贴图模板，官方模板布局为 `bottom/top/south` + `west/north/east`；`TEMPLATE_CELL_FOR_FACE = {bottom:0, top:1, south:2, west:3, north:4, east:5}`，`RY_MINUS_90` 关系逐格旋转/镜像。
- 其他 → `PLAIN`：3×2 六格按 1-6（左上→右下）依次对应 `FACE_ORDER`（底面/顶面/东面/南面/西面/北面），不再旋转。
- `ImageKind.CUBEMAP` 只按模板解释；**已做好的 sky0.png 要选「普通图片」**（README 已说明）。

### 9.3 `sky0.properties`（实测）

```text
# OptiFine 自定义天空配置（由 MC 天空材质包工具生成）
# 时间格式：hh:mm（24 小时制），按日出/日落淡入淡出。
source=./sky0.png
blend=add
rotate=true
speed=1
startFadeIn=06:00
endFadeIn=07:00
startFadeOut=18:00
endFadeOut=19:00
```

- 四个时间必须同时存在（OptiFine `isValid()` 要求，四段和 = 24000 tick）。
- `use_fade=False`（界面关闭淡入淡出）时写 `ALWAYS_ON_TIMES=("05:00","06:00","04:00","05:00")`，并在注释中解释「无法严格 24h 恒亮」。
- 实际文件为 **CRLF** 行尾（本轮实测），构建时间写入 README.txt（因此 ZIP 非完全确定性）。

### 9.4 `pack.mcmeta`

`{"pack": {"pack_format": <int>, "description": "由 MC 天空材质包工具生成的 OptiFine 自定义天空"}}`（`pack_format` 由 `MC_VERSIONS` 决定，如 1.20.1→15、1.8.9→1）。

### 9.5 输出路径

- 现代布局：`assets/minecraft/optifine/sky/world0/sky0.png` + `sky0.properties`。
- 1.8.9 legacy：`assets/minecraft/mcpatcher/sky/world0/sky1.png` + `sky1.properties`，`pack_format=1`，properties `source=./sky1.png`。
- ZIP 内另有 `pack.mcmeta`、`README.txt`、`cubemap/{bottom,top,east,south,west,north}.png`（`export_faces=True` 时）。
- `export_zip=True`（默认）→ **zip_only**：只保留 ZIP，临时构建目录 `.{name}_building` 在打包后删除；`export_zip=False` → 保留资源包文件夹。该行为有 6 个专门测试。

### 9.6 CTS 六面导出

`CTS_FACE_ORDER=("bottom","top","back","left","front","right")`，内部映射 `CTS_NAME_FOR_FACE={bottom:bottom, top:top, east:back, south:left, west:front, north:right}`（依据用户提供的 `needed/cloud1.png` 实机验证：同名面不旋转放入对应格）；文件名 `{source_stem}_{方位名}.png`，`source_stem` 经 `sanitize_file_stem`。

---

## 10. 功能矩阵（现状核实）

状态定义：`verified` = 代码 + 测试/可复现行为共同证明；`partial` = 已实现但覆盖不足或有已知限制；`missing` = 目标架构需要但当前不存在；`unknown` = 本轮未验证。

| Area | Capability | Status | Evidence |
|---|---|---|---|
| Import | PNG/JPG/JPEG/WebP | verified | `utils/image_utils.py` `SUPPORTED_IMAGE_EXTS`；`image_loader.load_image`；`tests/test_utils.py::test_load_image_from_file` |
| Import | 拖拽 | verified | `main_window.dropEvent`（窗口级）+ `settings_panel.dropEvent`（面板级）；非图片文件给中文提示 |
| Detection | 2:1 全景 | verified | 2:1±5% → `ImageKind.EQUIRECTANGULAR`，conf 0.92；`test_two_to_one_is_equirectangular` |
| Detection | 3:2 Cubemap | verified | 3:2±5% → `CUBEMAP`，conf 0.85/0.7；`test_3x2_with_distinct_cells_is_cubemap_not_custom_sky` |
| Detection | 其他六面布局 | verified（PLAIN 语义） | 非 2:1/3:2 → `PLAIN` + 必须用户选择；`test_four_to_three_needs_user_choice` |
| Detection | 已是 OptiFine sky0.png 的启发式 | partial | `is_custom_sky` 在 detector 中计算（`image_detector.py:87`）但 **src 内无任何消费点**；行为上仍需用户手选「普通图片」 |
| Editing | 比例裁剪 | verified | `core/image_adjust.py` + `image_editor.py` 选区（锁定比例、四角拖拽、最小 8px）；`test_image_adjust.py` 17 例；**UI 框几何未单元测试** |
| Editing | resize/目标分辨率 | verified | `target_size_for` 2:1→4N×2N、3:2→3N×2N；`apply_stretch` 非等比；默认不放大 |
| Conversion | 256/512/1024/2048 | verified | `FACE_SIZES` + `validate_face_size`；本轮实测三档均成功 |
| Conversion | 六面顺序与朝向 | verified | `CUBE_BASIS`/`FACE_ORDER`；`test_face_order_is_optifine_layout`、`test_equirect_face_pixels_follow_optifine_orientation` 等 30+ 断言 |
| Preview | Three.js 天空预览 | verified（代码）/ unknown（真实 GPU） | `preview.js` + `preview_widget.py`；本轮未启动窗口，历史记录功能正常 |
| Preview | 旋转/缩放 | verified（代码） | 指针拖拽 yaw/pitch、滚轮 fov、双击复位、`resetView` |
| Preview | 亮度/背景 | verified（代码） | `set_options` brightness/background（checker/black/gradient）；亮度仅预览、不改导出 |
| Preview | 接缝可视化 | verified（代码） | `showSeams` 白线 + 方向标签 `showLabels`（默认开） |
| Pack | OptiFine 配置编辑 | verified | `SkyProperties`（blend 9 种、rotate、speed、4 个 fade 时间、use_fade 开关） |
| Pack | 1.8.9 legacy 输出 | verified | `LEGACY_SKY_LAYOUT` + `pack_layout_for`；`test_1_8_9_pack_uses_mcpatcher_layout` |
| Pack | 现代 OptiFine 输出 | verified | `MODERN_SKY_LAYOUT`；`test_modern_pack_keeps_optifine_layout` |
| Export | ZIP 资源包 | verified | `build_pack`/`create_zip`；本轮实测 ZIP 条目与提取 |
| Export | 单面 PNG | verified | `export_faces` → `cubemap/*.png`；`test_export_faces_disabled` 覆盖开关 |
| Export | 合成六面 PNG | verified | `sky0.png`（3N×2N）；`test_zip_entries_and_extraction` |
| Export | CTS 输出 | verified | `export_cts_faces` + 7 个测试；本轮未重复运行但测试通过 |
| Export | ZIP 优先（zip_only） | verified | `test_zip_export.py` 6 例；本轮实测只留 `AuditPack.zip`、`files=()` |
| Settings | 深/浅主题 | verified | `ui/theme`（tokens + ThemeManager + QSettings `ui/theme`）；本轮 import 冒烟通过 |
| Settings | 面板显隐/布局持久化 | verified | `main_window.py:413-452`（banner/panel/splitter/geometry）；QSettings `GrushTom/MCSkyPackTool` |
| Settings | 顶部信息栏 + 链接 | verified | `Header`（GitHub/QQ/博客/B站）+ 关闭按钮；`QDesktopServices.openUrl` |
| Reliability | 进度 | verified（代码） | worker `progress_changed` → 状态栏进度条；`convert_image`/`build_pack` 有 progress 回调 |
| Reliability | 取消 | **missing** | src 内无 `cancel`/中断轮询；仅关窗时 `requestInterruption()+wait(2000)`，转换循环不检查 |
| Reliability | 错误提示 | verified | `ImageError` 中文消息 + `QMessageBox.warning` + 日志；异常路径多数有测试 |

---

## 11. 测试与复现证据

### 11.1 现有测试

命令：`.venv\Scripts\python.exe -m pytest tests -q`
结果：**110 passed in 2.26s**（分支 `master` / `327c314`，Python 3.12.10）。

| 测试文件 | 用例数 | 覆盖 |
|---|---|---|
| `test_cubemap.py` | 14 | 面序/基向量/UV/合成拆分/接缝/缩略图 |
| `test_optifine_converter.py` | 19 | 转换分支/朝向/模板/普通/自动检测/properties/进度/参数校验 |
| `test_image_detector.py` | 7 | 2:1、3:2、需用户选择、中文摘要、错误 |
| `test_pack_builder.py` | 17 | 结构/mcmeta/properties/ZIP/开关/布局/校验 |
| `test_zip_export.py` | 6 | zip_only 语义/清理/摘要/faces 开关 |
| `test_cts_export.py` | 7 | CTS 顺序/命名/像素映射/参数校验 |
| `test_image_adjust.py` | 17 | 比例/裁剪/缩放/边界 |
| `test_utils.py` | 17 | 网格/采样/校验/加载/EXIF |
| `helpers.py` / `conftest.py` | — | 程序生成测试图（coded/smooth equirect、faces、template net、plain 3×2） |

缺口（实际存在，非推测）：

- **无 golden/基准图像文件**：所有图像断言都是程序内生成 + 相对比较；跨 Pillow/numpy 版本或重写边界时缺少「逐像素可回放」的固定基准。
- **无 JS/前端测试**：Three.js 预览、UV、方向标签、接缝开关没有自动化测试（历史仅手动/临时脚本断言）。
- **无协议/取消/并发测试**（当前无协议层）。
- **无 GUI 自动化测试**（窗口级流程不在 pytest 内）。

### 11.2 无 Qt 的 Core 探针（本轮新增证据）

脚本：`%TEMP%\mcsky_audit_core_probe.py`（不入库），输出目录 `%TEMP%\mcsky_audit_core`。

- 断言 `PySide6 not in sys.modules` 成立（导入 `core.*` + `models.settings` 未拉起 Qt）。
- 输入：程序生成 2048×1024 2:1 全景（渐变天空 + 椭圆太阳 + 地平线）。
- 输出摘要：

| face_size | sky 尺寸 | 接缝分 | supersample | 耗时（本机，单次） |
|---|---|---|---|---|
| 256 | 768×512 | 98.9 | 2 | 0.45 s |
| 1024 | 3072×2048 | 99.7 | 2 | 7.12 s |
| 2048 | 6144×4096 | 99.9 | 1 | 6.85 s |

> 注意：1024 比 2048 更慢，原因是 `pick_supersample` 仅在 `face_size <= 1024` 且源宽 ≥ 2×face 时启用 2× 超采样。此规则是**性能契约**，迁移时不要随意改动。

- `plan_pack`：`zip_only=True`；`build_pack` 返回 `files=[]`，ZIP 条目为：
  `README.txt`、`assets/minecraft/optifine/sky/world0/sky0.png`、`.../sky0.properties`、`cubemap/{bottom,east,north,south,top,west}.png`、`pack.mcmeta`（共 10 项）。
- `pack.mcmeta`：`pack_format=15`、中文 description；`sky0.png` 84901 B（PNG `optimize=True`）。
- properties 内容与 §9.3 一致；三个文本文件行尾均为 **CRLF**。
- 六面中心像素抽查（编码图）：bottom `(159,128,0)`、top `(95,128,0)`、east `(192,128,0)`、south `(1,128,0)`、west `(65,128,0)`、north `(128,128,0)` —— 与 `CUBE_BASIS` 的方向约定一致（u=0.5 北、u=0.75 东）。

### 11.3 其他验证

- `QT_QPA_PLATFORM=offscreen` 下导入 `ui.main_window / settings_panel / image_editor / preview_widget / components / layouts / theme` 全部成功（无窗口创建）。
- 依赖许可证元数据由 `importlib.metadata` 实测（§4.1）。
- 未运行：EXE 重建、真实 GUI 交互、真实 WebGL 渲染、干净 Windows 安装测试。

---

## 12. Source → Target 映射建议

| 现有 | 目标 | 说明 |
|---|---|---|
| `src/core/*` | `python-backend/src/sky_backend/core/*` | 算法不动；只允许改 import 路径、类型注释、增加纯函数门面 |
| `src/models/settings.py` | `python-backend/src/sky_backend/models/settings.py` + `packages/shared-types` | Python 为权威；前端 Zod schema 与之对照生成/手写校验 |
| `src/utils/{image_utils,validation}.py` | `python-backend/src/sky_backend/utils/*` | 不进入 Rust |
| `core.optifine_converter.convert_image` | `services.convert_sky` + 协议 `convert_image` | 输入：文件路径 + 选项；输出：面文件路径 + 元数据 + 接缝报告；**不传图片字节** |
| `core.pack_builder.*` | `services.build_pack/plan_pack/export_cts_faces` + 协议同名方法 | 文件系统写入需在 Rust 侧做路径策略/权限（受控 FS） |
| `src/ui/main_window.py` 的 QThread workers | Rust `backend` 进程管理器 + 协议 `request/task/event` | Rust 负责 spawn/生命周期/崩溃重启/取消转发 |
| `_start_load` / `detect_image` | 协议 `inspect_image` / `import_image` | 返回类型、比例、置信度、needs_user_choice、建议分辨率 |
| `image_editor.py`（`AspectCropView` + `ImageEditorWidget`） | React `features/image-editor` | 需要一个 React 画布组件（canvas/DOM 覆盖层）复刻：100% 原尺寸、锁定比例框、四角手柄、遮罩、三分线、框选/一键裁剪/一键拉伸；几何计算保留在 Python（`image_adjust`）或前端 Zod 校验后交后端 |
| `assets/preview/preview.js` + `preview.css` + `preview.html` | React `features/sky-preview`（Three.js 保留） | 六面基向量/贴图加载/选项/接缝/标签/debugSample 需移植；**先保留 JS 逻辑、用 React 管理生命周期** |
| `ui/theme` tokens + `styles.py` QSS | `packages/design-system`（Tailwind + shadcn/ui） | 颜色/圆角/间距/字体 token 已有明确值，可 1:1 映射；QSS 选择器不复用 |
| `ui/icons`（内联 SVG + QtSvg） | Lucide React | 图标名可映射（code/message/globe/play/close/sun/moon/folder/image/settings/layout/external-link/rotate/zoom/download 等） |
| `ui/components/*` 15 个 | shadcn/ui 组件 + 项目自有 variants | Button/Input/Card/Badge/Switch/Checkbox/Select/Tabs/Tooltip/Toast/Table/Separator/Progress/Dialog/Textarea 均有对应物 |
| `ui/layouts`（Header/AppShell/Sidebar/SettingsLayout/PageHeader） | `apps/desktop/src/components/layout` | 布局自定义语义（横幅/三面板显隐/splitter）迁移为 React 状态 + 持久化 |
| `ui/pages/gallery.py` | 开发用组件展示页（Storybook 式路由/页面） | 迁移期保留，便于视觉回归 |
| QSettings（`GrushTom/MCSkyPackTool`：`ui/theme`、`banner_visible`、`panel_*`、`sky_details_visible`、`splitter_sizes`、`window_geometry`） | Tauri store（JSON 文件） | 键名/默认值/恢复语义需保留；迁移一次性导入旧设置可选 |
| `mcsky.spec` + `build_exe.ps1` | `python-backend/build.ps1`（PyInstaller onedir Sidecar）+ `npm/pnpm tauri build` | Sidecar 命名/权限/资源路径需按 Tauri 规范重新验证 |
| `src/main.py` | Tauri 入口 + Sidecar spawn + 前端桥接 | Python 不再负责窗口/主题/图标 |
| `tests/` | `python-backend/tests/`（保留/迁移）+ `vitest` + `playwright` | 现有 110 例应原样保留并通过；不要改断言 |

---

## 13. 迁移风险登记（Critical / High / Medium / Low）

| ID | 等级 | 风险 | 证据 | 影响 | 缓解 |
|---|---|---|---|---|---|
| R-C1 | **Critical** | Core 边界未定：`convert_image` 只收 `LoadedImage/PIL.Image`，无路径门面、无工作目录约定 | 本轮实测 `convert_image(Path)` 抛 `AttributeError`（`optifine_converter.py:127`） | 一旦按「路径 + 元数据」设计 IPC，需改动调用方式，容易 `Image`→路径 转换处产生行为漂移 | P1 建立 `services` 门面：load(path) → core；输出面/总图写到工作目录并返回路径；不改算法函数 |
| R-C2 | **Critical** | 面序/朝向/CTS/模板 多套命名并存，任一映射写错都会「看起来能跑但游戏内错位」 | 存在 `FACE_ORDER`、`CTS_NAME_FOR_FACE`、`TEMPLATE_CELL_FOR_FACE`、`CUBE_BASIS` 四套相关常量；`needed/cloud1.png` 历史实机验证 | 迁移后输出与旧版不一致，用户已在游戏中验证的结果被破坏 | 迁移前采集 fixture（equirect、template 3:2、plain sky0、1.8.9）并保存**逐像素/逐文件哈希**；CI 对比；任何变更需 owner 批准 |
| R-C3 | **Critical** | 写盘操作（rmtree 旧目录、zip_only 临时目录、`os.startfile`）在 Tauri 下权限/路径语义不同 | `pack_builder.build_pack` 会 `shutil.rmtree(plan.pack_dir)` 并在 zip_only 时删临时目录 | 误删用户目录/输出不完整 | Rust 侧校验并只允许受控输出根；Python 服务不接收任意路径；保留「只写输出目录」测试并新增路径越界测试 |
| R-C4 | **Critical** | 协议缺失：当前无 JSON Lines、无 request/task id、无版本、无 stdout 纯净约束 | `src` 中无协议实现；`AGENTS.md` §2.7/§2.8 要求 | 边做边定协议会导致后期返工或大负载违规 | 严格按 `docs/ai/04-python-protocol.md` 先落 schema + 错误码 + 生命周期测试，再接 UI |
| R-H1 | High | 预览一致性：25KB three.js 逻辑 + 六面基向量/纹理方向/接缝/标签，无自动化视觉测试 | `preview.js` 864 行；仓库无 JS 测试 | 迁移后朝向/UV/接缝显示错误，用户难以发现 | 先移植 `debugSample` 等价单测（6 轴心 + 随机视线）；在 React 前保留旧预览作为对照；采集截图做视觉回归 |
| R-H2 | High | 性能契约被忽略：1024 因 2× 超采样耗时 7.1s，2048 反而 6.9s；大图 CPU 占用高 | §11.2 实测 | 迁移中若改成「统一超采样」或换重采样算法，会变慢或改变像素 | 把 `pick_supersample` 与 `resize_lanczos` 视为契约；基准测试纳入 CI（时间上限 + 像素哈希） |
| R-H3 | High | 无取消：worker 只 `requestInterruption()`，Core 不检查 | grep `cancel/中断` 为空；`main_window.py:1478` | 大分辨率转换时用户无法取消；Sidecar 需协作式取消 | 在转换循环中添加 `should_cancel()`（默认无操作，sidecar 注入）；补「取消后输出确定」测试 |
| R-H4 | High | 打包/分发假设未验证：onedir 636MB，PyInstaller + QtWebEngine；Tauri Sidecar/WebView2 在干净 Windows 环境未验证 | `dist/MCSkyPackTool` 大小；无 CI | Release 后用户安装启动失败（历史已发生一次 QtSvg 缺失崩溃） | Sidecar 先做 onedir + 依赖自检；增加干净 VM 安装测试脚本；收集 crash 日志（stderr） |
| R-H5 | High | 仓库治理：`docs/ai`、`AGENTS.md`、`tasks/` 未跟踪；`docs/` 被忽略；无 LICENSE；无 CI | `git status`、`git ls-files docs`、`Test-Path LICENSE` | 迁移规范/审计证据不可复现；许可合规风险 | 建议 owner 批准后：把 docs/ai + AGENTS + tasks 纳入版本控制（或调整忽略规则）、新增 LICENSE（MIT）与第三方通知；加最小 CI（pytest） |
| R-M1 | Medium | 检测启发式（5% 容差、custom-sky 判断）边界未全测 | `image_detector.py`；`is_custom_sky` 无消费点 | 迁移后分类阈值漂移 | 为阈值边界（1.95/2.05、3:2 均匀/非均匀）补测试，并把 `needs_user_choice` 语义固化到协议 |
| R-M2 | Medium | 裁剪/缩放的取整与「不放大」语义只在核心测试，UI 框几何未测 | `image_adjust.py`（round + normalize_crop）；`image_editor.py` 无单测 | React 重写后用不同取整导致 1px 偏差/黑边 | 把 `largest_centered_crop`/`normalize_crop`/`apply_crop` 作为唯一实现（前端只传选区），补取整边界测试 |
| R-M3 | Medium | 进度语义：回调是 `(int, str)`，无阶段枚举/无单调性测试 | 只有一个进度测试 | 协议阶段/百分比映射混乱 | 协议定义 stage 枚举 + 单调 0–100；补测试 |
| R-M4 | Medium | QSettings 键/默认值/恢复顺序是隐性契约 | `theme_manager.py:12-14,92-107`；`main_window.py:413-452` | 迁移后用户布局/主题丢失或错乱 | 记录全部键与默认值；Tauri store 一次性迁移；UI 测试覆盖 |
| R-M5 | Medium | 中文错误文案散落在 UI/Core，协议需要结构化错误码 | 多处 `ImageError("中文…")` + `QMessageBox` | 前端无法做稳定的错误分支/i18n | 协议层定义 error.code + 中文 message + details；Core 保留 message 但增加 code（渐进） |
| R-M6 | Medium | 内存峰值未测：2048 输出 6144×4096 + 中间缓冲 | 未测量（unknown） | 低内存机器崩溃 | 基准测量并设上限；Sidecar 单进程串行任务 |
| R-M7 | Medium | 输出确定性：PNG `optimize=True`、README.txt 含时间、CRLF | 本轮实测 CRLF；`pack_builder._readme_text` 含时间戳 | golden 对比出现假差异 | golden 对比只比像素/结构/关键字段；或提供 `--deterministic` 构建选项（需 owner 决策） |
| R-M8 | Medium | 3:2 模板与「已是 sky0」歧义：CUBEMAP 一律按模板解释 | 设计定案（README + 测试） | 用户误用类型会得到旋转错误的结果 | 迁移后 UI 保留明确说明与「普通图片」选项；协议字段命名清晰（kind） |
| R-L1 | Low | `needed/` 参考素材被忽略、cloud1 仅在本地 | `.gitignore` `needed/` | 迁移后无法复现 CTS 映射验证 | 把最小参考样本（或哈希/生成脚本）纳入 fixtures |
| R-L2 | Low | Windows 专有调用（`os.startfile`、注册表 QSettings） | `main_window._open_path`、QSettings | 非 Windows 平台行为差异（当前非目标） | 由 Tauri opener/store 承担 |
| R-L3 | Low | README 声称能力需在迁移后逐项复验 | 本报告 §10 | 文档与实现漂移 | 以 feature matrix 作为验收清单 |
| R-L4 | Low | 无类型检查/lint/格式化配置 | `pyproject` 无 ruff/mypy 配置 | 大重构易引入低级错误 | P1 引入 ruff（可选）与严格类型注释，不改语义 |

---

## 14. Gate A 结论与需要 owner 决策的问题

**Gate A（Audit approved）当前状态：等待审批。** 本轮已完成：仓库/依赖/测试基线、模块与 UI→Core 追踪、预览数据流、输出契约、功能矩阵、source→target 映射、风险登记。

建议 owner 在批准 P1 前明确以下 6 件事：

1. **仓库治理**：是否把 `AGENTS.md`、`tasks/`、`docs/ai/` 纳入版本控制（并调整 `docs/` 忽略规则）？是否补 MIT LICENSE 与第三方许可通知（PySide6 LGPL / PyInstaller 例外 / three.js MIT）？
2. **Golden fixtures**：是否允许把「输入图 + 期望输出（sky0.png / 面 PNG / ZIP 内 properties）」作为仓库内的基准文件（体积很小，需许可确认）？
3. **取消语义**：是否接受在 P1 为 Python 服务加入协作式取消（新增 `should_cancel` 回调，不改变默认行为），还是放到 P2 协议阶段一起做？
4. **输出确定性**：是否要求 ZIP 完全可复现（去掉 README 时间戳 / 固定行尾），还是 golden 只比对像素与关键字段？
5. **性能基线**：是否以本机实测（256/0.45s、1024/7.1s、2048/6.9s）作为性能契约的参考值（允许 ±20% 容差）？
6. **预览迁移策略**：Three.js 是否先原样移植（保留 `preview.js` 逻辑，仅包一层 React），确认后再考虑 R3F？

---

## 15. 建议的下一阶段抽取顺序（P1 草案，不执行）

1. 采集 golden fixtures（equirect、3:2 模板、plain sky0、1.8.9 目标、ZIP 条目清单与属性）。
2. 新建 `python-backend/`，把 `core/models/utils` 原样移入 `sky_backend`（只改 import），加 `services/` 门面（路径输入 → 内存处理 → 工作目录输出）。
3. 加 `sky_backend/cli.py`（`inspect` / `convert` / `build`）仅用于自测；stdout 输出 JSON 供后续协议复用。
4. 加 `protocol.py`（JSON Lines、version、request/task、progress、error code、cancel、shutdown）+ 协议测试。
5. 移植/新增 golden 回归测试，保证 110 例旧测试仍全绿。
6. Gate B（Python Core isolated）验证：干净 venv 仅 Pillow+numpy 下跑 CLI + 协议 + 全部 core 测试。
7. 之后才进入 Gate C（协议稳定）与 Tauri/React 阶段。

---

## 附录 A：本轮命令与结果

```powershell
# 基线测试
.venv\Scripts\python.exe -m pytest tests -q
# → 110 passed in 2.26s

# 仓库状态
git status --short
# →  M .gitignore\n?? AGENTS.md\n?? tasks/
git log --oneline -3
# → 327c314 feat(theme): ... / 633466f feat: Enhance UI ... / 7108517 Add tests ...

# 依赖版本与许可证
.venv\Scripts\python.exe -c "from importlib.metadata import version,metadata; ..."

# 无 Qt 的 Core 探针
.venv\Scripts\python.exe %TEMP%\mcsky_audit_core_probe.py
# → PySide6 not imported；convert 256/1024/2048 成功；ZIP 条目与 properties 打印
```

## 附录 B：未验证项（明确标 unknown）

- 2048 分辨率下的峰值内存占用；
- 真实 GPU/WebGL 下的预览帧率与视觉正确性（仅代码审查 + 历史记录）；
- Tauri 2 / WebView2 / Windows 干净环境安装与 Sidecar 生命周期；
- React/Three.js 迁移后的视觉与朝向一致性；
- macOS/Linux 行为（当前非目标平台）；
- OptiFine 各版本客户端对生成 ZIP 的逐版本兼容（仅按格式规范与历史实机反馈）。
