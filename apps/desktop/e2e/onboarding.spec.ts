import { expect, test, type Page } from "@playwright/test";

/** 0.5.8 起项目库是启动页，需要先新建项目进入工作台才会触发首次引导。 */
async function enterWorkspace(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "新建项目", exact: true }).first().click();
  await page.getByRole("button", { name: "创建并进入" }).click();
}

/**
 * 新手引导端到端用例。
 *
 * 这里刻意不用 e2e/fixtures（它会预置「已完成」），以验证真正的首次启动体验。
 */
test.describe("新手引导", () => {
  // 每个用例使用全新的浏览器上下文，localStorage 天然为空 = 首次打开，
  // 不需要也不应该在 beforeEach 里清除（清空脚本会在 reload 时重跑）。

  test("首次启动自动播放，逐个功能区讲解并可跳过", async ({ page }) => {
    await enterWorkspace(page);

    const overlay = page.locator("[data-tour-overlay]");
    await expect(overlay).toBeVisible({ timeout: 10_000 });

    // 第一步是欢迎页，居中无挖孔
    await expect(overlay).toHaveAttribute("data-tour-step", "welcome");
    await expect(page.getByRole("dialog")).toContainText("欢迎使用 SkyKit");

    // 「跳过」进入下一处功能区讲解，而不是直接结束
    await page.getByRole("button", { name: "跳过" }).click();
    await expect(overlay).toHaveAttribute("data-tour-step", "titlebar");
    await expect(page.getByRole("dialog")).toContainText("标题栏");

    // 「下一步」按新顺序推进：项目库 → 保存 → 软件内更新 → 工具栏
    await page.getByRole("button", { name: "下一步" }).click();
    await expect(overlay).toHaveAttribute("data-tour-step", "project-library");
    await page.getByRole("button", { name: "下一步" }).click();
    await expect(overlay).toHaveAttribute("data-tour-step", "save-project");
    await page.getByRole("button", { name: "下一步" }).click();
    await expect(overlay).toHaveAttribute("data-tour-step", "update-check");
    await page.getByRole("button", { name: "下一步" }).click();
    await expect(overlay).toHaveAttribute("data-tour-step", "toolbar");

    // 上一步可以回退
    await page.getByRole("button", { name: "上一步" }).click();
    await expect(overlay).toHaveAttribute("data-tour-step", "update-check");
  });

  test("Esc 结束引导后不再自动播放，可通过工具栏按钮重播", async ({ page }) => {
    await enterWorkspace(page);
    await expect(page.locator("[data-tour-overlay]")).toBeVisible({ timeout: 10_000 });

    await page.keyboard.press("Escape");
    await expect(page.locator("[data-tour-overlay]")).toHaveCount(0);

    // 完成标记写入存储
    const stored = await page.evaluate(() => window.localStorage.getItem("skykit-onboarding-v1"));
    expect(stored).toContain('"done"');

    // 刷新后（仍在项目库）重新进入工作台，不再自动播放
    await enterWorkspace(page);
    await expect(page.getByRole("button", { name: "新手引导", exact: true })).toBeVisible();
    await page.waitForTimeout(600);
    await expect(page.locator("[data-tour-overlay]")).toHaveCount(0);

    // 点「?」重新打开
    await page.getByRole("button", { name: "新手引导", exact: true }).click();
    await expect(page.locator("[data-tour-overlay]")).toBeVisible();
    await expect(page.locator("[data-tour-overlay]")).toHaveAttribute("data-tour-step", "welcome");
  });

  test("走完全部步骤自动结束", async ({ page }) => {
    await enterWorkspace(page);
    await expect(page.locator("[data-tour-overlay]")).toBeVisible({ timeout: 10_000 });

    // 连续点「下一步」直到最后一步出现「完成」
    for (let i = 0; i < 40; i += 1) {
      const done = page.getByRole("button", { name: "完成" });
      if ((await done.count()) > 0) {
        await done.click();
        break;
      }
      await page.getByRole("button", { name: "下一步" }).click();
    }

    await expect(page.locator("[data-tour-overlay]")).toHaveCount(0);
    const stored = await page.evaluate(() => window.localStorage.getItem("skykit-onboarding-v1"));
    expect(stored).toContain('"done"');
  });
});
