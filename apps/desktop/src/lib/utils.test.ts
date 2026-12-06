import { describe, expect, it } from "vitest";

import { cn } from "./utils";

describe("cn", () => {
  it("拼接普通类名", () => {
    expect(cn("a", "b")).toBe("a b");
  });

  it("忽略假值", () => {
    expect(cn("a", false, null, undefined, "", "b")).toBe("a b");
  });

  it("用 tailwind-merge 解决冲突（后出现的优先）", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("支持条件对象", () => {
    expect(cn("base", { active: true, hidden: false })).toBe("base active");
  });
});
