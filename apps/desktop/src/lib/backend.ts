/**
 * 与 Tauri 后端通信的最小封装。
 *
 * Task 02 只验证「窗口 + 命令 + 状态显示」链路；真正的 Python Sidecar 管理在 Task 03。
 * 在纯浏览器（`pnpm dev` 直接开网页）中运行时没有 Tauri 运行时，调用会安全降级。
 */

export interface HealthInfo {
  appName: string;
  appVersion: string;
  tauriVersion: string;
  backend: string;
  protocolVersion: number | null;
}

export interface HealthEnvelope {
  ok: boolean;
  message: string;
  info: HealthInfo;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function fetchHealth(): Promise<HealthEnvelope> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      message: "当前在浏览器预览模式下运行，未连接 Tauri 运行时。",
      info: {
        appName: "MC 天空材质包工具",
        appVersion: "0.1.0",
        tauriVersion: "未知（浏览器模式）",
        backend: "未连接",
        protocolVersion: null,
      },
    };
  }

  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<HealthEnvelope>("health");
}
