import { fileURLToPath, URL } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * 前端单元测试配置。
 *
 * - 与 `vite.config.ts` 分离，避免把 Tailwind/构建插件带进测试环境。
 * - 只收集 `src/**` 下的 `*.test.ts(x)`；Tauri 相关命令在测试里通过 mock 隔离。
 */
export default defineConfig({
  plugins: [react() as never],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: false,
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    restoreMocks: true,
    clearMocks: true,
  },
});
