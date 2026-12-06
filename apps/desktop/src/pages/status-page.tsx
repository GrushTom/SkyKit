import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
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
} from "@/lib/backend";

type BadgeVariant = "default" | "secondary" | "outline" | "success" | "warning" | "destructive";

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

function backendTone(status: BackendStatus | null, health: HealthEnvelope | null): BadgeVariant {
  if (!status) return health?.ok ? "success" : "secondary";
  if (status.state === "ready") return "success";
  if (status.state === "crashed") return "destructive";
  if (status.state === "starting" || status.state === "stopping") return "warning";
  return "secondary";
}

export function StatusPage(): React.JSX.Element {
  const [health, setHealth] = useState<HealthEnvelope | null>(null);
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [logs, setLogs] = useState<BackendLogPayload[]>([]);
  const [lastEvent, setLastEvent] = useState<BackendProgressPayload | null>(null);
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
          setLogs((previous) => [...previous.slice(-23), payload]);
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
  const tone = backendTone(status, health);

  const rows: Array<{ label: string; value: string }> = [
    { label: "应用版本", value: info?.appVersion ?? "—" },
    { label: "Tauri 版本", value: info?.tauriVersion ?? "—" },
    { label: "Python 后端", value: backendLabel(status) },
    { label: "后端版本", value: status?.version ?? info?.backendVersion ?? "—" },
    { label: "协议版本", value: String(status?.protocolVersion ?? info?.protocolVersion ?? "—") },
    { label: "进程 PID", value: status?.pid ? String(status.pid) : "—" },
    { label: "可用方法", value: String(status?.methods.length ?? 0) },
    {
      label: "最近进度",
      value: progress?.stage ? `${progress.stage} ${String(progress.progress ?? 0)}%` : "暂无",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle>运行状态</CardTitle>
            <CardDescription>
              {status?.message ?? health?.message ?? "正在检查 Python Sidecar…"}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={tone}>{backendLabel(status)}</Badge>
            <Badge variant="outline">{isTauriRuntime() ? "Tauri 运行时" : "浏览器预览"}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            {rows.map((row) => (
              <div key={row.label} className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">{row.label}</dt>
                <dd className="truncate text-sm font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>
          <Separator />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="default" onClick={() => { void refresh(); }} disabled={busy} loading={busy}>
              健康检查
            </Button>
            <Button variant="outline" onClick={() => { void restart(); }} disabled={busy}>
              重启后端
            </Button>
            <Button variant="ghost" onClick={() => { void stop(); }} disabled={busy}>
              停止后端
            </Button>
          </div>
          {malformed > 0 ? (
            <p className="text-sm text-warning">
              已记录 {String(malformed)} 条无法解析的协议消息（详见日志）。
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>后端日志（stderr）</CardTitle>
          <CardDescription>协议 stdout 只承载 JSON Lines，日志统一走 stderr。</CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无日志。</p>
          ) : (
            <pre className="max-h-56 overflow-auto rounded-md border border-border bg-background/60 p-3 font-mono text-xs leading-relaxed text-muted-foreground">
              {logs.map((entry) => entry.line).join("\n")}
            </pre>
          )}
        </CardContent>
      </Card>

      <Card className="bg-background/40">
        <CardHeader>
          <CardTitle>下一步</CardTitle>
          <CardDescription>迁移按 tasks/refactor 顺序推进，每阶段通过验收后再继续。</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Task 04：设计系统与基础组件（当前阶段）。</li>
            <li>Task 05：工作区界面（导入 / 预览 / 天空参数 / 导出）。</li>
            <li>Task 06：Three.js 预览迁移。</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
