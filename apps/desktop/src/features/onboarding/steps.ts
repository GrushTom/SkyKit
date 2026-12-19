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
    body: "左侧是 SkyKit 品牌与版本号，「重置布局」可一键恢复所有卡片的默认停靠位置。右侧依次是外链、主题色板、明暗切换，以及自绘的最小化 / 最大化 / 关闭三键。",
    targets: ['[data-tour="titlebar"]'],
    placement: "bottom",
  },
  {
    id: "toolbar",
    title: "工作流工具栏",
    body: "四个动作按顺序走完一次导出：导入图片 → 调整图片 → 转换预览 → 生成材质包。最右侧两个按钮控制左右停靠槽的显隐，还有一个「?」可以随时重看本引导。",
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
    body: "手上没有合适的天空图？点「随机出图」，SkyKit 会从 4 个公开图源随机取一张横图。不满意就点「换一张」，满意就点「就这张」，图片会直接走一遍导入流程，之后照常转换与打包。",
    targets: ['[data-tour="random-image"]'],
    placement: "bottom",
  },
  {
    id: "recolor-image",
    title: "天空换色",
    body: "导入图片后点「换色」，选一个预设（黄昏、极光、樱花……）或自己取色。换色只重算色相、保留亮度，云层明暗不变；结果实时显示在 3D / 2D 预览里，不满意可「还原原色」。",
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
    body: "针对 2:1 全景图，可在「图层」卡片添加透明 PNG 图层，再切到预览区「图层」视图拖动、四角缩放、顶部旋转。每次操作都会记入「历史记录」，可随时回溯；满意后点「确定」才会合成并重新生成天空。",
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
    body: "转换完成后这里会给出六面拼接的接缝评分与最差边，用来判断天空图是否适合做成 cube map。默认折叠，点标题栏即可展开。",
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
