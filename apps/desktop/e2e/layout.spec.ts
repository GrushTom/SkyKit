import { expect, gotoWorkspace, test } from "./fixtures";

/**
 * 布局与面板显隐的持久化（不依赖 Tauri 命令，浏览器模式下即可验证）。
 */
test("布局与面板显隐在刷新后保持", async ({ page }) => {
  await gotoWorkspace(page);

  await page.evaluate(async () => {
    const module = (await import("/src/features/workspace/store.ts")) as {
      useWorkspaceStore: {
        getState: () => {
          setLayout: (layout: { left: number; center: number; right: number }) => void;
          togglePanel: (panel: "left" | "center" | "right") => void;
        };
      };
    };

    const store = module.useWorkspaceStore.getState();
    store.setLayout({ left: 30, center: 45, right: 25 });
    store.togglePanel("right");
  });

  await page.reload();

  const persisted = await page.evaluate(async () => {
    const module = (await import("/src/features/workspace/store.ts")) as {
      useWorkspaceStore: {
        getState: () => {
          layout: { left: number; center: number; right: number };
          visible: { left: boolean; center: boolean; right: boolean };
        };
      };
    };
    const state = module.useWorkspaceStore.getState();
    return { layout: state.layout, visible: state.visible };
  });

  expect(persisted.layout).toEqual({ left: 30, center: 45, right: 25 });
  expect(persisted.visible.right).toBe(false);
  expect(persisted.visible.left).toBe(true);
});
