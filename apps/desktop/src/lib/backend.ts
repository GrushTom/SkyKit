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

export async function invokeCommand<T>(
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
        appName: "SkyKit",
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
 * 通用请求入口（服务层使用）。返回原始协议响应对象。
 */
export interface RequestOptions {
  timeoutMs?: number;
  /** 前端生成的任务 ID：进度事件与取消请求会在响应返回前就与任务关联。 */
  taskId?: string;
}

export interface BackendResponseEnvelope {
  protocol_version?: number;
  type?: string;
  request_id?: string | null;
  ok?: boolean;
  result?: unknown;
  error?: { code?: string; message?: string; details?: unknown } | null;
  task_id?: string | null;
}

export class BackendRequestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "BackendRequestError";
    this.code = code;
  }
}

export async function backendRequest(
  method: string,
  params: Record<string, unknown> = {},
  options: RequestOptions = {},
): Promise<BackendResponseEnvelope> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式无法调用 Python 后端");
  }
  return invokeCommand<BackendResponseEnvelope>("backend_request", {
    method,
    params,
    timeoutMs: options.timeoutMs,
    taskId: options.taskId,
  });
}

/** 调用协议方法并解包 `result`；失败时抛出带错误码的 `BackendRequestError`。 */
export async function requestResult<T>(
  method: string,
  params: Record<string, unknown> = {},
  options: RequestOptions = {},
): Promise<T> {
  const envelope = await backendRequest(method, params, options);
  if (!envelope.ok) {
    const error = envelope.error ?? {};
    throw new BackendRequestError(
      error.code ?? "INTERNAL_ERROR",
      error.message ?? "Python 后端返回了未知错误",
    );
  }
  return envelope.result as T;
}

/** 允许 `asset:` 协议读取用户刚选中的文件（仅该文件，动态放行）。 */
export async function allowAssetPath(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invokeCommand<undefined>("allow_asset_path", { path });
}

/** 应用本地工作目录（转换与预览贴图的稳定输出位置）。 */
export async function prepareWorkDir(): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式没有工作目录");
  }
  return invokeCommand<string>("prepare_work_dir");
}

/** 在系统文件管理器中定位文件/目录。 */
/** 使用系统默认浏览器打开经过白名单校验的项目链接。 */
export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await invokeCommand<undefined>("open_external_url", { url });
}

export async function revealPath(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式无法打开文件管理器");
  }
  await invokeCommand<undefined>("reveal_path", { path });
}

/** 原生文件选择器：只允许图片扩展名。 */
export async function pickImageFile(): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式无法打开文件选择器");
  }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: false,
    title: "选择天空图片",
    filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
  });
  return typeof selected === "string" ? selected : null;
}

/** 原生目录选择器：用于选择资源包输出目录。 */
export async function pickDirectory(title: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式无法打开目录选择器");
  }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({ multiple: false, directory: true, title });
  return typeof selected === "string" ? selected : null;
}

/** 把本地绝对路径转成 `asset:` URL（仅在 Tauri 运行时有效）。 */
export async function toAssetUrl(path: string): Promise<string> {
  if (!isTauriRuntime()) return "";
  const { convertFileSrc } = await import("@tauri-apps/api/core");
  return convertFileSrc(path);
}

/** 订阅系统级文件拖放（拖入窗口）。 */
export async function onFileDrop(
  handler: (paths: string[]) => void,
): Promise<Unlisten> {
  if (!isTauriRuntime()) return () => undefined;
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  const webview = getCurrentWebview();
  return webview.onDragDropEvent((event) => {
    const payload = event.payload;
    if (payload.type === "drop" && payload.paths.length > 0) {
      handler(payload.paths);
    }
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
