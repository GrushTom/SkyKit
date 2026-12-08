# MCSkyPackTool

> Minecraft Java 版 · OptiFine Custom Sky 自定义天空材质包制作工具

## 项目简介

一个基于 **PySide6** 的 Windows 桌面工具：把全景图片拖进窗口，自动识别图片类型、转换为 Minecraft 六面天空、实时 3D 预览，并直接生成可用的 OptiFine 自定义天空资源包（ZIP）。

所有图片处理都在本机完成，不上传、不联网、不依赖任何在线服务。

## 功能

- **图片导入**：支持拖拽到主窗口，或点击按钮选择文件；格式支持 PNG / JPG / JPEG / WebP。
- **自动识别**：根据宽高比判断图片类型——2:1 等距柱状 360° 全景、3:2 立方体贴图、普通图片；无法确定时提示用户手动选择，不会把普通图片错误地当成全景天空。
- **图片调整（比例框选 / 一键缩放）**：导入后可在「图片调整」页以 100% 原尺寸查看图片；当宽高比不满足所选类型要求时，程序会自动切到该页并叠加一个锁定比例的选择框，可自由拖动/缩放框选，也可一键裁剪或一键缩放，应用后立即按调整后的图片转换，并可随时恢复原图。
- **Minecraft 1.8.9 支持**：版本下拉中新增 1.8.9；选中后资源包自动改用旧版 OptiFine 布局（`assets/minecraft/mcpatcher/sky/world0/sky1.png` + `sky1.properties`，`pack_format` = 1），其余版本仍使用现代 `optifine/sky/world0/sky0.*` 布局。
- **天空转换**：Equirectangular → Cubemap → Minecraft Java / OptiFine Custom Sky，按球面正确映射六面方向，使用高质量重采样，支持 256 / 512 / 1024 / 2048 单面分辨率（默认 1024）。
- **实时 3D 预览**：基于 three.js + Qt WebEngine，展示的始终是实际转换后的 Cubemap；支持鼠标拖动视角、滚轮缩放、切换天空旋转/亮度/预览背景。
- **接缝检查**：显示面与面之间的接缝、方向标识，方便确认转换结果没有错位。
- **资源包生成**：自动生成 `pack.mcmeta`、`sky0.png`（3×2 六面总图）与 `sky0.properties`，按目标 Minecraft 版本写入对应的 `pack_format`。
- **多格式导出**：资源包 ZIP、天空总图 PNG、六面单独 PNG（bottom / top / east / south / west / north）、配置文件；另外提供「按 CTS 方位导出六面」，直接得到与 CubeTheSphere 命名一致的 `原名_bottom.png` … `原名_right.png`。
- **ZIP 优先导出**：勾选「打包为 ZIP」时只保留最终 ZIP，构建完成后自动清理源文件与临时目录；取消勾选才保留资源包文件夹（适合需要直接改配置的场合）。
- **shadcn/ui 风格界面**：内置自研轻量 Design System（语义化颜色 Token、圆角/间距/字体 Token、组件库、Lucide 风格内联 SVG 图标），默认深色 slate 主题，可在「视图」菜单切换浅色主题；界面与业务逻辑解耦，页面中不写内联 QSS。
- **可自定义布局**：顶部信息栏、左侧设置面板、中间预览区、右侧结果面板、天空参数详情都可在「视图(&V)」菜单中单独显示/隐藏；中间与右侧的宽度可直接拖拽分隔条调整，支持「恢复默认布局」，并在退出时记住布局，下次启动自动恢复。
- **主界面信息栏**：顶部显示程序图标与名称，以及 GitHub 项目主页、QQ 群、博客、B 站链接（点击直接打开）；右上角 `×` 可隐藏信息栏，隐藏后布局自动重排。
- **天空参数可折叠**：「天空参数（OptiFine）」卡片顶部有「显示天空参数」开关，关闭后只隐藏详细参数、不影响已填写的值。

## 截图

![MCSkyPackTool 主界面](docs/screenshot.png)

> 说明：上图是在无 GPU 的自动化环境中截取的，中间的 3D 预览区因 QtWebEngine 无法使用 WebGL 而显示为空白；正常桌面环境下会实时渲染转换后的立方体天空。顶部为可关闭的信息栏（图标 + 项目链接），左侧为导入与参数区，右侧为转换结果、接缝检查与导出设置。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11 64 位（主要目标平台；源码本身不绑定 Windows） |
| Python | 3.11 及以上（当前开发环境为 3.12.10） |
| GUI 依赖 | PySide6（自带 Qt WebEngine，是 3D 预览的前提，安装体积较大属正常） |
| 界面设计系统 | 自研 shadcn/ui 风格 Design System（`src/ui/theme` + `src/ui/components`，无额外第三方 UI 依赖） |
| 图片处理 | Pillow、NumPy |
| 显卡 | 支持 WebGL 的显卡与较新的驱动（QtWebEngine 渲染 3D 预览需要） |
| 磁盘 | 建议预留约 1 GB（虚拟环境 + PySide6 / QtWebEngine） |

## 安装

在项目根目录执行：

```powershell
python -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

说明：

- 也可以直接使用已有的 `.venv`，无需重复创建。
- 如果需要跑测试或打包 EXE，请改装开发依赖：`pip install -r requirements-dev.txt`（它已包含运行依赖）。
- 安装 PySide6 时 `PySide6-Essentials` / `PySide6-Addons`（含 QtWebEngine）会一起装好，无需单独安装。
- 界面组件与主题全部在仓库内实现（`src/ui/theme`、`src/ui/components`），不依赖第三方 UI 框架；图标为内联 SVG，由 `PySide6.QtSvg` 渲染。

## 运行

```powershell
python src/main.py
```

- 程序内部会处理导入路径（把 `src` 加入模块搜索路径），正常情况下**不需要**手动设置 `PYTHONPATH`。
- 如果在其他目录启动，请使用虚拟环境解释器的完整路径，例如：
  `<项目根>\.venv\Scripts\python.exe <项目根>\src\main.py`
- 首次启动 QtWebEngine 可能会初始化缓存，稍慢属正常现象。

## 使用流程

1. **导入图片**：把 PNG / JPG / JPEG / WebP 拖入主窗口，或点击导入按钮选择文件。
2. **自动识别**：程序按宽高比分析图片类型并给出结论；识别不确定时会弹窗让你确认，不会静默转换。
3. **按需调整图片**：如果图片比例不满足所选类型（例如普通 4:3 照片），程序会自动切到「图片调整」页——在原尺寸视图中拖动选择框框选需要的区域，或点「一键裁剪」「一键缩放」，再点「应用调整」；调整后的图片会立即重新转换。选错或想重新来可以点「恢复原图」。
4. **选择输出参数**：设置单面分辨率（256 / 512 / 1024 / 2048）与天空参数（旋转、混合、淡入淡出等，保持默认也能生成可用材质包）。
5. **制作图片**：生成 Minecraft 布局的 `sky0.png`（3 列 × 2 行六面总图）。
6. **3D 预览 / 接缝检查**：用鼠标拖动视角、滚轮缩放，检查接缝与方向标识是否符合预期。
7. **生成材质包**：填写资源包名称与目标 Minecraft 版本（含 1.8.9），确认分辨率、输出方式、输出大小等信息后点击生成。勾选「打包为 ZIP」时只保留 ZIP，不保留源文件；取消勾选才保留资源包文件夹。
8. **导出**：得到资源包 ZIP；也可以单独导出天空总图、六面图或配置文件。若需要与 CubeTheSphere 一样的六面图，点「按 CTS 方位导出六面」即可得到 `原文件名_bottom.png`、`原文件名_top.png`、`原文件名_back.png`、`原文件名_left.png`、`原文件名_front.png`、`原文件名_right.png`。
9. **安装到游戏**：把 ZIP 放进 `.minecraft/resourcepacks`，在游戏内启用（详见下文「资源包安装」）。
10. **调整界面**：通过「视图(&V)」菜单可开关顶部信息栏与左/中/右三个面板、切换浅色/深色主题、恢复默认布局；布局会自动保存，下次启动保持不变。

## 图片类型说明

### 2:1 等距柱状全景图（Equirectangular）

- 宽高比约为 2:1，图像水平方向覆盖 360°、垂直方向覆盖 180°。
- 图像顶部一行对应天顶（正上方），底部一行对应天底（正下方）。
- 转换时按球面经纬度反投影到六面 Cubemap，而不是简单裁剪。

### 3:2 立方体贴图（Cubemap）

- 宽高比约为 3:2，按 3 列 × 2 行排布，每个格子是一个正方形面。
- 这里的「立方体贴图」指**通用天空盒拼图（cubemap 模板）**，六格的默认解读为：

  ```text
  +----------+----------+----------+
  |  bottom  |   top    |  south   |
  +----------+----------+----------+
  |   west   |  north   |   east   |
  +----------+----------+----------+
  ```

- 各格的朝向不一定相同（模板中每格需要不同的旋转/镜像才是正确的天空），工具会逐格旋转，把它们转成 OptiFine 需要的方向后再拼成 `sky0.png`。
- **如果图片本身就是已经做好的 OptiFine `sky0.png`**（六格顺序为 底面 / 顶面 / 东面 / 南面 / 西面 / 北面），请把类型选为「普通图片（3×2 六等分）」，工具会按格序直接使用、不再旋转，正好把现成天空贴图转成资源包。

### 普通图片

- 不是 2:1 或 3:2 比例的图片会被识别为「普通图片」，按 3 列 × 2 行六等分处理：六个格子按 **1-6（左上→右下）** 的顺序依次对应 OptiFine 的 底面 / 顶面 / 东面 / 南面 / 西面 / 北面，然后直接合成为一张 `sky0.png`。
- 普通图片**不会**被自动假定为完整 360° 天空；如果图片本身不是六面拼接图，转换结果会明显异常，此时应改用真正的全景图或立方体贴图。
- 这一模式也用于「已经有了六面图 / 已经拼好的 sky0.png，只想重新打包」的情况。

## 图片调整（原尺寸查看 / 比例框选 / 一键缩放）

「图片调整」是窗口中间的第二个标签页，也可以随时点击左侧「调整图片…」按钮进入。

![图片调整界面](docs/screenshot_editor.png)

- **原尺寸查看**：图片按 100%（1 图像像素 = 1 屏幕逻辑像素）显示，可用滚动条查看细节；点「适应窗口」查看整图，点「100% 原尺寸」回到 1:1。
- **锁定比例的选择框**：进入调整页时会按当前「图片类型」给出目标比例（2:1 全景 / 3:2 立方体贴图与普通 3×2），框的宽高比始终锁定——拖动框内可移动，拖动四角手柄可缩放，在空白处拖动可拉出新框。
- **一键裁剪**：按当前选择框裁剪，并缩放到该类型建议的输出尺寸（2:1 → `4×单面 × 2×单面`，3:2 → `3×单面 × 2×单面`）；当选区小于目标尺寸时不会强行放大，以免损失清晰度（界面会提示实际输出尺寸）。
- **一键缩放**：把整张图非等比拉伸到正确比例，适合只想快速得到合法比例、不在意轻微变形的情况。
- **应用调整**：以调整后的图片重新识别类型并自动转换；左侧缩略图与文件名会标注「已调整」，点「恢复原图」可回到最初导入的图片。
- 调整只作用于内存中的图片副本，**不会修改你的原始文件**；所有处理都在本机完成。

## 六面布局说明

OptiFine 的 `sky0.png` 是一张 **3 列 × 2 行** 的大图，每个格子是一个面，尺寸为总图宽度的 1/3、高度的 1/2。六个格子的顺序固定为：

```text
+----------+----------+----------+
|  bottom  |   top    |   east   |
+----------+----------+----------+
|  south   |   west   |  north   |
+----------+----------+----------+
```

对应中文：

| 位置 | 面 | 说明 |
| --- | --- | --- |
| 第一行第一格 | bottom | 底面（向下看） |
| 第一行第二格 | top | 顶面（正上方） |
| 第一行第三格 | east | 东面 |
| 第二行第一格 | south | 南面 |
| 第二行第二格 | west | 西面 |
| 第二行第三格 | north | 北面 |

该顺序依据 OptiFine 的实际渲染布局推导，程序内的布局转换、接缝检查与导出都使用同一份顺序定义，并配有测试校验。

> 提示：如果导入的是现成的 3:2 六面图且不清楚它属于哪种排布，优先判断它<b>是否已经是 OptiFine 的 sky0.png</b>：是则选「普通图片（3×2 六等分）」，否则选「立方体贴图（3:2）」。不同类型选错时，3D 预览会出现明显的面朝向错乱或接缝。

### 按 CubeTheSphere（CTS）方位导出六面图

CubeTheSphere 导出的六面图使用 bottom / top / back / left / front / right 命名，并用下方顺序拼成一张 3×2 天空图（与 `sky0.png` 的格子位置完全一致，只是名称不同）：

```text
+----------+----------+----------+
|  bottom  |   top    |   back   |
+----------+----------+----------+
|   left   |  front   |  right   |
+----------+----------+----------+
```

命名与 MC 世界方向的对应关系如下。同名面**不需要旋转或镜像**即可直接放入对应格子，游戏内显示效果与工具内部使用的 east / south / west / north 布局完全相同：

| CTS 方位名 | 中文 | 对应工具内部面 | 世界方向 |
| --- | --- | --- | --- |
| bottom | 底面 | bottom | 向下（-Y） |
| top | 顶面 | top | 向上（+Y） |
| back | 后面 | east | 东（+X） |
| left | 左面 | south | 南（+Z） |
| front | 前面 | west | 西（-X） |
| right | 右面 | north | 北（-Z） |

在「导出设置」卡片点击 **「按 CTS 方位导出六面」**，当前结果的六面图会写入输出目录，文件名为 `{源文件名}_{方位名}.png`（例如导入 `cloud1.png` 会得到 `cloud1_bottom.png`、`cloud1_top.png`、`cloud1_back.png`、`cloud1_left.png`、`cloud1_front.png`、`cloud1_right.png`）。导出前按钮下方会显示实际文件名；该操作只输出六面图，不会修改资源包结构。

![按 CTS 方位导出六面](docs/screenshot_cts.png)

### 坐标系与方向

Minecraft 使用右手坐标系：**+X 向东、+Z 向南、+Y 向上**。OptiFine 自定义天空的「正面」对应**南面**。

- 全景图的水平方向（图像宽度）映射 360° 经度，垂直方向（图像高度）映射 180° 纬度；
- 若预览中天空整体旋转了 90° / 180°，通常说明全景图的中心经线没有对准南方，或图片本身经过了水平翻转；
- 若上下颠倒，说明图片的天顶/天底方向弄反了，可在图像编辑器中垂直翻转后重新导入。

## 天空参数（sky0.properties）

「天空参数（OptiFine）」卡片顶部有一个「显示天空参数」开关：关闭后只隐藏下方详细参数（混合模式、旋转、淡入淡出时间等），已填写的值仍会写入导出的 `sky0.properties`，再次打开即可继续编辑。

程序会自动写入 `sky0.properties`，默认值保证「不改任何参数」也能生成可用的自定义天空。字段含义如下（具体取值范围与单位以 OptiFine 官方文档/实际版本为准）：

| 字段 | 含义 |
| --- | --- |
| `source` | 天空贴图的相对路径，例如 `./sky0.png` |
| `blend` | 与相邻天空层/原版天空的混合方式 |
| `rotate` | 天空是否随世界旋转 |
| `speed` | 天空旋转速度（0 表示静止） |
| `startFadeIn` / `endFadeIn` | 淡入的起止时间（游戏内时间） |
| `startFadeOut` / `endFadeOut` | 淡出的起止时间（游戏内时间） |

## pack_format 版本对照

资源包的 `pack.mcmeta` 需要与目标 Minecraft 版本匹配，工具会根据你选择的版本自动写入。常见版本对照如下（用于人工核对，不必背）：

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

> 更高版本（1.21.5 及以后）的资源包格式版本还会继续上调，且部分新版本暂时没有对应的 OptiFine 版本；请以游戏提示和实际可用的 OptiFine 为准。
>
> **1.8.9 使用旧版布局**：OptiFine 1.8.9 只从 `assets/minecraft/mcpatcher/sky/world0/sky1.png` / `sky1.properties` 读取自定义天空（编号从 1 开始，`sky0.*` 不会被读取），因此选择 1.8.9 时工具会自动切换目录与文件名，`pack_format` 写为 1。使用 1.8.9 同样需要安装对应的 OptiFine。

## 资源包安装

1. 用本工具生成并导出资源包 ZIP。
2. 确认已安装 **OptiFine**——`Custom Sky` 是 OptiFine 的功能，**原版 Minecraft 不会读取** `assets/minecraft/optifine/sky/` 下的天空贴图。
3. 把 ZIP 放入资源包目录：
   - Windows 默认路径：`%appdata%\.minecraft\resourcepacks`
   - 也可以在游戏内「选项 → 资源包 → 打开资源包文件夹」直接打开该目录。
4. 启动游戏，在「选项 → 资源包」中把该资源包移到右侧已启用列表（建议置顶，避免被其他天空包覆盖）。
5. 在「选项 → 视频设置 → 质量 → 自定义天空（Custom Sky）」中确认该功能为开启状态。
6. 进入世界后按 F3 查看游戏版本，确认与资源包的 `pack_format` 对应；版本不匹配时游戏会提示资源包过旧/过新。

生成后的资源包内部结构（现代版本，OptiFine 1.9+）：

```text
MySkyPack/
├─ pack.mcmeta
├─ assets/
│  └─ minecraft/
│     └─ optifine/
│        └─ sky/
│           └─ world0/
│              ├─ sky0.png
│              └─ sky0.properties
└─ （可选的 pack.png 图标）
```

选择 **Minecraft 1.8.9** 时，工具会自动改用旧版目录与编号：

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

## 界面设计系统（Design System）

界面按 shadcn/ui 的思路自研，全部位于 `src/ui` 下，不引入第三方 UI 框架：

- **设计 Token**（`src/ui/theme/tokens.py`）：语义化颜色（`background` / `foreground` / `card` / `primary` / `secondary` / `muted` / `accent` / `destructive` / `border` / `ring` 等）、间距、圆角、控件高度、布局尺寸、字号与字重，深色与浅色各一套。
- **主题管理器**（`src/ui/theme/theme_manager.py`）：`ThemeManager.instance()` 单例，支持深色 / 浅色 / 跟随系统，切换时发出 `theme_changed` 信号并重建全局样式；主题选择写入 `QSettings`，下次启动自动恢复。
- **全局样式**（`src/ui/theme/styles.py`）：整个应用**唯一**的 QSS 来源，由 Token 生成；页面与组件中不写内联 QSS，避免样式散落。
- **组件库**（`src/ui/components`）：`Button` / `PrimaryButton` / `IconButton` / `Input` / `Textarea` / `Card`（`CardHeader` / `CardContent` / `CardFooter`）/ `Badge` / `Switch` / `Checkbox` / `Select` / `Tabs` / `Separator` / `Progress` / `Tooltip` / `Toast` / `Table` / `Dialog`，通过 `from ui.components import ...` 使用。
- **图标**（`src/ui/icons`）：Lucide 风格内联 SVG，按主题前景色动态渲染色值，避免为深浅主题维护两套图片。
- **布局**（`src/ui/layouts`）：`Header`（信息栏）、`PageHeader`、`SettingsLayout`（设置行）等可复用布局；组件展示页见 `src/ui/pages/gallery.py`。

> 迁移原则：**业务逻辑、转换算法、导出规则与对外接口保持不变**，只替换视觉与交互层；详细规划见 `docs/ai-read.md`。

组件库与全部状态可以在 `src/ui/pages/gallery.py` 的展示页中预览（也可作为二次开发参考）：

| 深色主题 | 浅色主题 |
| --- | --- |
| ![组件库 · 深色](docs/screenshot_gallery.png) | ![组件库 · 浅色](docs/screenshot_gallery_light.png) |

## 项目结构

```text
mcSkyPack/
├─ src/
│  ├─ main.py                    # 程序入口（处理 sys.path 后启动主窗口）
│  ├─ ui/
│  │  ├─ main_window.py          # 主窗口：拖拽、可自定义布局、信息栏、流程编排
│  │  ├─ settings_panel.py       # 左侧参数面板（shadcn 风格组件、天空参数开关）
│  │  ├─ image_editor.py         # 「图片调整」页：原尺寸查看 + 比例框选/一键缩放
│  │  ├─ preview_widget.py       # Qt WebEngine 3D 预览与控制
│  │  ├─ theme/                  # Design System：tokens.py / styles.py / theme_manager.py
│  │  ├─ components/             # 组件库：Button、Card、Input、Switch、Select、Tooltip…
│  │  ├─ icons/                  # Lucide 风格内联 SVG 图标（按主题着色）
│  │  ├─ layouts/                # 可复用布局：Header、PageHeader、SettingsLayout
│  │  └─ pages/                  # 页面：gallery.py（组件展示）
│  ├─ core/
│  │  ├─ image_loader.py         # 图片读取、EXIF 方向、格式校验
│  │  ├─ image_detector.py       # 按宽高比识别图片类型
│  │  ├─ image_adjust.py         # 目标比例、框选裁剪、一键缩放（无 GUI 依赖）
│  │  ├─ equirectangular.py      # 等距柱状全景 → 立方体贴图
│  │  ├─ cubemap.py              # 六面数据结构、旋转与采样
│  │  ├─ optifine_converter.py   # 六面 → OptiFine 3×2 天空布局
│  │  └─ pack_builder.py         # pack.mcmeta / properties / ZIP 生成（现代 + 1.8.9 布局）
│  ├─ models/
│  │  └─ settings.py             # 设置数据模型与默认值
│  └─ utils/
│     ├─ image_utils.py          # 缩放、重采样、图像工具
│     └─ validation.py           # 参数与产物校验
├─ tests/                        # pytest 测试（按模块拆分，随开发进度补充）
├─ assets/
│  ├─ preview/
│  │  ├─ preview.html            # 3D 预览页面
│  │  ├─ preview.js              # three.js 场景与交互
│  │  ├─ preview.css             # 预览样式
│  │  └─ three.min.js            # 随包附带的 three.js
│  └─ icons/                     # 应用图标（app_icon.png 同时用作窗口/任务栏与 EXE 图标）
├─ mcsky.spec                    # PyInstaller 打包配置（onedir）
├─ build_exe.ps1                 # Windows 一键打包脚本
├─ pyproject.toml                # 项目元数据与 pytest 配置
├─ requirements.txt              # 运行依赖
├─ requirements-dev.txt          # 测试 / 打包依赖
├─ README.md
└─ .gitignore
```

> 目录结构会随开发进度演进；以仓库中的实际文件为准，各模块与 `tests/` 下的用例均按模块名对应。

## 测试

安装测试依赖后，在项目根目录执行：

```powershell
python -m pytest -q
```

- 会同时运行旧 PySide6 UI/Core 测试（`tests/`）与迁移后的无 Qt 后端测试
  （`python-backend/tests/`）；当前共 149 个用例。
- 测试使用**程序自动生成的图片**（纯色、唯一像素色块等），不依赖任何用户素材。
- 覆盖点包括：图片读取与类型识别、全景图 → 六面转换、六面尺寸一致性与方向、Minecraft 天空
  布局、`pack.mcmeta` / `sky0.properties` 内容、ZIP 内路径与可解压性、1.8.9 旧版布局与
  `pack_format`、图片调整的目标比例/框选裁剪/一键缩放、黄金输出哈希、Unicode 与含空格路径、
  超大图片拒绝、最大单面分辨率、后端崩溃检测、WebGL 上下文丢失与清理。
- 桌面端（Tauri + React）测试：
  ```powershell
  pnpm --filter @skykit/desktop test:unit   # Vitest，37 个用例
  pnpm --filter @skykit/desktop test:e2e    # Playwright（系统 Edge），6 个用例
  cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml  # Rust 集成测试，7 个
  ```
- 覆盖率与详细结果见 `reports/refactor/test-report.md`；具体用例数量以实际运行输出为准。
- 若提示找不到 pytest：`pip install -r requirements-dev.txt`。

## 开发者：Python Core 与命令行（迁移进行中）

业务算法已抽取到无 Qt 的 `python-backend/`（`Tauri 2 + React + TypeScript + Python Core` 迁移的第一阶段），旧界面通过 `src/core`、`src/models`、`src/utils` 的兼容 shim 继续工作。命令行入口可用于脚本化调用与排障：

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

约定：stdout 只输出**单行 JSON**（`{"ok":true,"result":...}` 或 `{"ok":false,"error":{"code":...}}`），进度与日志写 stderr；业务错误退出码为 2。`python -m sky_backend --help` 可查看全部参数。

无 Qt 证明与后端测试：

```powershell
python -m pytest python-backend/tests -q
```

> 迁移期间的模块位置：算法在 `python-backend/src/sky_backend/{core,models,utils}`，服务层在 `python-backend/src/sky_backend/services/`，命令行在 `python-backend/src/sky_backend/cli.py`；旧 UI 仍位于 `src/ui/`。阶段报告见 `reports/refactor/phase-1-report.md`。

## 开发者：桌面端（Tauri 2 + React，迁移进行中）

迁移的目标结构是 `Tauri 2 + React + TypeScript + Python Core`。当前已搭好桌面外壳与前端工作区（Task 02），完成 Tauri 端对 Python Sidecar 的进程管理、请求/进度/取消/关闭桥接（Task 03），落地了基于 Tailwind CSS 4 + shadcn/ui 风格的共享设计系统与基础组件库（Task 04），并实现了可用的工作台界面：导入、转换、打包、进度/取消、检查器与布局持久化（Task 05），把 Three.js 实时预览迁移到 React（Task 06），并补齐图片调整、CTS 六面导出、顶部项目链接与 1.8.9 旧布局验证（Task 07）。

前置工具链（仅桌面端开发需要，打包旧版 EXE 不需要）：

- Node.js >= 20.19 与 pnpm 10（仓库使用 pnpm workspace）
- Rust stable（MSVC toolchain）+ Visual Studio Build Tools（含 MSVC 与 Windows SDK）
- WebView2 Runtime（Windows 10/11 通常已内置）

```powershell
pnpm install                    # 安装前端依赖
pnpm dev                        # 仅启动 Vite 前端（浏览器预览，无 Tauri 命令）
pnpm tauri dev                  # 启动 Tauri 开发窗口（内部起 Vite）
pnpm build                      # 前端生产构建（tsc --noEmit + vite build）
pnpm tauri build --no-bundle    # 编译 Rust 桌面程序（不生成安装包）
```

目录与职责：

- `apps/desktop/src/`：React + TypeScript 前端（工作台、运行状态页、组件库展示页）
- `apps/desktop/src/features/workspace/`：工作台功能（导入、图片设置、预览、检查器、任务状态、zustand store）
- `apps/desktop/src/components/ui/`：共享 UI 基础组件（按钮、输入、对话框等，见 Task 04）
- `apps/desktop/src/components/theme-provider.tsx`：深/浅主题切换与持久化
- `apps/desktop/src/lib/backend.ts`：对 Tauri 命令/事件的封装（唯一前端到后端入口）
- `apps/desktop/src/styles.css`：唯一样式入口与设计 token（禁止在组件里硬编码颜色/间距）
- `apps/desktop/src-tauri/`：Tauri 2 桌面外壳（Rust 只做桌面集成与进程编排，不承载图像算法）
- `python-backend/`：无 Qt 的 Python Core 与 JSON Lines 协议（见上一节）

安全配置：`apps/desktop/src-tauri/capabilities/default.json` 只授予 `core:default` 与 `dialog:default`（原生文件对话框），未开放宽泛的文件系统/Shell 权限；`asset:` 协议只允许应用数据目录（`$APPLOCALDATA/**`），导入的本地图片需经 `allow_asset_path` 逐个授权；`tauri.conf.json` 设置了 CSP。

### Python Sidecar 桥接（Task 03）

- 桌面端首次请求时懒启动一个长驻 Python 进程：`python -u -m sky_backend serve`，并在握手成功后才报告「已连接」。开发模式使用仓库 `.venv`（或 PATH 上的 `python`），自动注入 `PYTHONPATH=python-backend/src`；可用环境变量 `MCSKY_PROJECT_ROOT` 指定仓库根，`MCSKY_BACKEND_EXE` 预留给打包后的后端可执行文件（Task 08/09）。
- 前端只调用 Tauri 命令与事件，不直接接触 Python：`health`、`backend_status`、`backend_start`、`backend_restart`、`backend_stop`、`backend_request(method, params?, timeoutMs?)`、`cancel_task(taskId)`。
- 事件通道：`backend://status`（进程状态）、`backend://event`（协议进度）、`backend://log`（stderr 日志）、`backend://malformed`（无法解析的协议行，不会中断流）。状态页会显示后端版本、协议版本、PID、可用方法数与最近进度。
- 关闭窗口时先发送协议 `shutdown` 并等待退出，超时才强制结束；已实测不会留下孤儿 Python 进程。若后端异常退出，状态变为 `crashed`，可点击「重启后端」恢复。

### 设计系统与组件库（Task 04）

- 样式入口唯一：`apps/desktop/src/styles.css` 用 Tailwind CSS 4 的 `@theme inline` 把语义 token 映射为工具类，深色（`.dark`）与浅色两套值；组件与页面只允许使用 token 工具类（如 `bg-card`、`text-muted-foreground`），禁止内联样式与硬编码色值。
- 已实现组件：Button（6 变体 × 3 尺寸 + loading/disabled）、Input、Textarea、Label、Badge、Card（Header/Title/Description/Content/Footer）、Checkbox、Switch、Select、Tabs、Dialog、Popover、Tooltip、Toast、Progress、Separator、Skeleton、Resizable。
- 主题：`ThemeProvider` + `ThemeToggle`，支持深/浅/跟随系统，写入 `localStorage("mcsky-theme")`，首帧前由 `index.html` 内联脚本恢复，避免闪白。
- 组件库展示页：应用顶部「组件库」标签，覆盖颜色 token、排版层级、按钮各状态、输入与选择控件、标签页、徽章、覆盖层、进度与可调整面板；键盘方向键可在标签间切换。
- 对比度：关键正文组合均 ≥ 4.5:1（深色 foreground/background 17.45:1；浅色 17.06:1；muted 前景 7.48:1 / 4.55:1），校验方法与结果见 `reports/refactor/task-04-report.md`。

### 工作台界面（Task 05）

- 布局：顶部操作栏（导入图片 / 转换预览 / 生成材质包 / 面板显隐 / 工作流说明），中部三栏可拖动分栏（左=导入与图片设置，中=天空预览，右=检查器），底部状态栏（Sidecar 状态与 PID、当前任务阶段与进度、最近结果路径）。
- 导入：按钮选择或把图片直接拖进窗口（Tauri 原生拖放事件，只接受 png/jpg/jpeg/webp）；导入后立即调用后端 `inspect_image` 并自动采用检测到的图片类型（需要手动确认时会显示警告徽标）。
- 图片设置：图片类型（自动/360° 全景/立方体贴图/普通 3×2）与单面分辨率（256/512/1024/2048），修改后会自动重新转换并及时刷新右侧打包预估。
- 转换与打包：转换结果展示 3×2 天空贴图、六面缩略图、接缝评分与最差边；右侧「资源包」「导出」标签可配置包名、MC 版本、输出目录、ZIP-only 与是否导出六面，并生成资源包。
- 任务体验：长任务显示阶段、百分比与消息；「取消」会发送协议 `cancel_task` 并以取消错误结束，UI 保持可继续操作；错误在状态栏与对应面板中给出可读中文提示。
- 持久化：图片类型、分辨率、天空参数、资源包设置、三栏宽度与面板显隐写入 `localStorage("mcsky-workspace")`；主题独立持久化。窗口关闭时后端会优雅退出，无孤儿进程。

### 3D 天空预览（Task 06）

- 中间预览区支持 **3D 实时预览 / 2D 贴图** 两种视图：转换完成后默认进入 3D 视图，直接用转换后的六面贴图渲染天空；随时可切回 2D 查看 3×2 总图与六个面。
- 3D 控件：重置视角、亮度（20–300%）、背景（棋盘格 / 纯黑 / 渐变）、天空旋转（0–360°）、自动旋转、显示接缝、方向标识。
- 交互：按住鼠标拖动旋转视角，滚轮缩放视野（FOV 30–100），双击复位；初始朝向为北（-Z），与游戏内一致。
- 渲染契约与旧版预览完全一致：六面顺序 `bottom/top/east/south/west/north`、六面基向量与 `src/core/cubemap.py` 相同、纹理不翻转（`flipY=false`）、sRGB 输出；这些约定不属于可自由调整的视觉细节，修改会影响游戏内朝向。
- 实现：渲染器在 `apps/desktop/src/lib/sky-preview.ts`（与框架无关），React 只在 `SkyPreviewCanvas` 中管理创建/更新/销毁；Three.js（`three@0.187`）通过动态 import 按需加载，不进入首屏包。卸载时会释放纹理、材质、几何体、渲染器、动画帧、`ResizeObserver` 与事件监听。
- WebGL 不可用时显示中文提示，2D 视图仍可查看结果；上下文丢失会停止渲染并提示重新转换或切换视图。

### 工作台功能全等（Task 07）

- 图片调整：工具栏「调整图片」打开对话框，按 **原图像素尺寸（1:1）** 在可滚动视图中查看；选框锁定当前图片类型要求的比例（2:1 或 3:2），支持拖动新建 / 拖动移动 / 四角缩放，以及「最大居中框选」「一键裁剪」「一键缩放（整图拉伸）」「恢复原图」。结果写入应用工作目录的 `adjusted/` 子目录并重新导入，源文件不会被覆盖。
- CTS 六面导出：右侧「导出」标签内的「CTS 六面图」区块，按 `bottom / top / back / left / front / right` 命名导出到 `输出目录\cts\{源文件名}_{方位名}.png`，可在列表中逐个定位文件。
- 顶部项目链接：信息栏提供 GitHub / QQ 群 / 博客 / B 站四个图标按钮。Tauri 侧 `open_external_url` 命令只接受这四个白名单地址，通过系统默认浏览器打开，不开放 Shell 权限。
- 1.8.9 旧布局：MC 版本选择 `1.8.9` 后，资源包输出为 `assets/minecraft/mcpatcher/sky/world0/sky1.png|sky1.properties`、`pack_format=1`；已在新工作台端到端验证。
- 兼容性回归：新工作台的转换输出与后端 CLI 在相同输入/参数下逐字节一致（`sky.png` 与六个 `cubemap/*.png` 的 SHA-256 相同）；本阶段验证记录见 `reports/refactor/task-07-report.md`。

阶段报告与任务清单见 `reports/refactor/` 与 `tasks/refactor/`。

## 打包 EXE

前置：已安装开发依赖（`pip install -r requirements-dev.txt`，其中包含 PyInstaller）。

```powershell
powershell -ExecutionPolicy Bypass -File build_exe.ps1
```

脚本会：优先使用项目内 `.venv` → 检查 PyInstaller → 执行 `pyinstaller --noconfirm mcsky.spec` → 校验产物并打印提示。

- 需要清理 PyInstaller 缓存后重打：`powershell -ExecutionPolicy Bypass -File build_exe.ps1 -Clean`
- 产物：`dist\MCSkyPackTool\MCSkyPackTool.exe`
- **分发时必须拷贝整个 `dist\MCSkyPackTool` 目录**，不能只拷 exe；QtWebEngine 依赖目录中的 DLL、`QtWebEngineProcess.exe`、`resources`、`locales` 等文件。
- 采用 **onedir**（目录模式）而非 onefile：QtWebEngine 附属文件很多，onefile 每次启动都要解压到临时目录，首启明显更慢，且不便于排查资源缺失问题；目录模式启动快、结构直观。
- 打包体积较大（QtWebEngine 本身就有数百 MB）属正常现象；首次启动通常也会比后续启动慢一些。
- 未安装 PyInstaller 时无法真正打包，脚本会直接给出安装命令并退出。
- `mcsky.spec` 会把 `assets/preview` 下的预览页面、`assets/icons` 内的图标资源一并打包，并把 `assets/icons/app_icon.png` 作为 EXE 图标；如果替换图标，直接覆盖该 png 即可（PyInstaller 会自动转换成 .ico）。`PySide6.QtSvg` 已显式列入 `hiddenimports`，因为 SVG 图标是运行时动态渲染的，静态分析发现不了。

## Windows 安装包（Tauri 发布 SkyKit 0.5.3）

Tauri 版本（`apps/desktop`）使用 **PyInstaller onedir 打包的 Python Sidecar + NSIS 安装包**，最终用户无需安装 Python / Node / Qt。产品名、安装标识、窗口标题、卸载注册表项统一为 **SkyKit**（0.5.1 及更早版本仍名为 `mcSky Overlay Maker`；0.5.3 起安装标识改为 `com.grushtom.skykit`，系统视为独立应用，不覆盖也不迁移旧版数据）。

构建步骤（在仓库根目录执行）：

```powershell
# 1. 打包 Python Sidecar（onedir）
.venv\Scripts\python.exe -m PyInstaller --noconfirm --distpath python-backend\dist --workpath python-backend\build python-backend\sky-backend.spec
# 2. 复制到 Tauri resources（该目录已被 .gitignore 忽略）
Remove-Item apps\desktop\src-tauri\resources\backend -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item python-backend\dist\sky-backend apps\desktop\src-tauri\resources\backend -Recurse
# 3. 构建安装包（需要 Rust MSVC 工具链与 pnpm）
pnpm --filter @skykit/desktop tauri build
```

- 产物：`apps/desktop/src-tauri/target/release/bundle/nsis/SkyKit_0.5.3_x64-setup.exe`
- SkyKit 0.5.3 安装包：20,014,793 B，SHA-256 `B4B0E0A766510716CB71AF3D555B640BC22ED7648C677C7671F43A4616A14CBE`
- 主程序：`skykit-desktop.exe`（3,952,128 B，`ProductName=SkyKit`）；参考体积：sidecar 目录约 63.5 MB，安装包约 19.1 MiB。
- 安装位置：`%LOCALAPPDATA%\SkyKit`（按用户安装，无需管理员权限）；卸载后不会删除
  `%LOCALAPPDATA%\com.grushtom.skykit` 下的用户数据。旧版（`mcSky Overlay Maker` / `com.grushtom.mcskyoverlaymaker`）不受影响，需手动卸载。
- 0.5.1 修复了安装版因 CSP 未放行 `http://asset.localhost` 导致导入图片与生成贴图不显示的问题；生产构建设置 `security.csp` 时必须保留 `img-src` 中的该来源（详见 `reports/refactor/release-notes-0.5.1.md` 与 `.agents/notes/implemented/bug-fix/2026-12-07-release-csp-asset-images.md`）。
- 运行要求：Windows 10/11 64 位 + WebView2 Runtime（系统通常自带）。
- 运行时会按 `MCSKY_BACKEND_EXE` → 安装目录 `resources/backend/sky-backend.exe` → 开发仓库的顺序查找后端。
- 安装/卸载、纯净环境启动、Unicode 路径、后端缺失降级等验证记录见 `reports/refactor/task-09-report.md`，
  发布说明见 `reports/refactor/release-notes-0.5.3.md`；GitHub 发布页 https://github.com/GrushTom/mcSkyOverlayMaker/releases 。

## 常见问题

**Q1：3D 预览黑屏 / 白屏怎么办？**

- QtWebEngine 需要可用的显卡与 WebGL 支持。先更新显卡驱动；远程桌面、部分虚拟机、无 GPU 的服务器环境可能无法渲染。
- 确认 `assets/preview/` 下的 `preview.html`、`preview.js`、`preview.css`、`three.min.js` 都存在（打包后位于程序目录内，onedir 模式下通常是 `_internal\assets\preview`）。
- 如果是打包版本，确认整个 `dist\MCSkyPackTool` 目录完整，不是只拷了 exe。
- 仍无法解决时，可先用「导出天空 PNG / 六面图」检查转换结果，3D 预览与转换逻辑是相互独立的。

**Q2：图片方向不对、上下颠倒或整体转了 90°？**

- Minecraft 坐标系为 +X 东、+Z 南、+Y 上；OptiFine 天空的正面是南面。
- 全景图的图像宽度对应 360° 经度，图像顶部对应天顶、底部对应天底；若图片中心经线不是南方，整体就会偏转。
- 上下颠倒通常是图片的天顶/天底方向相反，在图像编辑器中垂直翻转后重新导入即可。
- 如果导入的是六面 cubemap，请核对它是否符合上文「六面布局说明」的顺序。

**Q3：导入后被识别成「普通图片」，没有自动转换？**

- 识别依据是宽高比：只有接近 2:1 或 3:2 的图片才会被自动判定；裁切过、带黑边、比例异常的图片都会被当作普通图片。
- 这是刻意设计：普通图片不能直接假定为完整 360° 天空。请在界面中手动选择正确的图片类型后再转换。

**Q4：生成的 ZIP 导入游戏后不生效？**

- 确认安装了 **OptiFine**，并且在「视频设置 → 质量 → 自定义天空」中已开启；原版客户端不支持 Custom Sky。
- 确认资源包在「选项 → 资源包」中已启用并置顶。
- 确认游戏版本与 `pack_format` 对应（见上文对照表）；版本不符时游戏会提示资源包不兼容。
- 检查 ZIP 的顶层直接是 `pack.mcmeta` 与 `assets/`，而不是多套了一层同名文件夹。

**Q5：生成时卡顿或提示内存不足？**

- 2048 的单面分辨率会生成 6144×4096 的天空总图，内存占用与耗时都明显上升。
- 建议先用 1024 调试效果，确认无误后再用更高分辨率导出；生成期间避免同时运行大型程序。

**Q6：运行 `build_exe.ps1` 报「未安装 PyInstaller」或打包失败？**

- 先安装开发依赖：`pip install -r requirements-dev.txt`。
- 确认当前 PowerShell 使用的是项目 `.venv`（脚本会优先使用 `.venv\Scripts\python.exe`）。
- 打包日志中若提示缺少 Qt 模块或资源文件，请检查 `mcsky.spec` 的 `hiddenimports` / `datas` 是否与当前目录结构一致。

## 许可证

本项目基于 **MIT License** 开源：

```text
MIT License

Copyright (c) 2025 <作者占位，发布前替换>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

> Minecraft 是 Mojang Studios 的商标，本项目与 Mojang / OptiFine 官方无隶属关系。

## 致谢

- [three.js](https://threejs.org/) —— 3D 天空预览渲染（仓库内 `assets/preview/three.min.js` 为随包副本）。
- [OptiFine](https://optifine.net/) —— Custom Sky 规范与实现参考，没有它就没有自定义天空这一玩法。
- [PySide6 / Qt](https://doc.qt.io/qtforpython/) —— 桌面 GUI 与 Qt WebEngine 预览容器。
- [Pillow](https://python-pillow.org/)、[NumPy](https://numpy.org/) —— 图片解码、重采样与投影计算。
- 以及 Minecraft 社区中公开讨论天空盒布局与坐标系的各位作者。
