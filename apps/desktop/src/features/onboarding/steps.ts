import type { TourStep } from "./types";

/**
 * 引导内容版本。
 * 仅当讲解结构发生不兼容变化时才需要 bump；普通文案微调不要 bump，
 * 否则老用户完成过的教程会被强制重播（规范：首次打开讲解一次即可）。
 */
export const TOUR_VERSION = 1;

/** localStorage 键：{ status: "done", version } */
export const TOUR_STORAGE_KEY = "skykit-onboarding-v1";

/** 卡片都同时存在停靠态与浮出态两种 DOM，选择器按顺序取第一个可见元素 */
const cardTarget = (id: string): string[] => [
  `[data-dock-card="${id}"]`,
  `[data-floating-card="${id}"]`,
];

/**
 * 新手引导步骤（功能区讲解顺序 = 用户实际操作顺序）。
 *
 * 目标选择器约定（由各组件写入 `data-tour` / `data-dock-card` / `data-floating-card`）：
 * - `[data-tour="titlebar"]` 无边框标题栏
 * - `[data-tour="toolbar"]` 工作流工具栏
 * - `[data-tour="viewport"]` 中央预览卡片
 * - `[data-tour="statusbar"]` 底部状态栏
 * - `[data-dock-zone="left"|"right"]` 左右停靠槽
 * - `[data-dock-card="id"]` / `[data-floating-card="id"]` 功能卡片
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "欢迎使用 SkyKit",
    body: "SkyKit 把一张天空图片转换成 OptiFine 天空贴图，并打包成可直接放进 resourcepacks 的资源包。接下来按顺序认识界面的每个功能区，随时点右上角「跳过」直接进入下一处。",
    placement: "center",
  },
  {
    id: "titlebar",
    title: "标题栏与窗口控制",
    body: "左侧是 SkyKit 品牌与版本号、项目库入口、保存与当前项目（含「未保存」提示）和「重置布局」；右侧是检查更新、外链、主题色板、明暗切换，以及自绘的最小化 / 最大化 / 关闭三键。",
    targets: ['[data-tour="titlebar"]'],
    placement: "bottom",
  },
  {
    id: "project-library",
    title: "项目库",
    body: "点「项目库」回到启动首页，可新建、打开、复制、删除项目或从回收站恢复，也能切换新项目的默认保存目录。项目素材会复制到各自的项目文件夹；新建时只支持 2:1 全景天空与 3:2 六面贴图。",
    targets: ['[data-tour="project-library"]'],
    placement: "bottom",
  },
  {
    id: "save-project",
    title: "保存与自动保存",
    body: "点「保存」或按 Ctrl+S 把当前工作区保存为本地项目；标题栏会显示当前项目名，有未保存改动时出现「未保存」徽标，关闭窗口前也会先询问。项目首次保存后，后续图层与参数修改会自动静默保存。",
    targets: ['[data-tour="save-project"]'],
    placement: "bottom",
  },
  {
    id: "update-check",
    title: "软件内检查更新",
    body: "右上角刷新图标打开更新对话框：默认手动检查，只有点「检查更新」才访问 GitHub，也可以切换为自动检查。发现新版本时可查看 Release 说明，下载并安装后重启。",
    targets: ['[data-tour="update-check"]'],
    placement: "bottom",
  },
  {
    id: "toolbar",
    title: "工作流工具栏",
    body: "导出流程是：导入图片（或随机出图 / 换色）→ 调整图片 → 转换预览 → 生成材质包。最右侧按钮控制左右停靠槽的显隐、重置卡片布局，以及「?」随时重看本引导。",
    targets: ['[data-tour="toolbar"]'],
    placement: "bottom",
  },
  {
    id: "card-import",
    title: "导入与图片",
    body: "点击「选择图片」，或把 PNG / JPG / WebP 直接拖进窗口任意位置。导入后会显示缩略图，并给出尺寸、比例、格式与识别置信度。",
    targets: cardTarget("import"),
    placement: "auto",
  },
  {
    id: "random-image",
    title: "随机出图",
    body: "手上没有合适的天空图？点「随机出图」，可按类型（风景 / 电脑横图 / 动漫 / AI 绘画 / 竖图 / 白底素材 / 不限）从公开图源取图。不满意点「换一张」，满意点「就这张」，图片会走一遍导入流程，之后照常转换与打包。",
    targets: ['[data-tour="random-image"]'],
    placement: "bottom",
  },
  {
    id: "recolor-image",
    title: "天空换色",
    body: "导入图片后点「换色」，选预设（黄昏、极光、樱花……）或自选颜色，只重算色相、保留亮度，云层明暗不变。结果先在对话框内预览，点「确定」才应用到工作图；当前有图层或修改时会先确认重置画布，「还原原色」可回到换色前。",
    targets: ['[data-tour="recolor-image"]'],
    placement: "bottom",
  },
  {
    id: "card-image-settings",
    title: "图片设置",
    body: "先确认图片类型（自动检测 / 全景 / 立方体贴图），再选单面分辨率。卡片底部会实时算出六面拼起来的总图尺寸，类型选错会导致转换失败。",
    targets: cardTarget("image-settings"),
    placement: "auto",
  },
  {
    id: "layers",
    title: "图层与历史记录",
    body: "支持 2:1 全景图与生成后的 3:2 六面图整图：点「添加图片」叠加透明 PNG，或点「添加文字」创建文字图层，可用本地字体、字号、颜色、粗斜体、对齐与描边 / 投影 / 发光等文字特效。切到预览区「图层」视图拖动、缩放、旋转，步骤会进入「历史记录」可回溯；点「确定」才合成并刷新天空。",
    targets: [...cardTarget("layers"), "[data-tour=\"layer-view\"]"],
    placement: "auto",
  },
  {
    id: "viewport",
    title: "3D / 2D 预览区",
    body: "「3D 实时预览」可以拖拽旋转、滚轮缩放查看天空球；「2D 贴图」查看实际生成的贴图拼版。把任意卡片拖到这块区域，松手即可浮出为独立悬浮窗。",
    targets: ['[data-tour="viewport"]'],
    placement: "auto",
  },
  {
    id: "card-sky",
    title: "天空参数",
    body: "混合模式决定叠加方式；「跟随太阳旋转」对应 OptiFine 的 rotate 属性；昼夜淡入淡出需要四段时间合计正好 24 小时，否则游戏里天空不会显示。",
    targets: cardTarget("sky"),
    placement: "auto",
  },
  {
    id: "card-seam",
    title: "接缝诊断",
    body: "转换完成后这里会给出六面拼接的接缝评分与最差边，用来判断天空图是否适合做成 cube map。点「Tips」可打开接缝提示词（中文 / English / 负面提示词 / 偏移修复），一键复制给图像模型重新生成首尾环绕的天空。",
    targets: cardTarget("seam"),
    placement: "auto",
  },
  {
    id: "card-pack",
    title: "资源包配置",
    body: "填写资源包名称，选 Minecraft 版本（它决定 pack_format），再指定输出目录，并按需勾选打包内容：仅生成 ZIP、导出六面独立 PNG、保留 cubemap 目录等。",
    targets: cardTarget("pack"),
    placement: "auto",
  },
  {
    id: "card-export",
    title: "导出与 CTS",
    body: "这里选择输出目标：OptiFine 资源包，或给光影用的 CTS 六面图。转换与打包过程中的进度、成功提示和错误原因都会就地显示。",
    targets: cardTarget("export"),
    placement: "auto",
  },
  {
    id: "dock-drag",
    title: "卡片可拖动 / 可浮出",
    body: "拖动卡片头可在栏内换序、跨栏停靠，拖到另一张卡片上会合并成选项卡组。「↗」把卡片浮出成悬浮窗，浮动卡片右上角的「归位」可以放回侧栏。",
    targets: ['[data-tour="dock-left"]', '[data-dock-card="import"]'],
    placement: "auto",
  },
  {
    id: "statusbar",
    title: "状态栏",
    body: "左侧是转换引擎的连接状态，中间是当前任务进度与提示，右侧标明处理方式：所有图片都在本机完成转换，不会上传。",
    targets: ['[data-tour="statusbar"]'],
    placement: "top",
  },
  {
    id: "finish",
    title: "准备就绪",
    body: "教程结束。之后想重看，点工具栏最右侧的「?」即可重新播放；拖入一张天空图片开始创作吧。",
    placement: "center",
  },
];
