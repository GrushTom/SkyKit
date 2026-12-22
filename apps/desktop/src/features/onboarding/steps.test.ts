import { describe, expect, it } from "vitest";

import { TOUR_STEPS } from "./steps";

describe("tour steps", () => {
  it("covers every current feature area in workflow order", () => {
    expect(TOUR_STEPS.map((step) => step.id)).toEqual([
      "welcome",
      "titlebar",
      "project-library",
      "save-project",
      "update-check",
      "toolbar",
      "card-import",
      "random-image",
      "recolor-image",
      "card-image-settings",
      "layers",
      "viewport",
      "card-sky",
      "card-seam",
      "card-pack",
      "card-export",
      "dock-drag",
      "statusbar",
      "finish",
    ]);
  });

  it("keeps ids unique and every highlighted step targetable", () => {
    const ids = TOUR_STEPS.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const step of TOUR_STEPS) {
      if (step.placement === "center") continue;
      expect(step.targets?.length ?? 0).toBeGreaterThan(0);
      expect(step.body.trim().length).toBeGreaterThan(0);
    }
  });

  it("explains current 0.5.8 and text-layer features", () => {
    const bodyOf = (id: string) => TOUR_STEPS.find((step) => step.id === id)?.body ?? "";
    expect(bodyOf("project-library")).toContain("项目库");
    expect(bodyOf("save-project")).toContain("自动");
    expect(bodyOf("update-check")).toContain("GitHub");
    expect(bodyOf("layers")).toContain("添加文字");
    expect(bodyOf("layers")).toContain("本地字体");
    expect(bodyOf("layers")).toContain("六面图整图");
    expect(bodyOf("card-seam")).toContain("Tips");
  });
});
