import { defineConfig, devices } from "@playwright/test";

/**
 * 浏览器模式下的 E2E 冒烟测试。
 *
 * 使用系统已安装的 Microsoft Edge（channel: "msedge"），无需额外下载浏览器。
 * 这里只验证不依赖 Tauri 命令的 UI（外壳、组件库、状态页、主题持久化）；
 * 需要真实 Python Sidecar 的端到端流程在 Task 09 的桌面发布验证中覆盖。
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:1420",
    channel: "msedge",
    headless: true,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "edge",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm dev --port 1420 --strictPort",
    url: "http://localhost:1420",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
