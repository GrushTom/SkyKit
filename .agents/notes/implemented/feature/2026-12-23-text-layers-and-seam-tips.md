# Agent Note: 文字图层与接缝诊断 Tips

Status: implemented

## Problem

用户希望在图层功能里直接添加文字（类似 PS 的文字图层与图层样式），
并能读取本机字体进行预览与导出；同时希望接缝诊断提供让 AI 生成
首尾环绕连续的 360° 全景天空的提示词，并能一键复制，减少反复试错。

## Decision（现在时）

- 文字图层属于 `layers_compose` 同一条协议：`layers[].kind = "text"`，并携带 `text`
  参数（内容、字体路径 / 家族名、字号、颜色、粗斜体、对齐、字距、行高、七种 PS 风格文字特效：
  描边、投影、外发光、内阴影、内发光、斜面和浮雕、渐变叠加）。未知字段由后端拒绝。
- Python 侧 `core/text_layers.py` 以 2× 超采样把文字渲染成 RGBA 图像；
  粗体用膨胀描边模拟，斜体按行绕基线中线剪切并增加水平留白，保证与前端
  Canvas 预览的 `font-weight: 700` / `italic` 近似一致。文字图层渲染后复用
  原有图层定位、缩放、旋转、混合与不透明度流程。
- 桌面端通过 Tauri 命令 `list_local_fonts` 扫描 Windows 字体目录，
  返回 `{family, style, path}`；前端选中后经 `allow_asset_path` + `FontFace`
  注册同一文件供画布实时预览。字体列表与路径由前端持久化在图层参数里。
- 前端 `lib/text-layer-render.ts` 只负责近似预览；对齐、行距、字距与特效参数
  需与 Python 语义保持一致，最终导出以后端为准。
- 接缝诊断卡片新增「Tips」按钮（`data-tour="seam-tips"`），打开对话框展示
  中文提示词、English Prompt、负面提示词与偏移修复流程；每条可复制，
  优先 `navigator.clipboard`，失败回退 `execCommand("copy")`，并给出「已复制」反馈。

## Alternatives considered

- 只在 Python 用默认字体：无法满足读取本地字体与 PS 文字特效的需求。
- 用前端 Canvas 生成图片再上传：违背「不通过 JSON 传递大图 / 渲染语义在后端」的架构边界。
- 斜体使用整块剪切：多行时行与行之间会横向错位，因此改为按行绕自身中线剪切。

## Consequences

- 文字图层与图片图层共享定位、混合、历史记录与草稿确认流程；`path` 对文字图层可省略。
- 本地字体路径会出现在项目 / 工作区参数中，跨机器打开的旧项目若缺少字体需回退默认字体。
- 粗斜体为合成近似而非独立字体变体文件；与 PS 的原生粗斜体可能有细微差异。
- 接缝 Tips 内容为静态模板，不依赖网络；复制失败时仅返回 false，不弹错误对话框。
