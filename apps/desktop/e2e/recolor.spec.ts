import { expect, gotoWorkspace, test } from "./fixtures";

/**
 * 天空换色入口的壳层验收：浏览器预览模式没有 Tauri 后端，因此只验证
 * 工具栏入口存在、未导入图片时不可点；换色算法与协议由
 * python-backend/tests/test_recolor.py 覆盖，交互由 RecolorDialog.test.tsx 覆盖。
 */
test("工具栏提供「换色」入口，未导入图片时禁用", async ({ page }) => {
  await gotoWorkspace(page);

  const button = page.getByRole("button", { name: "换色" });
  await expect(button).toBeVisible();
  await expect(button).toBeDisabled();
});
