import { useCallback, useEffect, useState } from "react";

import {
  fetchBackendStatus,
  fetchHealth,
  isTauriRuntime,
  onBackendEvent,
  onBackendLog,
  onBackendMalformed,
  onBackendStatus,
  restartBackend,
  stopBackend,
  type BackendLogPayload,
  type BackendProgressPayload,
  type BackendStatus,
  type HealthEnvelope,
  type Unlisten,
} from "./lib/backend";

const BACKEND_LABELS: Record<string, string> = {
  ready: "已连接",
  starting: "启动中",
  stopped: "未启动",
  crashed: "已崩溃",
  stopping: "关闭中",
};

function backendLabel(status: BackendStatus | null): string {
  if (!status) return "未知";
  return BACKEND_LABELS[status.state] ?? status.state;
}

function backendTone(
  status: BackendStatus | null,
  health: HealthEnvelope | null,
): string {
  if (!status) return health?.ok ? "ok" : "muted";
  if (status.state === "ready") return "ok";
  if (status.state === "crashed") return "danger";
  if (status.state === "starting" || status.state === "stopping") return "warn";
  return "muted";
}

export default function App(): React.JSX.Element {
  const [health, setHealth] = useState<HealthEnvelope | null>(null);
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [logs, setLogs] = useState<BackendLogPayload[]>([]);
  const [lastEvent, setLastEvent] = useState<BackendProgressPayload | null>(
    null,
  );
  const [malformed, setMalformed] = useState(0);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    setBusy(true);
    try {
      const result = await fetchHealth();
      setHealth(result);
      setStatus(await fetchBackendStatus());
    } finally {
      setBusy(false);
    }
  }, []);

  const restart = useCallback(async (): Promise<void> => {
    setBusy(true);
    try {
      setStatus(await restartBackend());
      setHealth(await fetchHealth());
    } finally {
      setBusy(false);
    }
  }, []);

  const stop = useCallback(async (): Promise<void> => {
    setBusy(true);
    try {
      setStatus(await stopBackend());
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const isAborted = (): boolean => abort.signal.aborted;
    let unlistens: Unlisten[] = [];

    void (async () => {
      const initialHealth = await fetchHealth();
      if (isAborted()) return;
      setHealth(initialHealth);
      const initialStatus = await fetchBackendStatus();
      if (isAborted()) return;
      setStatus(initialStatus);

      const listeners = await Promise.all([
        onBackendStatus((next) => {
          setStatus(next);
        }),
        onBackendLog((payload) => {
          setLogs((previous) => [...previous.slice(-7), payload]);
        }),
        onBackendEvent((payload) => {
          setLastEvent(payload);
        }),
        onBackendMalformed(() => {
          setMalformed((count) => count + 1);
        }),
      ]);
      if (isAborted()) {
        listeners.forEach((unlisten) => {
          unlisten();
        });
        return;
      }
      unlistens = listeners;
    })();

    return () => {
      abort.abort();
      unlistens.forEach((unlisten) => {
        unlisten();
      });
    };
  }, []);

  const info = health?.info;
  const progress = lastEvent?.data;

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <h1>MC 天空材质包工具</h1>
          <p className="subtitle">
            Tauri 2 + React 外壳 · Task 03 Python Sidecar 桥接
          </p>
        </div>
        <span className={`badge ${backendTone(status, health)}`}>
          {isTauriRuntime() ? "Tauri 运行时" : "浏览器预览"}
        </span>
      </header>

      <section className="panel">
        <h2>运行状态</h2>
        <dl className="status-grid">
          <div>
            <dt>应用版本</dt>
            <dd>{info?.appVersion ?? "—"}</dd>
          </div>
          <div>
            <dt>Tauri 版本</dt>
            <dd>{info?.tauriVersion ?? "—"}</dd>
          </div>
          <div>
            <dt>Python 后端</dt>
            <dd>{backendLabel(status)}</dd>
          </div>
          <div>
            <dt>后端版本</dt>
            <dd>{status?.version ?? info?.backendVersion ?? "—"}</dd>
          </div>
          <div>
            <dt>协议版本</dt>
            <dd>{status?.protocolVersion ?? info?.protocolVersion ?? "—"}</dd>
          </div>
          <div>
            <dt>进程 PID</dt>
            <dd>{status?.pid ?? "—"}</dd>
          </div>
          <div>
            <dt>可用方法</dt>
            <dd>{status?.methods.length ?? 0}</dd>
          </div>
          <div>
            <dt>进度事件</dt>
            <dd>
              {progress?.stage
                ? `${progress.stage} ${String(progress.progress ?? 0)}%`
                : "暂无"}
            </dd>
          </div>
        </dl>
        <p className="message">
          {status?.message ?? health?.message ?? "正在检查…"}
        </p>
        <div className="actions">
          <button type="button" onClick={() => void refresh()} disabled={busy}>
            {busy ? "处理中…" : "健康检查"}
          </button>
          <button type="button" onClick={() => void restart()} disabled={busy}>
            重启后端
          </button>
          <button type="button" onClick={() => void stop()} disabled={busy}>
            停止后端
          </button>
        </div>
        {malformed > 0 ? (
          <p className="message warn-text">
            已记录 {malformed} 条无法解析的协议消息（详见日志）。
          </p>
        ) : null}
      </section>

      <section className="panel">
        <h2>后端日志（stderr）</h2>
        {logs.length === 0 ? (
          <p className="message">暂无日志。</p>
        ) : (
          <pre className="logs">
            {logs.map((entry) => entry.line).join("\n")}
          </pre>
        )}
      </section>

      <section className="panel muted-panel">
        <h2>下一步</h2>
        <ul>
          <li>Task 04：设计系统与基础组件（React + shadcn/ui 风格）。</li>
          <li>Task 05：工作区界面（导入 / 预览 / 天空参数 / 导出）。</li>
          <li>Task 06：Three.js 预览迁移。</li>
        </ul>
      </section>
    </main>
  );
}
