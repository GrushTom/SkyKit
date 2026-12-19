# Agent Note: 2:1 全景图图层合成与平面画布编辑

Status: implemented

## Problem

用户反馈（GrushTom/SkyKit#1）：生成天空之后，想往天空图上叠加人物剪影、月亮、浮空岛、云团、
贴纸等元素，并分别调整每个元素的拖拽 / 缩放 / 旋转、显隐、不透明度与混合模式，还要能处理
抠图边缘（内描边、内缩高斯羽化、去白边、边缘加深）。当前实现只能对单张整图做裁剪、换色和
转换，没有图层概念。

需求方（owner）在评审时把范围收窄为第一版可交付的形态：

1. 不做 3D 球面拖拽实时预览，先做**平面等距柱状画布**自由修改；**点「确定」之后**才真正
   合成并重新生成天空；支持回溯到修改前的版本，提供类似 Photoshop / paint.net 的**历史记录框**，
   可按修改步骤回溯。
2. 本版本**只支持 2:1 全景图**（后续 owner 追加：也支持「生成后的六面图整图」3:2，见下文）。
3. 混合模式只要 **正常 / 正片叠底 / 滤色 / 叠加** 四种。
4. 边缘参数允许取舍。
5. 存在图层时重新导入或清空图片需要**弹确认**，由用户决定后才继续。

## Decision（现在时）

### 后端（Python Sidecar）

- `python-backend/src/sky_backend/core/layers.py`：纯图像算法。
  - `LayerEdge`、`LayerSpec` 数据类；`BLEND_MODES = ("normal","multiply","screen","overlay")`、
    `MAX_LAYERS = 12`、`STROKE_MAX_PX = 16`、`ERODE_MAX_PX = 8`、`BLUR_MAX_PX = 12`、
    `DARKEN_BAND_PX = 8`。
  - `apply_edge()` 顺序：去白边（alpha ≥ 250 的 RGB 向半透明边缘逐圈扩散 24 次）→ 内描边
    （alpha ≥ 128 蒙版逐次 MinFilter(3) 腐蚀 `stroke_px` 次后填色）→ 内缩（MinFilter）→ 高斯
    羽化（RGBA GaussianBlur）→ 边缘 8px 带加深。
  - `compose_equirect_layers(base, layers, progress=None)`：底图必须 2:1；每层按原图比例
    resize 到 `widthDeg/360 × W` → 旋转（expand）→ 以 `(lon%360, 90-lat)` 为中心在 overlay
    上贴 `-W / 0 / +W` 三份副本实现接缝环绕 → 用 alpha×opacity 做浮点合成。
  - `compose_sheet_layers(base, layers, progress=None)`：3:2 六面图整图（3 列 × 2 行），
    `lon` 线性映射、不环绕、越界裁剪；与全景共用内部 `_compose_layers(aspect, wrap)` 实现。
- `services/layers.py`：严格参数校验（未知键拒绝、范围检查、图层文件存在）、`_token()` 用
  底图/图层文件 mtime+size+规范化参数生成确定性短哈希、输出
  `<output_dir>/layers/composed-<token>.png` 并保留最近 `KEEP_FILES = 16` 个；底图按
  `ImageKind.EQUIRECTANGULAR`（2:1）或比例 1.5±0.075（3:2 整图）分发到对应算法。
- 新协议方法 `layers_compose`（异步，`stage = "layers"`）：
  `{base, output_dir, layers[]}` → `ComposeLayersResult {path, base, width, height, layer_count, bytes}`。
  错误码复用 `INVALID_ARGUMENT`（不使用新错误码，避免协议面扩散）。
- 进度回调统一发 `0–100`（`TaskContext.progress` 给协议层直接取整），与 `recolor` 的 `0–1`
  不同。

### 前端

- `src/lib/layers-math.ts` 与 `core/layers.py` 坐标约定完全一致：`lon` 0–360°、`lat` −90–90°、
  `widthDeg`、`rotation`、2:1 画布；提供 `layerUvRect / wrapOffsets / layerBoxPercent /
  moveLayerByPixels / scaleWidthByRadius / rotateByPointer / cornerSigns` 等纯函数。
- Store（`features/workspace/store.ts`）新增图层编辑会话字段 `layers / appliedLayers /
  layerBasePath / layerBaseUrl / selectedLayerId / layerHistory / historyIndex / layerBusy /
  layerError / pendingImport`（不落盘，换图即清空）。动作：
  `addLayerFromDialog / addLayerPath / removeLayer / updateLayer / updateLayerEdge /
  commitLayerChange / selectLayer / moveLayerOrder / reorderLayer / jumpHistory / undoHistory /
  redoHistory / applyLayers / discardDraft / clearLayerError`，以及外部导入确认
  `requestImport / confirmPendingImport / cancelPendingImport`。
- **草稿态不运算**：拖动/缩放/旋转只改 DOM 叠层与草稿，每次提交一条历史快照（上限 50，初始为
  「原始画面」）；`applyLayers()` 调用 `layers_compose`，把结果走
  `importPath(path, { adjusted: true, keepLayers: true })` 内部导入并自动 `convertImage()` 刷新
  3D / 2D / 接缝，同时更新 `appliedLayers` 与「已生成天空」历史。
- `isLayerDirty()` 比较 `layers` 与 `appliedLayers` 的 payload 指纹；草稿未应用时
  `convertImage()` 与 `buildPack()` 直接拦截并提示「请先在图层编辑区点击「确定」」。
- 新卡片（`dock-store` 左栏，`PanelCardId` 增加 `layers`、`history`）：
  - 「图层」：添加图层、图层列表（显隐 / 选中 / 上移下移 / 拖拽排序 / 删除）以及选中层的参数
    （不透明度、混合、经度、纬度、角宽、旋转、翻转、内描边+色、内缩、羽化、去白边、边缘加深），
    底图固定为「背景」行；非全景或无图时显示禁用提示。
  - 「历史记录」：步骤列表（标签 + 时间、当前步高亮）、撤销 / 重做按钮、点击任意步回溯。
- 预览区新增第三视图「图层」（`data-tour="layer-view"`）：`LayerEditorCanvas` 在 2:1 画布上
  用 DOM 叠层实时预览，支持指针拖动、四角等比缩放、顶部手柄旋转（Shift 吸附 15°）、方向键
  微调、跨接缝显示副本；编辑工具栏有「确定」「放弃修改」。
- `ImportConfirmDialog`：存在图层或历史时，选图、拖入、随机出图「就这张」、清空图片都先挂起
  到 `pendingImport` 并弹出确认框，说明将清空的图层数与历史步数；确认后新图成为干净底图并清空
  图层与历史。`applyLayers` 的内部导入不触发确认。
- 新手引导在「图片设置」之后补一步「图层与历史记录」，总步数 15 → 16。

## Alternatives considered

1. **在 3D 球面上直接拖拽图层（实时等距柱状重投影）**：体验最直观，但需要每帧在 WebGL 中把
   平面图层重投影到球面，还要与现有 `sky-preview` 输入系统（拖拽旋转 / 滚轮缩放）协调，
   工作量和风险都远超第一版范围。owner 明确否决，第一版选择平面画布 + 文本回显坐标。
2. **前端（Canvas / WebGL）直接合成并输出结果**：UI 响应最快，但会引入与 Python 端不一致的
   第二套混合/边缘算法，且违反「React 不直接调用 Python、图像运算归 Python Core」的架构约定。
   因此前端只做 DOM 预览，像素运算全部走 `layers_compose`。
3. **每次修改都立即调用后端合成并刷新预览**：能始终看到合成效果，但拖动过程中会高频触发
   Python，存在延迟与临时文件堆积；而且 owner 要求「点击确定后方可进行天空生成」。改为草稿
   态仅 DOM 预览、历史快照本地保存，确定时一次合成。
4. **自动在换图 / 裁剪 / 换色时保留旧图层**：会让「已合成的图再叠一遍图层」，产生重复合成与
   坐标偏移。除 `applyLayers` 以外的导入都清空图层与历史，并让 `layerBasePath` 指向新的干净
   画面；外部覆盖前用确认框交给用户决定。
5. **提供 9 种 OptiFine 混合模式**：本版本用户明确只要正常 / 正片叠底 / 滤色 / 叠加四种，减少
   校验与 UI 复杂度；其余混合模式可按需追加。
6. **对边缘提供任意自定义卷积核 / 颜色矩阵**：owner 允许对边缘参数取舍；第一版只保留最常见
   且可解释的内描边、内缩羽化、去白边、边缘加深四项。

## Consequences

收益：

- 用户可以在不改动原图的前提下为天空叠加装饰元素，平面画布直接拖拽 / 缩放 / 旋转，历史记录
  框可逐步回溯，确定后自动刷新 3D / 2D 预览与接缝诊断。
- 图层合成完全在 Python Core 内完成，与现有转换、打包流程解耦；`layers_compose` 结果就是一份
  新的派生图片，可继续走既有裁剪、换色、导出链。
- 未应用的草稿不会污染转换与打包；误操作可通过历史记录或「放弃修改」恢复。

代价与限制：

- 画布预览是 DOM 叠层，**不是**真实球面投影：在高纬度区域，平面拉伸与最终 3D 效果存在差异，
  需要在文档中明确。
- 整图（3:2）编辑需要先有「转换预览」结果；整图空间不环绕，跨边缘的图层会被裁剪。
  未生成六面图前整图入口禁用并提示先转换。
- 整图快照（`<工作目录>/layers/sheet-base.png`）由 `adjust_image(stretch)` 从 `convert.sky_path`
  生成；整图「确定」后以 `plain` 3×2 重新 `convert_image` 并保留整图会话与底图快照。
- 图层编辑会话不持久化：关闭应用或重新导入图片后会丢失；历史记录只保存在内存中。
- 合成输出是整张 2:1 PNG（每次确定重新编码），大底图与多图层时存在数秒等待；未做 3D 实时
  合成与局部重绘。
- `decontaminate` 为固定 24 次扩散，无法调节强度；`darken` 固定 8px 带。

验证：`python-backend/tests/test_layers.py` 33 passed、全量 pytest 通过；前端 `vitest` 116
passed（含新增 3:2/整图相关用例）以及 `tsc --noEmit`、`eslint` 通过；UI 规范同步写入
`docs/SKYKIT_UI_SPEC.md.md` §10 与 §11 清单，协议文档同步 `docs/ai/04-python-protocol.md`。

## 2026-12-20 追加：六面图整图（3:2）编辑

owner 后续要求「允许用户在生成后的六面图整图上导入图片并调整」。实现要点：

- 底图空间状态 `layerSpace: "panorama" | "sheet"`、`sheetBasePath/sheetBaseUrl`。初始随图片类型决定
  （全景 → panorama，其它 → sheet）。整图底图是生成结果的快照
  `<工作目录>/layers/sheet-base.png`（`adjust_image` stretch 3072×2048 等生成尺寸），
  由 `prepareSheetBase()` / `setLayerSpace("sheet")` 触发；手动重新转换（非图层应用）时清空整图
  会话并重新快照。
- `LayerEditorCanvas` 顶部提供「全景 2:1 / 六面图整图 3:2」切换（`data-tour="layer-space"`）；
  整图模式画布 3:2、无环绕（`moveLayerByPixels(..., false)`、`layerUvRect({canvasAspect:1.5,wrap:false})`）、
  绘制六面分格参考线与面标签、越界裁剪；未生成六面图时禁用整图入口并提示先「转换预览」。
- `applyLayers()` 在整图模式以 `sheetBasePath` 调用 `layers_compose`，内部导入合成结果传
  `kindOverride: "plain"` 并以 `convertImage({preserveSheetBase: true})` 重新生成六面/预览，
  保留整图空间与快照；全景模式行为不变。
- 前端与文档同步：`types.ts` 增 `LayerSpaceValue`，store 新增 `prepareSheetBase/setLayerSpace`，
  `layers-math.ts` 支持 `canvasAspect/wrap`；`SKYKIT_UI_SPEC` §10/§11、
  `04-python-protocol.md`、README 与测试（pytest 33、vitest 116）均已更新。
