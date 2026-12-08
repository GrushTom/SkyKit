import { beforeEach, describe, expect, it } from "vitest";

import { useDockStore } from "./dock-store";

describe("useDockStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDockStore.getState().resetDockLayout();
  });

  it("starts with expected left/right default layout", () => {
    const { cards } = useDockStore.getState();
    expect(cards.import.zone).toBe("left");
    expect(cards["image-settings"].zone).toBe("left");
    expect(cards.sky.zone).toBe("right");
    expect(cards.seam.collapsed).toBe(true);
    expect(cards.export.zone).toBe("right");
  });

  it("toggles collapse state", () => {
    useDockStore.getState().toggleCollapse("import");
    expect(useDockStore.getState().cards.import.collapsed).toBe(true);
    useDockStore.getState().toggleCollapse("import");
    expect(useDockStore.getState().cards.import.collapsed).toBe(false);
  });

  it("floats a card and docks it back to its previous zone", () => {
    useDockStore.getState().floatCard("sky", { x: 240, y: 120, width: 340, height: 300 });
    const floated = useDockStore.getState().cards.sky;
    expect(floated.zone).toBe("floating");
    expect(floated.lastDockedZone).toBe("right");
    expect(floated.floatingRect).toEqual({ x: 240, y: 120, width: 340, height: 300 });

    useDockStore.getState().dockCard("sky");
    expect(useDockStore.getState().cards.sky.zone).toBe("right");
  });

  it("supports cross-dock movement and insertion order", () => {
    useDockStore.getState().dockCard("sky", "left", "import");
    const { cards } = useDockStore.getState();
    expect(cards.sky.zone).toBe("left");
    expect(cards.sky.order).toBe(0);
    expect(cards.import.order).toBe(1);
  });

  it("moves, resizes, brings floating cards to front, and resets layout", () => {
    useDockStore.getState().floatCard("import");
    useDockStore.getState().moveFloatingCard("import", 180, 90);
    useDockStore.getState().resizeFloatingCard("import", 100, 100); // clamped to 240x180
    const beforeZ = useDockStore.getState().cards.import.zIndex;
    useDockStore.getState().bringToFront("import");

    const updated = useDockStore.getState().cards.import;
    expect(updated.floatingRect.x).toBe(180);
    expect(updated.floatingRect.y).toBe(90);
    expect(updated.floatingRect.width).toBe(240);
    expect(updated.floatingRect.height).toBe(180);
    expect(updated.zIndex).toBeGreaterThan(beforeZ);

    useDockStore.getState().resetDockLayout();
    expect(useDockStore.getState().cards.import.zone).toBe("left");
  });
});
