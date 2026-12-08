import { expect, test as base } from "@playwright/test";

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

export { expect };
