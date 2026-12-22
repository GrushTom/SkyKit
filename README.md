# SkyKit

<img src="apps/desktop/src-tauri/icons/128x128.png" width="72" align="left" alt="SkyKit 图标" />

**把全景图变成 Minecraft / OptiFine 自定义天空的一体化桌面工作台。**
拖入图片 → 自动识别 → 六面转换 → 3D 实时预览 → 一键生成可用的资源包（ZIP）。

<br clear="left" />

[![Release](https://img.shields.io/github/v/release/GrushTom/mcSkyOverlayMaker?label=SkyKit&color=3B82F6)](https://github.com/GrushTom/mcSkyOverlayMaker/releases)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-555)
![Stack](https://img.shields.io/badge/Tauri%202%20%2B%20React%20%2B%20Python-1f6feb)
![License](https://img.shields.io/badge/license-MIT-green)

![SkyKit 主界面](docs/screenshot.png)

> 上图：浅色主题下的 SkyKit 工作台。全部图片处理在本机完成，不上传、不联网、不依赖任何在线服务。

---

## 目录

- [SkyKit 是什么](#skykit-是什么)
- [界面一览](#界面一览)
- [演示片](#演示片)
- [核心特性](#核心特性)
- [安装（最终用户）](#安装最终用户)
- [快速上手](#快速上手)
- [图片类型说明](#图片类型说明)
- [图片调整](#图片调整)
- [六面布局与 CTS 导出](#六面布局与-cts-导出)
- [天空参数与 pack_format](#天空参数与-pack_format)
- [资源包安装](#资源包安装)
- [界面规范（二次开发必读）](#界面规范二次开发必读)
- [项目结构](#项目结构)
- [开发环境与常用命令](#开发环境与常用命令)
- [Python Core 与命令行](#python-core-与命令行)
- [桌面端架构要点](#桌面端架构要点)
- [打包与发布](#打包与发布)
- [已知限制](#已知限制)
- [常见问题](#常见问题)
- [许可证](#许可证)
- [致谢](#致谢)

## SkyKit 是什么

SkyKit 是一个 Windows 桌面工具，用一条流水线完成 OptiFine 自定义天空（Custom Sky）材质包的制作：

- **外壳**：Tauri 2（Rust）负责窗口、进程、文件对话框、本地项目库与应用内更新；
- **界面**：React + TypeScript + Vite + Tailwind CSS + shadcn/ui 风格组件，Zustand 管理卡片布局；
- **图像核心**：Python（Pillow / NumPy）作为长驻 Sidecar，通过 JSON Lines 协议与界面通信；
- **预览**：Three.js 渲染转换后的真实六面贴图。

> 历史沿革：0.5.1 及更早版本名为 `mcSky Overlay Maker`（PySide6 实现）；0.5.2 起产品名统一为 **SkyKit**，
> 0.5.3 起安装标识为 `com.grushtom.skykit`。旧版 PySide6 入口仍保留在 `src/`，不再作为发布形态。

## 界面一览

| 卡片浮出为独立面板 | 卡片可拖拽编排 |
| --- | --- |
| ![卡片浮出](docs/screenshot_cards.png) | ![卡片拖拽](docs/screenshot_drag.png) |

![外观主题与自定义强调色](docs/screenshot_theme.png)

- **项目库首屏**：打开应用先进入项目库，可新建、打开、搜索、排序、复制、删除与回收站恢复项目；`Ctrl+S` 或标题栏「保存」随时保存，保存结果以 Toast 提示。
- **软件内更新**：标题栏更新按钮可检查 GitHub Release，支持手动 / 自动检查，发现新版本展示更新说明并可下载安装包一键更新。
- **无边框外壳**：自绘标题栏承担拖动、品牌、项目链接与最小化 / 最大化 / 关闭三键，不依赖系统标题栏。
- **卡片式工作台**：导入与图片、图片设置、天空参数、接缝诊断、资源包配置、导出六张卡片，可折叠、可在栏内换位、可跨栏迁移，也可 `↗` 浮出为独立浮窗（可拖动、可缩放、可一键归位）。
- **双主题 + 自定义强调色**：深色 / 浅色 / 跟随系统，强调色支持色板与 Hex 直输，按钮、开关、聚焦描边、拖拽落点同步换色。
- **新手引导**：首次打开自动逐块高亮讲解每个功能区（标题栏、工具栏、各卡片、预览区、状态栏），右上角「跳过」进入下一块、`Esc` 立即结束；结束后不再自动播放，点工具栏 `?` 可随时重播。

## 演示片

[![SkyKit 演示片](docs/demo/skykit-demo-poster.jpg)](docs/demo/skykit-demo.mp4)

▶ **[观看演示片（72 秒 · 1600×900 · 7.7MB）](docs/demo/skykit-demo.mp4)** —— 画面全部来自真实运行中的 SkyKit，没有手绘 UI。

| 章节 | 内容 |
| --- | --- |
| 01 导入 | 拖入 2:1 全景图，自动识别比例、分辨率与置信度 |
| 02 预览 | 推入 3D 实时预览，天空参数卡片浮出为独立浮窗 |
| 03 生成 | 点「生成材质包」，资源包 / 六面贴图 / 天空总图一次产出 |
| 04 收尾 | `把天空还给你。` + 版本与仓库地址 |

- 制作工程与重建步骤：[docs/demo/demo-build.md](docs/demo/demo-build.md)（风格取自「暗色科技发布」）。
- 片中天空素材：Thennicke，「[Cumulonimbus sunset panorama, Albury NSW Australia](https://commons.wikimedia.org/wiki/File:Cumulonimbus_sunset_panorama,_Albury_NSW_Australia.jpg)」，Wikimedia Commons，**CC BY-SA 4.0**。

## 核心特性

**图像处理**

- 拖入或选择 PNG / JPG / JPEG / WebP，按宽高比自动识别为 2:1 等距柱状全景、3:2 立方体贴图或普通 3×2 图片；识别不确定时明确提示，不会静默猜测。
- 「随机出图」：不离开软件就能从四个公开图源（alcy / uapis / zhuqiy / paugram）随机取一张天空图，按钮右侧的下拉可按类型取图——**风景 / 电脑横图 / 动漫 / AI 绘画 / 竖图 / 白底素材 / 不限**（默认「风景」，某图源没有该类型会自动换源）。预览后可以「换一张」，满意再点「就这张」——只有这一步才会把图导入，后续转换与打包仍由你决定。
- 等距柱状全景按球面正确反投影到六面 Cubemap，面顺序、旋转与采样与游戏内一致，支持 256 / 512 / 1024 / 2048 单面分辨率（默认 1024）。
- 「图片调整」对话框：1:1 原尺寸查看、锁定比例框选、最大居中框选、一键裁剪、一键缩放（整图拉伸）、恢复原图。
- 「天空换色」：基于 Recolour 引擎保持亮度只重算色相，内置黄昏 / 极光 / 樱花等预设并支持取色器、换色方式与强度；换色结果实时进入 3D / 2D 预览，可随时还原原色。
- 「图层」（2:1 全景图与生成后的六面图整图）：在「图层」卡片添加透明 PNG / 图片图层或**文字图层**，在预览区「图层」视图的平面画布上拖动、四角缩放、旋转；编辑器顶部可在「全景 2:1」与「六面图整图 3:2」之间切换——整图模式直接基于「转换预览」生成的六面图快照（带六面分格参考线，越界裁剪、不环绕），需先完成一次转换。支持显隐、不透明度、正常 / 正片叠底 / 滤色 / 叠加 四种混合模式、内描边、内缩羽化、去白边与边缘加深。文字图层支持读取本地字体、加粗 / 斜体 / 对齐 / 字距 / 行高，以及描边、投影、外发光、内阴影、内发光、斜面和浮雕、渐变叠加等 PS 风格文字特效。修改先记入「历史记录」卡片（可点击任一步回溯，支持 Ctrl+Z / Ctrl+Y）；点「确定」后才真正合成并重新生成天空（整图模式按 OptiFine 3×2 布局重新切面），未应用前的转换与打包会被拦截。存在图层时重新导入图片或清空画面会先弹确认框。

**预览与检查**

- 3D 实时预览直接用转换后的六面贴图渲染，支持旋转视角、滚轮缩放、重置视角、亮度、背景、天空自转、方向标识。
- 2D 视图查看 3×2 天空总图与六个单面。
- 接缝诊断给出接缝评分与最差边，方便在导出前发现朝向错误；卡片内的「Tips」提供让 AI 生成首尾环绕连续的 360° 全景天空的中英文提示词、负面提示词与偏移修复流程，支持一键复制。

**资源包**

- 自动写入 `pack.mcmeta`、`sky0.png`（3×2 六面总图）与 `sky0.properties`，`pack_format` 按目标版本写入。
- 选择 Minecraft 1.8.9 时自动切换旧版 OptiFine 布局（`mcpatcher/sky/world0/sky1.png|sky1.properties`、`pack_format=1`）。
- 天空参数：混合模式、随太阳旋转、旋转速度、昼夜淡入淡出四时间点。
- 导出：资源包 ZIP（可仅保留 ZIP）、天空总图 PNG、六面单独 PNG、配置文件；另有「按 CTS 方位导出六面」（`原名_bottom.png` … `原名_right.png`）。
- 长任务显示阶段与进度，可取消；错误以可读中文提示，不清空已填参数。

**项目库与保存**

- 启动首屏为「项目库」：横幅标题 + 新建项目 / 刷新、保存位置设置条（选择文件夹，切换位置不移动旧项目）、我的项目网格（天空缩略图、比例与时间、当前标记、复制 / 删除）、搜索、排序与回收站（恢复 / 彻底删除 / 清空）。
- 项目保存到本地项目根目录下的独立文件夹（默认 `%LOCALAPPDATA%\com.grushtom.skykit\projects`）：`project.json` + `cover.*` + `assets/*`，素材与图层复制进项目文件夹，非破坏性保存；`project.json` 只存相对路径，整个文件夹可迁移。
- 标题栏提供「保存」与保存状态；`Ctrl+S` 快速保存；保存中 / 已保存 / 失败以 Toast 提示。
- 打开项目恢复工作区（天空参数、资源包配置、图层、当前图片等）并切回「工作台」。

**软件内更新**

- 标题栏更新按钮打开「检查更新」对话框：当前版本、更新方式（手动更新 / 自动检查，持久化）、当前状态与 GitHub Release 内容。
- 检查通过 GitHub API 拉取最新 Release；有新版本时展示标题、版本号、发布时间、正文与安装包，支持下载（显示进度）并静默安装后自动重启。
- 更新方式默认「手动更新」——只有主动点击检查才访问 GitHub；「自动检查」在启动时检查一次，且仅在发现新版时弹出对话框。

## 安装（最终用户）

1. 从 [Releases](https://github.com/GrushTom/SkyKit/releases) 下载 `SkyKit_0.5.8_x64-setup.exe`。
2. 双击安装（按用户安装，无需管理员权限），默认目录 `%LOCALAPPDATA%\SkyKit`。
3. 从开始菜单启动「SkyKit」。

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11 64 位 |
| 运行时 | Microsoft Edge WebView2 Runtime（Windows 10/11 通常已自带） |
| 显卡 | 支持 WebGL 的显卡与较新驱动（3D 预览需要；不可用时降级为 2D 视图） |
| 磁盘 | 安装后约 70 MB（主程序 3.8 MB + Python 图像核心 60.5 MB） |

当前版本产物校验：

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| `SkyKit_0.5.8_x64-setup.exe` | 20,124,950 B | `A4E65E3C5AF8574FB9714FA3F58AC524F7866EE0C43CA4365157D5C4F07FB9EF` |

**卸载**：设置 → 应用 → 「SkyKit」→ 卸载。用户数据（`%LOCALAPPDATA%\com.grushtom.skykit`）不会被删除。

**升级须知**：0.5.3 的安装标识为 `com.grushtom.skykit`，与旧版 `mcSky Overlay Maker`
（`com.grushtom.mcskyoverlaymaker`）是不同的应用，系统不会覆盖升级，也不会迁移旧版设置。
请先手动卸载旧版。

## 快速上手

0. **项目库**：启动后先在项目库新建项目（填名称、选比例），或打开已有项目；编辑中随时按 `Ctrl+S` 或标题栏「保存」保存到本地项目库。
1. **导入图片**：把图片拖进窗口任意位置，点工具栏「导入图片」，或者点「随机出图」先随机取一张（满意再点「就这张」）。
2. **确认类型**：识别结果会写入「图片设置」卡片的「图片类型」；比例不符时会自动打开「图片调整」让你框选或缩放。
3. **调参数**：「图片设置」选单面分辨率；「天空参数」按需调整混合模式与昼夜淡入淡出（保持默认也能出可用的包）。
4. **看效果**：中间预览切「3D 实时预览」拖动查看；用「2D 贴图」和「接缝诊断」核对六面朝向。
5. **填元数据**：「资源包配置」填入包名、目标 MC 版本、输出目录，勾选是否仅保留 ZIP。
6. **生成**：点工具栏「生成材质包」，等待阶段进度结束；成功后会给出产物路径，可直接打开所在文件夹。
7. **进游戏**：把 ZIP 放进 `.minecraft/resourcepacks`，在「选项 → 资源包」启用并置顶，确认「视频设置 → 质量 → 自定义天空」已开启。

## 图片类型说明

### 2:1 等距柱状全景图（Equirectangular）

- 宽高比约为 2:1，水平方向覆盖 360°、垂直方向覆盖 180°。
- 图像顶部一行对应天顶，底部一行对应天底。
- 转换时按球面经纬度反投影到六面 Cubemap，而不是简单裁剪。

### 3:2 立方体贴图（Cubemap）

- 宽高比约为 3:2，按 3 列 × 2 行排布，每格一个正方形面。
- 这里的「立方体贴图」指**通用天空盒拼图**，六格默认解读为：

  ```text
  +----------+----------+----------+
  |  bottom  |   top    |  south   |
  +----------+----------+----------+
  |   west   |  north   |   east   |
  +----------+----------+----------+
  ```

- 各格朝向不一定相同，工具会逐格旋转成 OptiFine 需要的方向后再拼成 `sky0.png`。
- **如果图片本身就是已做好的 OptiFine `sky0.png`**（底面 / 顶面 / 东面 / 南面 / 西面 / 北面），请选「普通图片（3×2 六等分）」，工具按格序直接使用、不再旋转。

### 普通图片

- 非 2:1、非 3:2 的图片按 3 列 × 2 行六等分，六个格子按 **1-6（左上→右下）** 对应 OptiFine 的 底面 / 顶面 / 东面 / 南面 / 西面 / 北面。
- 普通图片**不会**被假定为完整 360° 天空；若它并不是六面拼接图，转换结果会明显异常，此时应换成真正的全景图或立方体贴图。

## 图片调整

工具栏「调整图片」打开对话框（也可从「导入与图片」卡片进入）：

- **原尺寸查看**：1 图像像素 = 1 屏幕逻辑像素，可滚动查看细节；「适应窗口」查看整图。
- **锁定比例框选**：按当前图片类型的比例锁定（2:1 或 3:2），拖动框内移动、拖动四角缩放、空白处拉出新框。
- **最大居中框选 / 一键裁剪**：按类型建议尺寸输出（2:1 → `4×单面 × 2×单面`；3:2 → `3×单面 × 2×单面`），选区小于目标尺寸时不强行放大。
- **一键缩放**：整图非等比拉伸到正确比例。
- **应用 / 恢复原图**：结果写入应用工作目录的 `adjusted/` 子目录后重新导入，**不会覆盖你的原始文件**。

## 六面布局与 CTS 导出

OptiFine 的 `sky0.png` 是 **3 列 × 2 行**大图，每格为总图宽度的 1/3、高度的 1/2，顺序固定：

```text
+----------+----------+----------+
|  bottom  |   top    |   east   |
+----------+----------+----------+
|  south   |   west   |  north   |
+----------+----------+----------+
```

| 位置 | 面 | 说明 |
| --- | --- | --- |
| 第一行第一格 | bottom | 底面（向下看） |
| 第一行第二格 | top | 顶面（正上方） |
| 第一行第三格 | east | 东面 |
| 第二行第一格 | south | 南面 |
| 第二行第二格 | west | 西面 |
| 第二行第三格 | north | 北面 |

该顺序由 OptiFine 实际渲染布局推导，布局转换、接缝检查与导出共用同一份定义，并配有测试校验。

> 判断现成 3:2 六面图属于哪种排布：**若它已经是 OptiFine 的 `sky0.png`**，选「普通图片（3×2 六等分）」；
> 否则选「立方体贴图（3:2）」。选错时 3D 预览会出现明显的面朝向错乱或接缝。

### 按 CubeTheSphere（CTS）方位导出六面图

CTS 使用 bottom / top / back / left / front / right 命名，拼接位置与 `sky0.png` 完全一致：

```text
+----------+----------+----------+
|  bottom  |   top    |   back   |
+----------+----------+----------+
|   left   |  front   |  right   |
+----------+----------+----------+
```

| CTS 方位名 | 中文 | 工具内部面 | 世界方向 |
| --- | --- | --- | --- |
| bottom | 底面 | bottom | 向下（-Y） |
| top | 顶面 | top | 向上（+Y） |
| back | 后面 | east | 东（+X） |
| left | 左面 | south | 南（+Z） |
| front | 前面 | west | 西（-X） |
| right | 右面 | north | 北（-Z） |

同名面无需旋转或镜像即可直接放入对应格子。在「导出」卡片点击 **「CTS 六面图」** 区块的导出按钮，
六面图写入 `输出目录\cts\{源文件名}_{方位名}.png`（例如 `cloud1_bottom.png` … `cloud1_right.png`），
可在结果列表中逐个定位文件；该操作不改动资源包结构。

### 坐标系与方向

Minecraft 使用右手坐标系：**+X 向东、+Z 向南、+Y 向上**；OptiFine 自定义天空的「正面」对应**南面**。

- 全景图宽度映射 360° 经度，高度映射 180° 纬度。
- 预览整体旋转 90° / 180°，通常是全景图中心经线没有对准南方，或图片被水平翻转。
- 上下颠倒说明天顶/天底弄反，垂直翻转后重新导入。

## 天空参数与 pack_format

「天空参数」卡片（OptiFine）可折叠，折叠只隐藏控件、不影响已填写的值；导出的 `sky0.properties` 字段：

| 字段 | 含义 |
| --- | --- |
| `source` | 天空贴图相对路径，例如 `./sky0.png` |
| `blend` | 与相邻天空层 / 原版天空的混合方式（`add` 为叠加，推荐） |
| `rotate` | 是否随太阳旋转 |
| `speed` | 旋转速度（0 表示静止） |
| `startFadeIn` / `endFadeIn` | 淡入起止时间（要求四段合计 24 小时，否则天空不显示） |
| `startFadeOut` / `endFadeOut` | 淡出起止时间 |

`pack.mcmeta` 的 `pack_format` 由目标版本决定，工具自动写入：

| Minecraft 版本 | pack_format |
| --- | --- |
| 1.8.9（旧版布局） | 1 |
| 1.14 – 1.14.4 | 4 |
| 1.16.2 – 1.16.5 | 6 |
| 1.17 – 1.17.1 | 7 |
| 1.18 – 1.18.2 | 8 |
| 1.19 – 1.19.2 | 9 |
| 1.19.3 | 12 |
| 1.19.4 | 13 |
| 1.20 – 1.20.1 | 15 |
| 1.20.2 | 18 |
| 1.20.3 – 1.20.4 | 22 |
| 1.20.5 – 1.20.6 | 32 |
| 1.21 – 1.21.1 | 34 |
| 1.21.2 – 1.21.3 | 42 |
| 1.21.4 | 46 |
| 1.21.5 | 55 |
| 1.21.6 | 63 |
| 1.21.7 – 1.21.8 | 64 |
| 1.21.9 – 1.21.10 | 69 |
| 1.21.11 | 75 |
| 26.1 – 26.1.2 | 84 |
| 26.2 | 88 |
| 26.3 | 97.1 |

> 更高版本会继续上调，且部分新版本暂无可用的 OptiFine；请以游戏提示与实际可用的 OptiFine 为准。
>
> **1.21.9 起格式写法变了**：Minecraft 25w31a（1.21.9）把资源包格式升级为「主版本.次版本」，
> `pack.mcmeta` 改用 `min_format` / `max_format`（例如 26.3 写 `"min_format": [97, 1]`），
> 不再写 `pack_format`。SkyKit 会按目标版本自动选择写法，无需手动修改。
>
> **1.8.9 使用旧版布局**：OptiFine 1.8.9 只读取 `assets/minecraft/mcpatcher/sky/world0/sky1.png`
> / `sky1.properties`（编号从 1 开始），因此选择 1.8.9 时工具自动切换目录、文件名与 `pack_format=1`。

## 资源包安装

1. 用 SkyKit 生成并导出资源包 ZIP。
2. 确认安装 **OptiFine**——`Custom Sky` 是 OptiFine 功能，原版 Minecraft 不读取 `assets/minecraft/optifine/sky/`。
3. 把 ZIP 放入 `%appdata%\.minecraft\resourcepacks`（或游戏内「资源包 → 打开资源包文件夹」）。
4. 在「选项 → 资源包」启用并置顶，避免被其他天空包覆盖。
5. 确认「选项 → 视频设置 → 质量 → 自定义天空」为开启状态。
6. `pack_format` 与游戏版本需对应，不一致时游戏会提示资源包过旧/过新。

现代版本（OptiFine 1.9+）产物结构：

```text
MySkyPack/
├─ pack.mcmeta
└─ assets/
   └─ minecraft/
      └─ optifine/
         └─ sky/
            └─ world0/
               ├─ sky0.png
               └─ sky0.properties
```

选择 **Minecraft 1.8.9** 时的旧版结构：

```text
MySkyPack/
├─ pack.mcmeta                 # pack_format = 1
└─ assets/
   └─ minecraft/
      └─ mcpatcher/
         └─ sky/
            └─ world0/
               ├─ sky1.png
               └─ sky1.properties   # source=./sky1.png
```

## 界面规范（二次开发必读）

本项目对 UI 有强制规范，**任何界面改动动手前必须先读**：

| 文件 | 作用 |
| --- | --- |
| [`docs/SKYKIT_UI_SPEC.md.md`](docs/SKYKIT_UI_SPEC.md.md) | 硬性红线：品牌、无边框三键、卡片规范、排版密度、四态反馈、验收自检清单（**冲突时以此为准**） |
| [`docs/ALL_UI_SPEC.md.md`](docs/ALL_UI_SPEC.md.md) | 实现细则：完整 Token 表、组件尺寸、可访问性阈值、拖拽交互细节 |

要点摘录：

- 界面内所有可见品牌一律为 **SkyKit**；生产构建不显示技术栈标签、迁移或调试状态。
- 无边框窗口 + 自绘最小化 / 最大化 / 关闭；关闭键悬停 `#E81123` 是唯一允许的固定语义色。
- 颜色只能来自 CSS 变量（`--surface-*` / `--text-*` / `--accent*`），禁止在组件里硬编码色值。
- 桌面密度：标题栏 36px、卡片头 28px、控件高 26px、正文 12px、数字等宽。
- 状态必须完整呈现空闲 / 处理中 / 成功 / 错误四态，处理中不阻塞预览与主题切换。

## 项目结构

```text
mcSkyPack/
├─ apps/
│  └─ desktop/                    # SkyKit 桌面端
│     ├─ src/                     # React + TypeScript 前端
│     │  ├─ App.tsx               # 无边框外壳：标题栏、工具栏、标签页、Toast
│     │  ├─ components/ui/        # shadcn/ui 风格基础组件
│     │  ├─ features/projects/    # 项目库首屏：卡片网格、新建 / 回收站 / 保存
│     │  ├─ features/update/      # 应用内更新对话框与状态
│     │  ├─ features/workspace/   # 工作台：卡片、停靠逻辑、预览、检查器
│     │  │  └─ dock-store.ts      # 卡片布局（拖拽 / 折叠 / 浮出 / 持久化）
│     │  ├─ lib/                  # backend / desktop 桥接、强调色派生、three.js 预览
│     │  └─ styles.css            # 唯一样式入口与设计 Token
│     ├─ src-tauri/               # Tauri 2 外壳（Rust）：窗口、Sidecar、项目库、更新、命令、打包
│     │  ├─ src/projects.rs       # 项目库读写、回收站、素材副本
│     │  ├─ src/update.rs         # GitHub Release 检查、curl 下载、静默安装
│     │  └─ icons/                # 应用图标（桌面 / 安装包）
│     └─ e2e/                     # Playwright 冒烟用例
├─ python-backend/                # 无 Qt 的 Python Core（算法 + JSON Lines 协议 + CLI）
│  └─ src/sky_backend/
│     ├─ core/                    # 全景→六面、OptiFine 布局、资源包构建
│     ├─ services/                # 会话与任务服务
│     └─ cli.py                   # 命令行入口
├─ src/                           # 旧版 PySide6 入口（保留，不再作为发布形态）
├─ tests/                         # pytest（含 python-backend/tests）
├─ docs/                          # UI 规范与开发说明
├─ reports/refactor/              # 迁移与发布报告、发布说明
└─ tasks/refactor/                # 迁移任务清单与验收记录
```

## 开发环境与常用命令

前置工具链：

- Node.js >= 20.19 与 pnpm 10（仓库为 pnpm workspace，根 `packageManager` 已锁版本）
- Rust stable（MSVC toolchain）+ Visual Studio Build Tools（含 MSVC 与 Windows SDK）
- Python 3.11+（当前开发环境 3.12），用于 Python Core 与 Sidecar 打包
- WebView2 Runtime（Windows 10/11 通常已内置）

```powershell
pnpm install                                   # 安装前端依赖
pnpm dev                                       # 仅启动 Vite（浏览器预览，无 Tauri 命令）
pnpm --filter @skykit/desktop tauri dev        # 启动桌面开发窗口
pnpm --filter @skykit/desktop typecheck        # tsc --noEmit
pnpm --filter @skykit/desktop lint             # ESLint
pnpm --filter @skykit/desktop test:unit        # Vitest（13 个文件 / 116 用例）
pnpm --filter @skykit/desktop test:e2e         # Playwright（系统 Edge，13 用例）
pnpm --filter @skykit/desktop tauri build      # 生产构建 + NSIS 安装包
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml   # Rust 单元测试（13 个）
```

Python 侧：

```powershell
.venv\Scripts\python.exe -m pytest -q                    # 全部 Python 测试（149 用例）
.venv\Scripts\python.exe -m pytest python-backend/tests -q  # 仅无 Qt 后端
```

测试使用程序自动生成的图片（纯色、唯一像素色块），不依赖用户素材；覆盖类型识别、球面投影、
六面方向、OptiFine 布局、`pack.mcmeta` / `sky0.properties`、ZIP 路径、1.8.9 旧布局、图片调整、
黄金输出哈希、Unicode 与含空格路径、超大图拒绝、后端崩溃检测、WebGL 上下文丢失等。
详细记录见 `reports/refactor/`。

## Python Core 与命令行

算法位于无 Qt 的 `python-backend/`，命令行可用于脚本化调用与排障：

```powershell
$env:PYTHONPATH = "python-backend/src"

python -m sky_backend health
python -m sky_backend inspect -i "D:\some\pano.png"
python -m sky_backend convert -i "D:\some\pano.png" -o out\convert --face-size 1024
python -m sky_backend plan    -i "D:\some\pano.png" -o out\packs --face-size 1024
python -m sky_backend build   -i "D:\some\pano.png" -o out\packs --face-size 1024 --pack-name MySkyPack
python -m sky_backend build   -i "D:\some\pano.png" -o out\packs --mc-version 1.8.9
python -m sky_backend export-cts -i "D:\some\pano.png" -o out\cts --source-stem cloud1
python -m sky_backend adjust  -i "D:\some\pano.png" -o out\crop.png --mode crop --box 0,0,1024,512
```

约定：**stdout 只输出单行 JSON**（`{"ok":true,"result":...}` / `{"ok":false,"error":{"code":...}}`），
进度与日志写 stderr，业务错误退出码 2；`python -m sky_backend --help` 查看全部参数。

## 桌面端架构要点

- **进程模型**：首次请求时懒启动一个长驻 Sidecar（开发模式 `python -u -m sky_backend serve`，
  打包后为安装目录内的 `resources/backend/sky-backend.exe`），握手成功才显示「转换引擎 已连接」。
  查找顺序：`MCSKY_BACKEND_EXE` → 安装目录 `resources/backend/sky-backend.exe` → 开发仓库 `.venv`。
  `MCSKY_*` 前缀是历史兼容名，改名会静默打断降级路径，故保留。
- **前端只走 Tauri 命令/事件**：`health`、`backend_status`、`backend_start`、`backend_restart`、
  `backend_stop`、`backend_request(method, params?, timeoutMs?)`、`cancel_task(taskId)`；
  项目库 `project_root_get/set/list/get/save/delete/duplicate/trash_list/restore/purge/trash_empty`；
  应用内更新 `update_check/update_download/update_install` 与事件 `update-progress`；
  事件通道 `backend://status`、`backend://event`、`backend://log`、`backend://malformed`。
- **项目库**：项目以文件夹保存到项目根目录（默认 `%LOCALAPPDATA%\com.grushtom.skykit\projects`，
  可在项目库切换并记录于 `projects-settings.json`）：`project.json` + `cover.*` + `assets/*`；`project.json`
  只存相对路径，读取时还原绝对路径；删除进入根目录 `.trash`，可恢复或彻底删除。
- **应用内更新**：Rust 侧复用系统 `curl.exe` 访问固定仓库 `GrushTom/SkyKit` 的 GitHub Release API 并下载
  `*-setup.exe` 到 `%LOCALAPPDATA%\com.grushtom.skykit\updates`，校验路径白名单后以 `/S` 静默安装并重启当前程序；
  浏览器预览模式提示仅桌面应用可用。
- **关闭语义**：关窗先发协议 `shutdown` 并等待退出，超时才强制结束，不留孤儿进程；后端异常退出进入
  `crashed` 状态，可「重启后端」恢复。
- **安全配置**：`capabilities/default.json` 只授予 `core:default` 与 `dialog:default`；`asset:` 协议仅允许
  应用数据目录，导入的本地图片逐个授权；`tauri.conf.json` 配置 CSP（`img-src` 必须保留
  `http://asset.localhost`，否则安装版图片会全部不显示）。
- **3D 渲染契约**：六面顺序 `bottom/top/east/south/west/north`、纹理不翻转（`flipY=false`）、sRGB 输出；
  这些约定影响游戏内朝向，不属于可自由调整的视觉细节。渲染器在 `apps/desktop/src/lib/sky-preview.ts`，
  Three.js 动态加载，不进入首屏包。
- **持久化**：卡片布局 `localStorage["skykit-dock-layout-v1"]`、强调色 `localStorage["skykit-accent"]`、
  主题 `localStorage["mcsky-theme"]`、工作区设置 `localStorage["mcsky-workspace"]`、更新方式
  `localStorage["skykit-update-mode"]`（主题与工作区为历史键名，改名会丢用户设置）；项目本身存放于项目库根目录。

## 打包与发布

安装包 = PyInstaller onedir 的 Python Sidecar + NSIS 安装器，最终用户无需安装 Python / Node / Qt。

```powershell
# 1. 打包 Python Sidecar（onedir）
.venv\Scripts\python.exe -m PyInstaller --noconfirm --distpath python-backend\dist `
  --workpath python-backend\build python-backend\sky-backend.spec
# 2. 构建安装包（beforeBuildCommand 会自动跑 scripts/sync-sidecar.mjs，把上一步产物整目录
#    复制进 src-tauri\resources\backend，无需手工拷贝）
pnpm --filter @skykit/desktop build:installer
#    等价于：pnpm --filter @skykit/desktop sync:sidecar && pnpm --filter @skykit/desktop tauri build --bundles nsis
```

- **必须**先完成第 1 步：sidecar 缺失时 `sync:sidecar` 会直接报错退出，避免打出「前端新、sidecar 旧」的安装包
  （0.5.5 首版就踩过这个坑：`random_image_fetch` 变成「未知方法」）。
- 产物：`apps/desktop/src-tauri/target/release/bundle/nsis/SkyKit_<版本>_x64-setup.exe`
- 主程序：`skykit-desktop.exe`（`ProductName=SkyKit`）；sidecar 目录约 63.5 MB，安装包约 19.1 MiB。
- 安装位置 `%LOCALAPPDATA%\SkyKit`；卸载不删除 `%LOCALAPPDATA%\com.grushtom.skykit` 下的用户数据。
- 应用图标来自 `needed/icon.png`，重采样为 `apps/desktop/src-tauri/icons/` 下的多尺寸 PNG 与 `icon.ico`；
  更换图标时替换这些文件（`needed/` 不入库）。
- 发布流程：改版本号（`tauri.conf.json`、`apps/desktop/package.json`、根 `package.json`、`src-tauri/Cargo.toml`）
  → 构建 → 跑测试 → 写 `reports/refactor/release-notes-<版本>.md` → 打 tag → GitHub Release 附安装包。

## 已知限制

- 安装包**未签名**：首次运行可能出现 SmartScreen 提示。
- 无自动更新；升级需重新安装新版本安装包。
- 3D 预览依赖可用 WebGL，远程桌面 / 部分虚拟机可能只能使用 2D 视图。
- 0.5.3 的 Playwright E2E 未实跑；真实安装 → 启动 → 卸载回归未覆盖（详见 `reports/refactor/task-09-report.md`）。
- 旧版 PySide6 入口（`src/`）保留但不再维护，不再随发布更新。

## 常见问题

**Q1：3D 预览黑屏 / 白屏？**

- 先更新显卡驱动；远程桌面、部分虚拟机与无 GPU 环境可能没有可用 WebGL。
- 确认 WebView2 Runtime 正常（Windows 10/11 通常自带）。
- 仍无法解决时用「2D 贴图」与「导出天空 PNG」核对结果，3D 预览与转换逻辑相互独立。

**Q2：图片方向不对、上下颠倒或整体转了 90°？**

- Minecraft 坐标系 +X 东、+Z 南、+Y 上，OptiFine 天空正面是南面。
- 全景图宽度对应 360° 经度、顶部对应天顶；中心经线不是南方就会偏转。
- 上下颠倒通常是天顶/天底相反，垂直翻转后重新导入。
- 六面图请核对「六面布局」里的格子顺序。

**Q3：导入后被识别成「普通图片」？**

- 识别依据是宽高比，只有接近 2:1 或 3:2 才会自动判定；裁切过、带黑边、比例异常的图片都按普通图片处理。
- 这是刻意设计：普通图片不能假定为完整 360° 天空。请在「图片设置」里手动选类型后再转换。

**Q4：生成的 ZIP 导入游戏后不生效？**

- 确认安装 OptiFine，并在「视频设置 → 质量 → 自定义天空」开启。
- 确认资源包已启用并置顶。
- 确认游戏版本与 `pack_format` 对应。
- 检查 ZIP 顶层直接是 `pack.mcmeta` 与 `assets/`，没有多套一层同名文件夹。

**Q5：生成时卡顿或提示内存不足？**

- 2048 单面会生成 6144×4096 天空总图，内存与耗时明显上升。
- 建议先用 1024 调效果，确认后再高分辨率导出。

**Q6：构建时报 `SyntaxError: Unexpected token '﻿'`？**

- 说明某个 JSON 配置被写入了 UTF-8 BOM（常见于用 PowerShell 回写 `package.json` / `tauri.conf.json`）。
- 用无 BOM 的 UTF-8 重写该文件即可（Node 侧工具链不接受 BOM）。

## 许可证

本项目基于 **MIT License** 开源，完整文本见 [LICENSE](LICENSE)。

> Minecraft 是 Mojang Studios 的商标，本项目与 Mojang / OptiFine 官方无隶属关系。

## 致谢

- [Tauri](https://tauri.app/)、[React](https://react.dev/)、[Vite](https://vite.dev/)、[Tailwind CSS](https://tailwindcss.com/)
  —— 桌面外壳与界面基础。
- [Three.js](https://threejs.org/) —— 3D 天空预览渲染。
- [OptiFine](https://optifine.net/) —— Custom Sky 规范与实现参考，没有它就没有自定义天空这一玩法。
- [Pillow](https://python-pillow.org/)、[NumPy](https://numpy.org/) —— 图片解码、重采样与投影计算。
- 以及 Minecraft 社区中公开讨论天空盒布局与坐标系的各位作者。

**演示片素材**

- 天空全景照片：[Thennicke](https://commons.wikimedia.org/wiki/File:Cumulonimbus_sunset_panorama,_Albury_NSW_Australia.jpg)，Wikimedia Commons，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh)。片中用作测试输入图，派生片段沿用同一许可。
