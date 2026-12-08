/** 新手引导的静态数据类型（与 UI 组件解耦，便于单测与文档引用）。 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 气泡相对高亮区域的偏好方位；auto 由可用空间决定，center 表示不挖孔 */
export type TourPlacement = "auto" | "top" | "bottom" | "left" | "right" | "center";

export type TourSide = "top" | "bottom" | "left" | "right";

export interface TourStep {
  /** 稳定 id，用于埋点与 e2e 断言 */
  id: string;
  /** 气泡标题（12px / 600） */
  title: string;
  /** 讲解正文（12px / 400，1~3 句） */
  body: string;
  /**
   * 目标元素选择器，按顺序取第一个可见元素。
   * 全部缺失（例如用户把卡片浮出或隐藏了面板）时该步自动退化为居中讲解，不中断教程。
   */
  targets?: string[];
  placement?: TourPlacement;
}

export type TourStatus = "pending" | "done";
