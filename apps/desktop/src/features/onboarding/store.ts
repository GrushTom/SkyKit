import { create } from "zustand";

import { TOUR_STEPS, TOUR_STORAGE_KEY, TOUR_VERSION } from "./steps";
import type { TourStatus, TourStep } from "./types";

interface StoredProgress {
  status: TourStatus;
  version: number;
}

const PENDING: StoredProgress = { status: "pending", version: 0 };

/**
 * 读取引导完成状态。
 *
 * 任何异常（隐私模式禁用 localStorage、外部写入脏数据）都退化为「未完成」，
 * 保证教程不会因为存储问题而崩溃，也不会静默跳过。
 */
export function readProgress(): StoredProgress {
  if (typeof window === "undefined") return PENDING;
  try {
    const raw = window.localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return PENDING;
    const parsed = JSON.parse(raw) as Partial<StoredProgress> | null;
    if (!parsed || typeof parsed !== "object" || parsed.status !== "done") return PENDING;
    return {
      status: "done",
      version: typeof parsed.version === "number" ? parsed.version : TOUR_VERSION,
    };
  } catch {
    return PENDING;
  }
}

export function writeProgress(progress: StoredProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 存储不可用时忽略：本次会话仍然可以正常完成教程，下次启动会再讲一次
  }
}

/** 是否应该在启动时自动播放新手引导（仅首次打开为 true） */
export function shouldAutoStart(): boolean {
  return readProgress().status !== "done";
}

interface OnboardingState {
  /** 引导是否处于播放中 */
  active: boolean;
  /** 当前步骤下标 */
  index: number;
  /** 从第一步开始播放（首次启动与「?」按钮共用） */
  start: () => void;
  /** 前进一步；已在最后一步时视为完成 */
  next: () => void;
  /** 回退一步；已在第一步时保持不动 */
  prev: () => void;
  /** 结束引导：关闭浮层并记录「已完成」，之后不再自动播放 */
  finish: () => void;
}

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  active: false,
  index: 0,
  start: () => {
    set({ active: true, index: 0 });
  },
  next: () => {
    const { active, index } = get();
    if (!active) return;
    if (index >= TOUR_STEPS.length - 1) {
      get().finish();
      return;
    }
    set({ index: index + 1 });
  },
  prev: () => {
    const { active, index } = get();
    if (!active || index <= 0) return;
    set({ index: index - 1 });
  },
  finish: () => {
    writeProgress({ status: "done", version: TOUR_VERSION });
    set({ active: false, index: 0 });
  },
}));

/** 第一步恒存在；用它作为越界下标的安全回退，保持返回类型非空 */
const FALLBACK_STEP: TourStep = TOUR_STEPS[0] as TourStep;

/** 当前步数据（供组件与 e2e 断言使用，越界时回退到第一步） */
export function currentStep(index: number): TourStep {
  return TOUR_STEPS[index] ?? FALLBACK_STEP;
}
