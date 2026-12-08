import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { computeTourLayout } from "./geometry";
import { currentStep, useOnboardingStore } from "./store";
import { TOUR_STEPS } from "./steps";
import type { Rect, TourStep } from "./types";

/** 气泡标准宽度（桌面高密度：336px 能放 2~3 行中文说明） */
const TOOLTIP_WIDTH = 336;
const TOOLTIP_MIN_WIDTH = 248;
const VIEWPORT_MARGIN = 12;

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none") return false;
  return Number.parseFloat(style.opacity || "1") > 0.05;
}

/**
 * 解析本步目标：按选择器顺序取第一个真正可见的元素。
 * 卡片被浮出 / 面板被隐藏 / 窗口过窄时都可能找不到目标，此时返回 null 让气泡居中。
 */
function resolveTarget(selectors?: string[]): HTMLElement | null {
  if (!selectors || selectors.length === 0) return null;
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement && isVisible(el)) return el;
  }
  return null;
}

function toRect(rect: DOMRect): Rect {
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

/** 测量目标并把不在视口内的目标滚动到可见位置 */
function measureTargetRect(step: TourStep): Rect | null {
  const el = resolveTarget(step.targets);
  if (!el) return null;
  const first = el.getBoundingClientRect();
  const outOfView =
    first.top < 0 ||
    first.bottom > window.innerHeight ||
    first.left < 0 ||
    first.right > window.innerWidth;
  if (outOfView) {
    el.scrollIntoView({ block: "center", inline: "nearest" });
  }
  return toRect(el.getBoundingClientRect());
}

/**
 * 新手引导浮层：遮罩挖孔高亮 + 定位气泡，逐块讲解功能区。
 *
 * 行为约定（见 docs/SKYKIT_UI_SPEC.md.md 第 8 节）：
 * - 右上角「跳过」直接进入下一处功能区，最后一处不再显示；
 * - 「上一步 / 下一步 / 完成」为线性导航，Esc 直接结束；
 * - 结束后写入 localStorage，之后不再自动播放，点工具栏「?」可重播。
 */
export function TourOverlay(): React.JSX.Element | null {
  const active = useOnboardingStore((state) => state.active);
  const index = useOnboardingStore((state) => state.index);
  const next = useOnboardingStore((state) => state.next);
  const prev = useOnboardingStore((state) => state.prev);
  const finish = useOnboardingStore((state) => state.finish);

  const step = currentStep(index);
  const total = TOUR_STEPS.length;
  const stepKey = `${String(index)}:${step.id}`;

  const tooltipRef = React.useRef<HTMLDivElement | null>(null);
  const primaryRef = React.useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);

  const [targetRect, setTargetRect] = React.useState<Rect | null>(null);
  const [tooltipSize, setTooltipSize] = React.useState({ width: TOOLTIP_WIDTH, height: 200 });
  const [viewport, setViewport] = React.useState(() => ({
    width: typeof window === "undefined" ? 1280 : window.innerWidth,
    height: typeof window === "undefined" ? 800 : window.innerHeight,
  }));
  const [readyKey, setReadyKey] = React.useState<string | null>(null);

  // 步骤切换：下一帧测量目标与气泡，然后解除隐藏并聚焦主按钮
  React.useLayoutEffect(() => {
    if (!active) return undefined;
    const raf = window.requestAnimationFrame(() => {
      setTargetRect(measureTargetRect(step));
      const el = tooltipRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        setTooltipSize({
          width: Math.max(TOOLTIP_MIN_WIDTH, rect.width),
          height: Math.max(120, rect.height),
        });
      }
      setReadyKey(stepKey);
      primaryRef.current?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [active, step, stepKey]);

  // 窗口尺寸变化、容器滚动、目标自身尺寸变化时跟随重算
  React.useEffect(() => {
    if (!active) return undefined;

    let frame = 0;
    const schedule = (): void => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setViewport({ width: window.innerWidth, height: window.innerHeight });
        setTargetRect(measureTargetRect(step));
      });
    };

    const el = resolveTarget(step.targets);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (observer && el) observer.observe(el);

    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [active, step]);

  // 键盘：Esc 结束、← → / Enter 顺序切换
  React.useEffect(() => {
    if (!active) return undefined;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      } else if (event.key === "ArrowRight" || event.key === "Enter") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        prev();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [active, finish, next, prev]);

  // 结束引导后把焦点还给打开前的元素
  React.useEffect(() => {
    if (active) {
      if (!restoreFocusRef.current && document.activeElement instanceof HTMLElement) {
        restoreFocusRef.current = document.activeElement;
      }
      return;
    }
    const el = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (el?.isConnected) el.focus({ preventScroll: true });
  }, [active]);

  const layout = React.useMemo(
    () => computeTourLayout(targetRect, tooltipSize, viewport, step.placement ?? "auto"),
    [targetRect, tooltipSize, viewport, step.placement],
  );

  if (!active) return null;

  const isFirst = index === 0;
  const isLast = index === total - 1;
  const ready = readyKey === stepKey;
  const titleId = "skykit-tour-title";
  const bodyId = "skykit-tour-body";
  const width = Math.min(
    TOOLTIP_WIDTH,
    Math.max(TOOLTIP_MIN_WIDTH, viewport.width - VIEWPORT_MARGIN * 2),
  );
  const progressText = String(Math.round(((index + 1) / total) * 100));
  const spotlight = ready ? layout.spotlight : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000]"
      data-tour-overlay=""
      data-tour-step={step.id}
      onMouseDown={(event) => {
        // 遮罩期间不允许操作背后的界面，避免讲解时误改参数
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {spotlight ? (
        <div
          aria-hidden="true"
          style={{
            left: spotlight.x,
            top: spotlight.y,
            width: spotlight.width,
            height: spotlight.height,
            // 用超大阴影铺满视口、中间留出“挖孔”，比 SVG 遮罩更轻且随窗口自适应
            boxShadow: "0 0 0 9999px var(--overlay)",
          }}
          className={cn(
            "pointer-events-none absolute rounded-lg border border-primary ring-2 ring-primary/40",
            "transition-[left,top,width,height] duration-150 ease-[var(--ease-standard)]",
          )}
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ backgroundColor: "var(--overlay)" }}
        />
      )}

      <div
        ref={tooltipRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-tour-tooltip=""
        style={{
          left: layout.tooltip.x,
          top: layout.tooltip.y,
          width,
          opacity: ready ? 1 : 0,
        }}
        className={cn(
          "absolute flex flex-col overflow-hidden rounded-lg border border-border-strong bg-popover text-popover-foreground shadow-floating",
          "transition-[left,top,opacity] duration-150 ease-[var(--ease-standard)]",
        )}
      >
        {/* 顶部进度条：随步骤推进，13 步也不拥挤 */}
        <div aria-hidden="true" className="h-0.5 w-full bg-border">
          <div
            className="h-full bg-primary transition-[width] duration-200 ease-[var(--ease-standard)]"
            style={{ width: `${progressText}%` }}
          />
        </div>

        <div className="flex items-start justify-between gap-2 px-3 pt-2.5">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {`${String(index + 1)}/${String(total)}`}
            </span>
            <h2 id={titleId} className="truncate text-xs font-semibold text-foreground">
              {step.title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {!isLast ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-5.5 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                onClick={next}
              >
                跳过
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              aria-label="结束新手引导"
              className="size-5.5 text-muted-foreground hover:text-foreground"
              onClick={finish}
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <p
          id={bodyId}
          className="px-3 pt-1.5 pb-2.5 text-xs leading-relaxed text-muted-foreground"
        >
          {step.body}
        </p>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-card-header px-2 py-1.5">
          <span className="pl-1 text-[10px] text-muted-foreground/80">
            ← → 切换 · Esc 结束
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px]"
              disabled={isFirst}
              onClick={prev}
            >
              <ArrowLeft className="size-3" aria-hidden="true" />
              上一步
            </Button>
            <Button
              ref={primaryRef}
              variant="default"
              size="sm"
              className="h-6 px-2.5 text-[11px]"
              onClick={next}
            >
              {isLast ? (
                <>
                  完成
                  <Check className="size-3" aria-hidden="true" />
                </>
              ) : (
                <>
                  下一步
                  <ArrowRight className="size-3" aria-hidden="true" />
                </>
              )}
            </Button>
          </div>
        </div>

        {/* 指向高亮区域的箭头；居中讲解态不渲染 */}
        {layout.arrow ? (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute size-2 rotate-45 border border-border-strong bg-popover",
              layout.arrow.side === "bottom" && "-top-1 border-r-0 border-b-0",
              layout.arrow.side === "top" && "-bottom-1 border-t-0 border-l-0",
              layout.arrow.side === "right" && "-left-1 border-t-0 border-r-0",
              layout.arrow.side === "left" && "-right-1 border-b-0 border-l-0",
            )}
            style={
              layout.arrow.side === "top" || layout.arrow.side === "bottom"
                ? { left: layout.arrow.offset, transform: "translateX(-50%) rotate(45deg)" }
                : { top: layout.arrow.offset, transform: "translateY(-50%) rotate(45deg)" }
            }
          />
        ) : null}
      </div>

      <span className="sr-only" aria-live="polite">
        {`第 ${String(index + 1)} 步，共 ${String(total)} 步：${step.title}`}
      </span>
    </div>,
    document.body,
  );
}
