import { expect, test } from "./fixtures";

/**
 * 随机出图对话框的壳层验收：浏览器预览模式没有 Tauri 后端，
 * 因此只验证对话框能打开、按钮齐全、关闭方式正确；
 * 真正的网络取图由 python-backend/tests/test_random_image.py 覆盖。
 */
test("随机出图对话框可打开、可关闭，未取到图时「就这张」禁用", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "随机出图" }).first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "随机出图" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "换一张" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "就这张" })).toBeDisabled();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
