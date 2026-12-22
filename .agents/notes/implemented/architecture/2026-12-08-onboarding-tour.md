# Agent Note: 新手引导（首次启动的分区高亮教程）

Status: implemented

## Problem

新用户第一次打开 SkyKit 时，面对的是一套自绘外壳 + 六张可拖拽卡片 + 3D 预览：动作顺序（导入 → 调整 → 预览 →
生成）与每张卡片的职责都没有可见说明，只能靠 README 或试错。用户要求“首次打开必须走一遍新手教程、逐块讲解
功能区、高亮当前讲解区域、右上角可跳过、讲完可再打开”，且明确“框架按我说的，细节自行完善”。

难点不在文案，而在**怎么在不侵入业务组件的前提下确定“讲哪块、高亮哪里”**：卡片可以折叠、可以跨栏搬移、
可以被 `↗` 拖成浮窗，DOM 位置与结构在运行时都会变。

## Decision

新增独立前端子系统 `apps/desktop/src/features/onboarding/`，用 **选择器驱动的步骤表 + 纯函数布局 + Portal 浮层**
实现，规则写进 [docs/SKYKIT_UI_SPEC.md.md](../../../../docs/SKYKIT_UI_SPEC.md.md) 第 7 节与
[docs/ALL_UI_SPEC.md.md](../../../../docs/ALL_UI_SPEC.md.md) 第 8 节：

- **步骤表** `steps.ts`：`TOUR_VERSION = 1`、存储键 `TOUR_STORAGE_KEY = "skykit-onboarding-v1"`，当前 19 步
  `TOUR_STEPS`（`welcome → titlebar → project-library → save-project → update-check → toolbar → card-import →
  random-image → recolor-image → card-image-settings → layers → viewport → card-sky → card-seam → card-pack →
  card-export → dock-drag → statusbar → finish`）。0.5.5–0.5.8 随新功能区逐步补齐随机出图、天空换色、图层、
  项目库、保存与软件内更新步骤，文字图层与接缝 Tips 写进对应图层/接缝步骤；旧用户升级后不强制重播。每步声明
  `targets?: string[]`（按顺序取第一个可见元素）与 `placement?: "auto" | "top" | "bottom" | "left" | "right" | "center"`；
  卡片目标统一走 `cardTarget(id)` → `['[data-dock-card="' + id + '"]', '[data-floating-card="' + id + '"]']`，
  因此卡片被浮出后仍能定位到浮窗本身。
- **锚点契约**：业务组件只加 `data-tour="..."`（`titlebar` / `toolbar` / `viewport` / `statusbar` / `dock-left` /
  `dock-right` / `tour-launcher`）或 `data-dock-card` / `data-floating-card`，不 import 任何引导代码；
  删除或改名锚点时步骤会自动退化为“居中讲解”，不会抛错。
- **布局纯函数** `geometry.ts`：`computeTourLayout(target, tooltip, viewport, preferred, { gap: 12, margin: 12,
  padding: 8 })` 返回 `{ spotlight, tooltip, side, arrow }`；挖孔 = 目标外扩 8px 并夹进视口，气泡优先放下方，
  放不下按 `top → bottom → right → left` 翻转，四面都塞不下时取空间最大的一侧；箭头内缩 `18px` 避开圆角；
  目标缺失或 `placement: "center"` 时返回居中布局。纯函数便于单测，视口 / 目标 / 气泡尺寸全部由调用方测量后传入。
- **浮层** `TourOverlay.tsx`：`createPortal` 到 `document.body`，层级 `z-[10000]`；**遮挡只用 `boxShadow: 0 0 0
  9999px var(--overlay)` 的超大阴影**而不是 SVG/四块遮罩，窗口尺寸变化时无需重算遮罩路径。气泡固定宽 336px
  （下限 248px），复用卡片 token（`bg-popover` / `border-border-strong` / `shadow-floating` / `--radius-lg`），
  顶部 2px 进度条 + `n/总步数` 等宽数字；右上「跳过」（跳到下一块，末步隐藏）与 X（结束），底部「上一步 / 下一步」，
  末步变「完成」。键盘 `Esc` 结束、`→`/`Enter` 前进、`←` 后退，`role="dialog" aria-modal="true"` + `aria-live`。
- **测量时机**：`useLayoutEffect` 里 `requestAnimationFrame` 内测量（目标 + 气泡），用 `readyKey = index:step.id`
  控制气泡 `opacity`，既避免在 effect 内同步 `setState`（`react-hooks/set-state-in-effect`），又保证首帧不出现
  未定位气泡的跳动；目标不在视口内先 `scrollIntoView({ block: "center" })`。窗口 resize、容器 scroll（capture）、
  目标 `ResizeObserver` 三个来源都会重算。
- **状态机** `store.ts`：`useOnboardingStore { active, index, start, next, prev, finish }`；`next` 在末步等价
  `finish`，`finish` 写 `{"status":"done","version":1}` 并复位；`shouldAutoStart()` 在 `status !== "done"` 时为真。
  `App.tsx` 挂载后 `setTimeout(startTour, 420)` 自动播放一次（等外壳布局稳定），工具栏最右 `?`
  （`aria-label="新手引导"`，`data-tour="tour-launcher"`）随时重播；该按钮替换了原来复用 `lastAction` 文案的
  `CircleHelp` 占位。
- **E2E 夹具**：`apps/desktop/e2e/fixtures.ts` 在页面脚本前写入“已完成”标记，供 `smoke/layout/webgl` 等既有用例
  跳过引导；`e2e/onboarding.spec.ts` 用原生 `@playwright/test`（不继承夹具）验证真实首次体验——自动播放、
  跳过前进、上一步回退、`Esc` 结束并落盘、刷新后不再播放、`?` 重播、连续下一步走到「完成」。

## Alternatives considered

- **引入 `driver.js` / `intro.js` / `react-joyride`**：开箱即用的高亮与定位，能省掉 geometry 与键盘处理。
  放弃是因为它们的遮罩/气泡样式是自带 CSS，需要覆盖成 SkyKit token 体系（深色/浅色/任意强调色三态都要跟），
  覆盖成本高于自写约 400 行；且本项目还需要“跳过 = 进入下一块”这种非标准文案，用库反而要改其内部状态机。
- **把教程写进各卡片组件（每张卡片自己弹提示）**：零锚点维护成本。放弃是因为顺序与遮罩必须全局唯一，
  散落各处的状态无法保证“同时只有一处高亮”，也无法做跨区块的顺序导航。
- **用坐标锚点（写死 `left/top`）**：实现最简单。放弃是因为卡片可折叠、可跨栏、可浮出，窗口可缩放，
  写死坐标在真实使用中必然错位。
- **遮罩用四块矩形或 SVG mask 挖孔**：语义最标准。放弃是因为窗口 resize 时需要维护四条边的几何；
  超大 `box-shadow` 只需定位一个矩形，其余交给浏览器。
- **首帧立即播放（不等 420ms）**：更快。放弃是因为首次渲染时卡片列宽度与视口尚未稳定，挖孔会先跳一次。
- **把这些锚点做成全局 Context / 注册表**：类型安全更强。放弃是因为 `data-tour` 属性已经足够、
  零运行时耦合，业务组件删掉锚点最多让某步退化为居中，不会崩。

## Consequences

- 收益：新增功能区只需在 `steps.ts` 加一步 + 在目标上加一个 `data-tour`，无需触碰浮层逻辑；布局算法有单测
  兜底（`geometry.test.ts` 覆盖居中、下方放置、空间不足翻转、视口夹紧、箭头内缩、零尺寸目标）。
- 收益：引导期间遮罩拦截背景点击（`onMouseDown` 阻止默认行为），讲解中不会误改参数；结束后归还焦点。
- 代价：新增第四个 UI 持久化键 `skykit-onboarding-v1`；`TOUR_VERSION` 变更目前只写进存储，**没有**实现
  “版本升级后重新播放”的判断（`readProgress` 仅校验 `status === "done"`），要重讲需改 `shouldAutoStart`。
- 代价：E2E 依赖锚点存在；`dock-left` / `dock-right` 这类锚点若被移除，对应用例仍会通过（只断言步骤 id），
  真正的高亮位置正确性目前靠人工截图核对。
- 代价：既有 e2e 用例全部改为从 `./fixtures` 导入，新增引导时“所有非引导用例必须预置 done”成为隐含约定。
- 验证：`pnpm --filter @skykit/desktop typecheck`、`lint`、`test:unit`（75 通过，其中引导 20 个）与
  `exec playwright test`（9 通过，含 3 个引导用例）；`pnpm --filter @skykit/desktop build` 通过。
- 已知问题（本轮未处理）：`apps/desktop/vitest.config.ts` 与 `src/test/setup.ts` 内的中文注释存在**既有乱码**
  （疑似历史上以 GBK 保存），与本次改动无关，未在本次修复中改写。
