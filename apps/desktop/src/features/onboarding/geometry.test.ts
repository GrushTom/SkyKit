import { describe, expect, it } from "vitest";

import { clamp, computeTourLayout, expandRect } from "./geometry";

const VIEWPORT = { width: 1280, height: 800 };
const TOOLTIP = { width: 336, height: 180 };

describe("expandRect", () => {
  it("pads the rect on every side", () => {
    expect(expandRect({ x: 100, y: 100, width: 200, height: 80 }, 8, VIEWPORT)).toEqual({
      x: 92,
      y: 92,
      width: 216,
      height: 96,
    });
  });

  it("clamps the padded rect to the viewport", () => {
    const rect = expandRect({ x: 2, y: 2, width: 1276, height: 796 }, 8, VIEWPORT);
    expect(rect).toEqual({ x: 0, y: 0, width: 1280, height: 800 });
  });
});

describe("computeTourLayout", () => {
  it("centers the tooltip without a spotlight for center steps", () => {
    const layout = computeTourLayout(null, TOOLTIP, VIEWPORT, "center");
    expect(layout.spotlight).toBeNull();
    expect(layout.arrow).toBeNull();
    expect(layout.side).toBeNull();
    expect(layout.tooltip).toEqual({ x: 472, y: 310 });
  });

  it("centers the tooltip when the target is missing", () => {
    const layout = computeTourLayout(null, TOOLTIP, VIEWPORT, "auto");
    expect(layout.spotlight).toBeNull();
    expect(layout.tooltip.x).toBeCloseTo((VIEWPORT.width - TOOLTIP.width) / 2);
  });

  it("places the tooltip below the spotlight when there is room", () => {
    const target = { x: 600, y: 96, width: 200, height: 40 };
    const layout = computeTourLayout(target, TOOLTIP, VIEWPORT, "auto");
    expect(layout.side).toBe("bottom");
    expect(layout.spotlight).toEqual({ x: 592, y: 88, width: 216, height: 56 });
    // gap = 12
    expect(layout.tooltip.y).toBe(88 + 56 + 12);
    expect(layout.arrow?.side).toBe("bottom");
  });

  it("flips above the target when there is no room below", () => {
    const target = { x: 600, y: 720, width: 200, height: 40 };
    const layout = computeTourLayout(target, TOOLTIP, VIEWPORT, "auto");
    expect(layout.side).toBe("top");
    expect(layout.tooltip.y).toBe(712 - 12 - TOOLTIP.height);
  });

  it("keeps the tooltip inside the viewport margins", () => {
    const target = { x: 0, y: 0, width: 40, height: 40 };
    const layout = computeTourLayout(target, TOOLTIP, VIEWPORT, "auto");
    expect(layout.tooltip.x).toBeGreaterThanOrEqual(12);
    expect(layout.tooltip.y).toBeGreaterThanOrEqual(12);
    expect(layout.tooltip.x + TOOLTIP.width).toBeLessThanOrEqual(VIEWPORT.width - 12);
  });

  it("keeps the arrow offset away from the rounded corners", () => {
    const target = { x: 0, y: 96, width: 80, height: 40 };
    const layout = computeTourLayout(target, TOOLTIP, VIEWPORT, "auto");
    expect(layout.arrow).not.toBeNull();
    expect(layout.arrow?.offset).toBeGreaterThanOrEqual(18);
    expect(layout.arrow?.offset).toBeLessThanOrEqual(TOOLTIP.width - 18);
  });

  it("ignores a zero-sized target and falls back to centered", () => {
    const layout = computeTourLayout({ x: 10, y: 10, width: 0, height: 0 }, TOOLTIP, VIEWPORT);
    expect(layout.spotlight).toBeNull();
  });
});

describe("clamp", () => {
  it("returns the min when the range is inverted", () => {
    expect(clamp(50, 10, 5)).toBe(10);
  });
});
