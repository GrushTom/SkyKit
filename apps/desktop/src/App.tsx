import { useCallback, useEffect, useState } from "react";

import {
  fetchHealth,
  isTauriRuntime,
  type HealthEnvelope,
} from "./lib/backend";

const STATUS_LABELS: Record<string, string> = {
  connected: "已连接",
  "not-configured": "未配置（Task 03 接入）",
  unknown: "未知",
};

function statusTone(health: HealthEnvelope | null): string {
  if (!health) return "muted";
  return health.ok ? "ok" : "warn";
}

export default function App(): React.JSX.Element {
  const [health, setHealth] = useState<HealthEnvelope | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      setHealth(await fetchHealth());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 初次挂载时拉取一次健康状态；忽略卸载后的迟到结果。不在这里同步 setState，
    // 以免触发 cascading render（react-hooks/set-state-in-effect）。
    let cancelled = false;
    void fetchHealth().then((result) => {
      if (!cancelled) {
        setHealth(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const info = health?.info;

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <h1>MC 天空材质包工具</h1>
          <p className="subtitle">
            Tauri 2 + React + TypeScript 外壳 · Task 02 引导阶段
          </p>
        </div>
        <span className={`badge ${statusTone(health)}`}>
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
            <dd>
              {STATUS_LABELS[info?.backend ?? "unknown"] ??
                info?.backend ??
                "—"}
            </dd>
          </div>
          <div>
            <dt>协议版本</dt>
            <dd>{info?.protocolVersion ?? "—"}</dd>
          </div>
        </dl>
        <p className="message">{health?.message ?? "正在检查…"}</p>
        <div className="actions">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? "检查中…" : "重新检查"}
          </button>
        </div>
      </section>

      <section className="panel muted-panel">
        <h2>下一步</h2>
        <ul>
          <li>
            Task 03：Rust 侧 Python Sidecar 进程管理与 JSON Lines 协议桥接。
          </li>
          <li>Task 04：设计系统与基础组件。</li>
          <li>Task 05：工作区界面（导入 / 预览 / 天空参数 / 导出）。</li>
        </ul>
      </section>
    </main>
  );
}
