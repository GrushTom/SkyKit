# Agent Note: 图片调整对话框补回原尺寸 / 适应窗口缩放

Status: implemented

## Problem

旧 PySide6 图片调整页（`src/ui/image_editor.py`）提供两个视图按钮：

- `100% 原尺寸`：`setAlignment(AlignLeft|AlignTop)` + `resetTransform()`，1 图像像素 = 1 屏幕逻辑像素，可滚动查看；
- `适应窗口`：`min(viewport.width()/width, viewport.height()/height, 1.0)` 再 `max(scale, ZOOM_MIN)`，`setAlignment(AlignCenter)`，即整图放进视口且不放大超过 100%；

打开图片时 `AspectCropView.set_image()` 默认调用 `zoom_actual()`。此外 `Ctrl/⌘ + 滚轮` 以 1.2 倍步进缩放，范围 0.05–12，标题实时显示「缩放：N%」。

迁移到 Tauri 后，`ImageAdjustDialog` 直接把 `<img>` 按自然像素放在 `overflow-auto` 容器里，只保留了框选/裁剪/拉伸，没有「原尺寸」「适应窗口」按钮和缩放百分比，用户无法把大图整体收进窗口再框选。

## Decision

在 React 版 `ImageAdjustDialog` 中按旧版语义补回视图控制：

1. 打开对话框或图片尺寸变化时默认 `zoom = 1`（100% 原尺寸，可滚动），与旧版 `zoom_actual()` 一致；
2. 新增 `zoomActual()`：`zoom = 1` 并把滚动位置回到左上角；
3. 新增 `zoomFit()`：读取 `scrollRef.current.clientWidth/clientHeight`，调用 `fitScale(natural, viewport)`（`min(vw/w, vh/h, 1)` 再 `clampZoom`，下限 0.05），调整后按旧缩放换算 `scrollLeft/Top`，保持当前视图锚点；
4. `Ctrl/⌘ + 滚轮` 以 `ZOOM_STEP = 1.2` 缩放，`clampZoom` 限制在 `[0.05, 12]`，以指针位置为锚点；监听器用原生 `addEventListener(..., { passive: false })` 注册，因为 React 的 `onWheel` 是 passive，无法 `preventDefault()` 阻止页面滚动；
5. 顶部 badges 增加「缩放：N%」；图片宽高按 `natural.width * zoom` 渲染，外层容器改为 `flex + overflow-auto`、内层 `m-auto`，小图居中、大图可滚动；
6. 收缩逻辑放在 `geometry.ts`（`clampZoom`/`fitScale`/`zoomPercentText`），与框选几何一起可被 vitest 直接覆盖。

## Alternatives considered

- **只做 CSS `object-fit: contain`（适应窗口）**：能显示整图，但裁剪框坐标系仍按自然像素，缩放后框选与预览会错位；且无法恢复旧版「100% 可滚动」的默认体验。
- **外层 `transform: scale()` 缩放图片**：与框选坐标、`getBoundingClientRect` 计算叠加后需要额外反变换，容易引入半像素误差；同时原生滚动条语义被破坏，旧版行为是真实 scroll area，故选按尺寸重排 + 原生滚动。
- **保留 CSS 原生 Ctrl+滚轮（浏览器缩放）**：会缩放整个页面 UI，且 Tauri WebView 中行为不一致，不能只缩放图片。
- **不加缩放下限**：极小视口下 `fitScale` 可能算出 0.1% 之类的值，图片变成不可操作的小点；旧版 `ZOOM_MIN = 0.05` 是有意保护，沿用。

## Consequences

- 大图默认 100% 显示需要滚动，和旧版一致；用户点「适应窗口」即可一眼看全图再框选。
- 缩放百分比与选区尺寸同时显示，框选时的像素目标更直观。
- 新增 3 个组件测试（默认 100%、适应窗口 39%、极小视口下限 5%、小图不放大）与 4 个 `fitScale`/`clampZoom`/`zoomPercentText` 单元测试；`geometry.test.ts` 从 22 项增至 26 项（连同组件测试共 46 个单测）。
- 已知限制：没有实现触控板双指捏合（旧版也没有）；缩放只影响视图，不改变输出分辨率；「适应窗口」不保存到对话框下次打开（每次打开回到 100%，与旧版一致）。
