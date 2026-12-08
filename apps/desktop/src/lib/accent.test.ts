import { describe, expect, it } from "vitest";

import {
  DEFAULT_ACCENT,
  deriveAccentTokens,
  normalizeHexColor,
} from "./accent";

describe("accent theme utilities", () => {
  it("normalizes 3-digit and 6-digit hex strings", () => {
    expect(normalizeHexColor("#3b82f6")).toBe("#3B82F6");
    expect(normalizeHexColor("0f8")).toBe("#00FF88");
    expect(normalizeHexColor("  #abc ")).toBe("#AABBCC");
    expect(normalizeHexColor("not-a-color")).toBeNull();
    expect(normalizeHexColor("#12345")).toBeNull();
  });

  it("derives readable high-contrast foreground for light and dark accents", () => {
    const darkBlue = deriveAccentTokens("#1D4ED8", "dark");
    expect(darkBlue.primaryForeground).toBe("#FFFFFF");
    expect(darkBlue.ring).toBe(darkBlue.primary);

    const brightYellow = deriveAccentTokens("#FDE047", "dark");
    expect(brightYellow.primaryForeground).toBe("#111827");
  });

  it("darkens ultra-bright accents in light theme for legibility", () => {
    const inLight = deriveAccentTokens("#FFFF80", "light");
    expect(inLight.primary).not.toBe("#FFFF80");
    expect(inLight.primarySoft).toContain("rgba(");
  });

  it("falls back to DEFAULT_ACCENT on invalid hex input", () => {
    const tokens = deriveAccentTokens("invalid", "dark");
    expect(tokens.primary).toBe(DEFAULT_ACCENT);
  });
});
