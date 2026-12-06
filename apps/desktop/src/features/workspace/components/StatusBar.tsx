import { CircleAlert, CircleCheck, Loader2, Server } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  fetchBackendStatus,
  onBackendStatus,
  type BackendStatus,
} from "@/lib/backend";

import { useWorkspaceStore } from "../store";
import { formatBytes } from "../types";

export function StatusBar(): React.JSX.Element {
  const task = useWorkspaceStore((state) => state.task);
  const build = useWorkspaceStore((state) => state.build);
  const lastAction = useWorkspaceStore((state) => state.lastAction);
  const reveal = useWorkspaceStore((state) => state.reveal);
  const [backend, setBackend] = React.useState<BackendStatus | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const load = async (): Promise<void> => {
      try {
        const status = await fetchBackendStatus();
        if (!cancelled) setBackend(status);
      } catch {
        // 后端尚未就绪时状态栏保持“未知”
      }
    };
    void load();

    void onBackendStatus((status) => {
      setBackend(status);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const backendVariant =
    backend?.state === "ready"
      ? "success"
      : backend?.state === "starting"
        ? "warning"
        : backend?.state === "crashed" || backend?.state === "error"
          ? "destructive"
          : "outline";

  const devDetails = import.meta.env.DEV;

  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-border bg-card/60 px-4 py-1.5 text-[11px] text-muted-foreground">
      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <Server className="size-3.5" aria-hidden="true" />
        转换引擎
        <Badge variant={backendVariant} className="whitespace-nowrap">
          {backendStateLabel(backend?.state ?? "unknown")}
        </Badge>
        {devDetails && backend?.version ? <span>v{backend.version}</span> : null}
        {devDetails && backend?.pid ? <span className="hidden xl:inline">PID {backend.pid}</span> : null}
      </span>

      <span className="h-3 w-px bg-border" aria-hidden="true" />

      {task.status === "running" ? (
        <span className="flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          {task.stage || "处理中"}
          <Progress value={task.progress} className="h-1 w-24" />
          <span className="tabular-nums">{Math.round(task.progress)}%</span>
          <span className="max-w-64 truncate">{task.message}</span>
        </span>
      ) : task.status === "error" ? (
        <span className="flex min-w-0 items-center gap-1.5 text-destructive">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{task.error}</span>
        </span>
      ) : task.status === "success" ? (
        <span className="flex min-w-0 items-center gap-1.5 text-success">
          <CircleCheck className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{task.message}</span>
        </span>
      ) : (
        <span className="truncate">{lastAction ?? "就绪：拖入图片或点击「导入图片」开始"}</span>
      )}

      <span className="ml-auto flex min-w-0 items-center gap-2">
        {build ? (
          <Button
            variant="link"
            size="sm"
            className="h-auto min-w-0 p-0 text-[11px] font-normal"
            onClick={() => {
              void reveal(build.zip_only ? build.zip_path : build.pack_dir);
            }}
          >
            <span className="truncate">
              {build.zip_only ? "ZIP" : "资源包"}：{build.zip_only ? build.zip_path : build.pack_dir}
              {build.zip_size > 0 ? `（${formatBytes(build.zip_size)}）` : ""}
            </span>
          </Button>
        ) : null}
      </span>
    </div>
  );
}

function backendStateLabel(state: string): string {
  switch (state) {
    case "ready":
      return "已连接";
    case "starting":
      return "启动中";
    case "stopped":
      return "已停止";
    case "crashed":
      return "已崩溃";
    case "error":
      return "错误";
    default:
      return "未知";
  }
}
