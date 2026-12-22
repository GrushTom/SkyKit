import { describe, expect, it } from "vitest";

import { SEAM_TIPS } from "./seam-tips";

describe("seam tips", () => {
  it("provides Chinese, English, negative and repair templates", () => {
    expect(SEAM_TIPS.map((tip) => tip.id)).toEqual([
      "prompt-zh",
      "prompt-en",
      "negative",
      "repair",
    ]);
    for (const tip of SEAM_TIPS) {
      expect(tip.title.length).toBeGreaterThan(0);
      expect(tip.description.length).toBeGreaterThan(0);
      expect(tip.text.trim().length).toBeGreaterThan(0);
    }
  });

  it("emphasizes wrap-around continuity instead of mirror symmetry", () => {
    const zh = SEAM_TIPS.find((tip) => tip.id === "prompt-zh");
    const en = SEAM_TIPS.find((tip) => tip.id === "prompt-en");
    expect(zh?.text).toContain("无缝环绕");
    expect(zh?.text).toContain("不要左右镜像对称");
    expect(en?.text.toLowerCase()).toContain("seamless wrap-around");
    expect(en?.text.toLowerCase()).toContain("do not use mirror symmetry");
  });
});
