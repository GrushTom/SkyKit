import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import { ThemeProvider } from "./components/theme-provider";
import { useWorkspaceStore } from "./features/workspace/store";
import "./styles.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("找不到 #root 挂载点");
}

if (import.meta.env.DEV) {
  // 开发模式下的自动化测试入口：允许端到端脚本驱动工作台状态。
  Object.assign(globalThis, { __mcskyWorkspace: useWorkspaceStore });
}

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
