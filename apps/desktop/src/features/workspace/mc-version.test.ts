import { describe, expect, it } from "vitest";

import { MC_VERSIONS, packFormatLabelFor } from "./types";

describe("Minecraft 版本与资源包格式", () => {
  it("最新版本是 26.3（资源包格式 97.1）并排在最前", () => {
    const first = MC_VERSIONS[0];
    expect(first?.version).toBe("26.3");
    expect(first?.packFormat).toBe(97);
    expect(first?.packFormatMinor).toBe(1);
    expect(packFormatLabelFor("26.3")).toBe("97.1");
  });

  it("覆盖到 1.21.4 之后的每个正式版，且旧版本不带次版本", () => {
    const versions = MC_VERSIONS.map((item) => item.version);
    expect(versions).toContain("1.21.4");
    expect(versions.slice(0, 11)).toEqual([
      "26.3",
      "26.2",
      "26.1.2",
      "26.1.1",
      "26.1",
      "1.21.11",
      "1.21.10",
      "1.21.9",
      "1.21.8",
      "1.21.7",
      "1.21.6",
    ]);
    expect(packFormatLabelFor("1.21.4")).toBe("46");
    expect(MC_VERSIONS.filter((item) => item.packFormatMinor).map((item) => item.version)).toEqual([
      "26.3",
    ]);
  });

  it("每个版本都能渲染出格式标签", () => {
    const labels = MC_VERSIONS.map((item) => packFormatLabelFor(item.version));
    expect(labels).toContain("75");
    expect(labels).toContain("84");
    expect(labels).toContain("97.1");
    expect(labels.every((label) => label.length > 0)).toBe(true);
  });
});
