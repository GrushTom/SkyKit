import { expect, gotoWorkspace, test } from "./fixtures";

/**
 * 随机出图对话框的壳层验收：浏览器预览模式没有 Tauri 后端，
 * 因此只验证对话框能打开、按钮齐全、关闭方式正确；
 * 真正的网络取图由 python-backend/tests/test_random_image.py 覆盖。
 */
test("随机出图对话框可打开、可关闭，未取到图时「就这张」禁用", async ({ page }) => {
  await gotoWorkspace(page);

  await page.getByRole("button", { name: "随机出图" }).first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "随机出图" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "换一张" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "就这张" })).toBeDisabled();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("工具栏与对话框都提供类型下拉，默认风景", async ({ page }) => {
  await gotoWorkspace(page);

  const toolbarSelect = page.getByRole("combobox", { name: "随机出图类型" });
  await expect(toolbarSelect).toHaveText(/风景/);

  await page.getByRole("button", { name: "随机出图" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox", { name: "图片类型" })).toHaveText(/风景/);

  // 切换类型后对话框标题区仍可用，且下拉值跟随
  await dialog.getByRole("combobox", { name: "图片类型" }).click();
  await page.getByRole("option", { name: /动漫/ }).click();
  await expect(dialog.getByRole("combobox", { name: "图片类型" })).toHaveText(/动漫/);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox", { name: "随机出图类型" })).toHaveText(/动漫/);
});
