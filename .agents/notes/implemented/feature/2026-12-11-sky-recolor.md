# Agent Note: 天空一键换色（移植 Recolour 引擎）

Status: implemented

## Problem

用户拿到一张天空图后，只能通过换图来调整色调：想要黄昏、极光、樱花这类氛围，得自己在别的
软件里调色再导入。仓库外还有一个专做 MC 材质包重色的工程
（`[colorchange]recolour-source`），它的核心思路正是「保持亮度、只换色相」，非常适合天空图，
但它是 tkinter 桌面工具，与本仓库没有任何代码共享，也没有可复用的包。

## Decision（现在时）

把 Recolour 引擎里与「给一张图换色」直接相关的部分移植成 SkyKit 的 Python 服务，并作为一条
新的 Sidecar 方法暴露给前端：

- `python-backend/src/sky_backend/services/recolor.py` 只保留四块能力：`colorize()`（线性亮度
  守恒的染色）、`recolor_array()`（`hue` / `mono` / `duo` / `tri` 四种模式）、`derive_stops()` +
  `gradient_map()`（渐变映射后按 `gain = lum / out_lum` 把总亮度拉回原图）、`parse_color()`。
  tkinter UI、presets JSON、材质包 IO 一律不移植。
- `auto` 的判定只有一条硬规则：可见像素里彩色比例 `(s>0.14 且 0.06<l<0.97)` 低于 5% 才走
  `mono`（灰素材、线稿旋转色相无效），其余一律 `hue`。早期版本还用「色相集中度」区分，但实拍
  天空（蓝 + 金）会被判成多色相而落到 `mono`，输出像棕褐单色照片——实拍图保留原有饱和度与
  明度才是「一键换色」该有的样子。
- 大图防爆内存：`TILE_ROWS = 256` 逐行分块换色（`_recolor_tiled()`），`auto` 先在 ≤250k
  像素的缩略采样上判定；3840×1920 一张约 4s、峰值内存从 GB 级降到百 MB 级，分块结果与整图
  一次算完等价（每块独立运算，无跨行依赖）。
- 新协议方法 `recolor_image`（异步，`stage = "recolor"`）：参数
  `source` / `output_dir` / `color` / `mode?` / `strength?`，返回
  `path / source / color / mode / width / height / bytes / changed`。
- **不改源文件**：结果写到 `<output_dir>/recolor/recolor-<stem>-<color>-<mode>.png`，文件名确定性
  命名，同图同色同模式覆盖同一个文件，目录保留最近 `KEEP_FILES = 16` 个。
- 前端把换色结果当作「派生图」处理：点击「确定」后调用 `applyRecolor`（内部
  `importPath(path, { adjusted: true })`）让 `originalPath` 继续指向真正的原图，于是既有的
  「恢复原图」直接可用；「还原原色」再补一个显式入口。预览阶段只更新对话框内的
  `recolor.preview/previewUrl`，不修改当前工作图，避免销毁用户已添加的图层与历史。
- 参数变化走 `220ms` 防抖 + 请求序号（后发覆盖先发），并且**每次预览都从 `basePath`
  （换色前的原图）重算**，避免反复调参叠加失真。
- 新增对话框 `RecolorDialog`（8 个预设 + 取色器 + 方式下拉 + 强度滑杆 + 实时预览），工具栏
  「随机出图」右侧提供 `换色` 入口，新手引导补一步，总步数 14 → 15。

## Alternatives considered

1. **CSS 滤镜（`filter: hue-rotate`）在前端做预览**：改动最小，但 `hue-rotate` 作用在 sRGB
   空间，会连带改变亮度与云层层次，天空立刻变成「纯色渐变」；而且导出时仍要回到 Python，
   等于维护两套不一致的结果。否决。
2. **在 Rust 侧实现换色**：Tauri 端只负责进程编排，图像运算一律在 Python Core；把算法搬进
   Rust 会破坏既有分层，并且与 `AGENTS.md` §4 的架构约定冲突。否决。
3. **直接内嵌/引入 Recolour 的 `recolour` 包并调用其 `ui` 层**：那个工程用 tkinter 组织主流程，
   引入会带进大量 UI 依赖与 PyInstaller 打包风险，实际只用到 100 行左右的数值函数。改为移植。
4. **只做 `hue` 一种模式**：对纯色天空够用，但用户要「黄昏/极光」这类分层氛围时，渐变映射才是
   正解；`auto` 判定又依赖 `mono`。因此保留四模式，前端默认 `auto`。
5. **每次预览生成带时间戳的文件**：拖滑杆会瞬间产生几十个文件；改为确定性命名 + 目录内保留
   最近 16 个。

## Consequences

收益：

- 用户一步得到黄昏/黎明/极光/樱花等风格，在对话框内预览；点击「确定」应用为当前工作图，后续
  转换与打包都用换色后的图。若画布有图层/修改/历史记录，应用前会二次确认（提示会重置画布），
  无修改时直接应用。
- 亮度守恒让云的真实层次保留下来，不会出现「换色后一片死平」。
- 算法集中在 `services/recolor.py`，协议层只做参数校验；前端零像素运算，符合分层约定。

代价与限制：

- `duo` / `tri` 的色标由主色按明度推导（`derive_stops`），不是自由调色；想精确控制要另开
  进阶面板（未做）。
- 每次预览都会落一次 PNG 并触发一次 `import_image` 检查；分块后 4K 图单次约 4s，缩略图的
  2K 图更快，防抖 220ms 已足够。
- 分块与 `auto` 采样都是为了「不炸内存」而加的实现细节，不是算法契约：若将来改用 tiled
  numpy 或 Dask，可以把 `TILE_ROWS` 换成对方的分块策略。
- `strength` 只是与原图的线性混合，不是感知空间插值，`<0.3` 时可能偏灰。
- 换色结果不参与 `originalPath` 链，用户点「恢复原图」会直接回到最初导入的那张图（符合直觉，
  但连续换色无法回退到「上一档换色」）。

验证：`pytest tests/test_recolor.py` 10 passed、全量 pytest 62 passed；vitest 88 passed
（新增 store 4 + 对话框 3）；`tsc --noEmit` 与 `eslint` 干净。UI 规范同步写入
`docs/SKYKIT_UI_SPEC.md.md` §9（换色对话框）+ 第 10 节清单。
