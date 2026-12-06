/**
 * 与 Tauri / Python Sidecar 通信的前端封装。
 *
 * - 只通过 Tauri 命令与事件与 Rust 通信，不直接接触 Python。
 * - 在纯浏览器（`pnpm dev` 直接开网页）中运行时没有 Tauri 运行时，调用会安全降级。
 * - 事件订阅返回取消函数，组件卸载时必须调用，避免重复监听。
 */

export type BackendState =
  "stopped" | "starting" | "ready" | "crashed" | "stopping";

export interface BackendStatus {
  state: string;
  pid: number | null;
  version: string | null;
  protocolVersion: number | null;
  methods: string[];
  message: string;
}

export interface HealthInfo {
  appName: string;
  appVersion: string;
  tauriVersion: string;
  backend: string;
  backendVersion: string | null;
  protocolVersion: number | null;
  methods: string[];
  pid: number | null;
}

export interface HealthEnvelope {
  ok: boolean;
  message: string;
  info: HealthInfo;
}

export interface BackendLogPayload {
  level: string;
  line: string;
}

export interface BackendProgressPayload {
  protocol_version?: number;
  type?: string;
  request_id?: string;
  task_id?: string;
  event?: string;
  data?: {
    stage?: string;
    progress?: number;
    message?: string;
  };
}

export type Unlisten = () => void;

const BROWSER_STATUS: BackendStatus = {
  state: "stopped",
  pid: null,
  version: null,
  protocolVersion: null,
  methods: [],
  message: "浏览器预览模式：没有 Tauri 运行时，无法启动 Python 后端。",
};

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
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
        backendVersion: null,
        protocolVersion: null,
        methods: [],
        pid: null,
      },
    };
  }
  return invokeCommand<HealthEnvelope>("health");
}

export async function fetchBackendStatus(): Promise<BackendStatus> {
  if (!isTauriRuntime()) return BROWSER_STATUS;
  return invokeCommand<BackendStatus>("backend_status");
}

export async function restartBackend(): Promise<BackendStatus> {
  if (!isTauriRuntime()) return BROWSER_STATUS;
  return invokeCommand<BackendStatus>("backend_restart");
}

export async function stopBackend(): Promise<BackendStatus> {
  if (!isTauriRuntime()) return BROWSER_STATUS;
  return invokeCommand<BackendStatus>("backend_stop");
}

/**
 * 通用请求入口（Task 04+ 的服务层可直接使用）。返回原始协议响应对象。
 */
export async function backendRequest(
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs?: number,
): Promise<Record<string, unknown>> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式无法调用 Python 后端");
  }
  return invokeCommand<Record<string, unknown>>("backend_request", {
    method,
    params,
    timeoutMs,
  });
}

export async function cancelTask(
  taskId: string,
): Promise<Record<string, unknown>> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式无法取消任务");
  }
  return invokeCommand<Record<string, unknown>>("cancel_task", { taskId });
}

async function listenTo(
  channel: string,
  handler: (payload: unknown) => void,
): Promise<Unlisten> {
  if (!isTauriRuntime()) return () => undefined;
  const { listen } = await import("@tauri-apps/api/event");
  return listen<unknown>(channel, (event) => {
    handler(event.payload);
  });
}

export async function onBackendStatus(
  handler: (status: BackendStatus) => void,
): Promise<Unlisten> {
  return listenTo("backend://status", (payload) => {
    handler(payload as BackendStatus);
  });
}

export async function onBackendEvent(
  handler: (payload: BackendProgressPayload) => void,
): Promise<Unlisten> {
  return listenTo("backend://event", (payload) => {
    handler(payload as BackendProgressPayload);
  });
}

export async function onBackendLog(
  handler: (payload: BackendLogPayload) => void,
): Promise<Unlisten> {
  return listenTo("backend://log", (payload) => {
    handler(payload as BackendLogPayload);
  });
}

export async function onBackendMalformed(
  handler: (payload: unknown) => void,
): Promise<Unlisten> {
  return listenTo("backend://malformed", (payload) => {
    handler(payload);
  });
}
