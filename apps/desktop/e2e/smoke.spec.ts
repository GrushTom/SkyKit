import { expect, test } from "@playwright/test";

/**
 * 浏览器模式冒烟：不启动 Tauri/Python，只验证 React 外壳与设计系统。
 * 浏览器模式下 backend 命令会走降级分支，因此这里不断言后端状态。
 */
test.describe("浏览器预览冒烟", () => {
  test("应用外壳与工作台空态可渲染", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    await page.goto("/");

    await expect(page).toHaveTitle(/MC 天空材质包工具/);
    await expect(page.getByRole("tab", { name: "工作台" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "运行状态" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "组件库" })).toBeVisible();
    await expect(page.getByText("导入与图片")).toBeVisible();
    await expect(page.getByText("还没有导入图片")).toBeVisible();

    // WebGL 在 headless Edge 中可用性因环境而异；至少不应出现未捕获的页面异常。
    const unexpected = consoleErrors.filter(
      (text) => !/favicon|WebGL|webgl/i.test(text),
    );
    expect(unexpected).toEqual([]);
  });

  test("组件库页展示颜色 token 与组件分组", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "组件库" }).click();

    await expect(page.getByText("颜色 Token")).toBeVisible();
    await expect(page.getByText("按钮")).toBeVisible();
    await expect(page.getByText("可调整面板")).toBeVisible();
  });

  test("运行状态页在浏览器模式给出明确标记", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "运行状态" }).click();

    await expect(page.getByRole("heading", { name: "运行状态" })).toBeVisible();
    await expect(page.getByText("浏览器预览", { exact: true })).toBeVisible();
  });

  test("主题切换在刷新后保持", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    const wasDark = (await html.getAttribute("class"))?.includes("dark") ?? false;

    const toggleName = wasDark ? "切换到浅色主题" : "切换到深色主题";
    await page.getByRole("button", { name: toggleName }).click();

    if (wasDark) {
      await expect(html).not.toHaveClass(/dark/);
    } else {
      await expect(html).toHaveClass(/dark/);
    }

    await page.reload();
    if (wasDark) {
      await expect(html).not.toHaveClass(/dark/);
    } else {
      await expect(html).toHaveClass(/dark/);
    }
  });
});
