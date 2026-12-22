import { expect as baseExpect, test as base, type Page } from "@playwright/test";

/**
 * E2E 公共夹具。
 *
 * 新手引导只在「首次打开」时自动播放，会盖住整个界面并拦截点击。
 * 除引导自身的用例（e2e/onboarding.spec.ts）外，其它用例都通过这个夹具
 * 预置「已完成」标记，避免被引导浮层挡住。
 */
export const test = base.extend({
  page: async ({ page }, supply) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "skykit-onboarding-v1",
        JSON.stringify({ status: "done", version: 1 }),
      );
    });
    await supply(page);
  },
});

/**
 * 打开应用并经由「新建项目」流程进入编辑器工作台。
 * 0.5.8 起应用启动先显示项目库，因此工作台相关用例都需要这一步。
 */
export async function gotoWorkspace(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "新建项目", exact: true }).first().click();
  await page.getByRole("button", { name: "创建并进入" }).click();
  await baseExpect(page.getByRole("button", { name: "导入图片" }).first()).toBeVisible();
}

export const expect = baseExpect;
