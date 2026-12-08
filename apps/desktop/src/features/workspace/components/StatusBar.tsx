import {
  CircleAlert,
  CircleCheck,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip } from "@/components/ui/tooltip";
import {
  fetchBackendStatus,
  onBackendStatus,
  type BackendStatus,
} from "@/lib/backend";
import { cn } from "@/lib/utils";

import { useWorkspaceStore } from "../store";
import { formatBytes } from "../types";

export function StatusBar(): React.JSX.Element {
  const task = useWorkspaceStore((state) => state.task);
  const build = useWorkspaceStore((state) => state.build);
  const lastAction = useWorkspaceStore((state) => state.lastAction);
  const visible = useWorkspaceStore((state) => state.visible);
  const togglePanel = useWorkspaceStore((state) => state.togglePanel);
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

  const state = backend?.state ?? "unknown";
  const dotClass =
    state === "ready"
      ? "bg-success"
      : state === "starting"
        ? "bg-warning animate-pulse"
        : state === "crashed" || state === "error"
          ? "bg-destructive"
          : "bg-muted-foreground/50";

  const devDetails = import.meta.env.DEV;

  return (
    <footer
      data-tour="statusbar"
      className="flex h-[26px] shrink-0 items-center gap-2.5 border-t border-border bg-titlebar px-2 text-[11px] text-muted-foreground select-none"
    >
      {/* 参考 Blockbench：左侧栏快捷收起/展开 */}
      <Tooltip label={visible.left ? "收起左侧停靠槽" : "展开左侧停靠槽"}>
        <button
          type="button"
          aria-label={visible.left ? "收起左侧停靠槽" : "展开左侧停靠槽"}
          onClick={() => {
            togglePanel("left");
          }}
          className="flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          {visible.left ? (
            <PanelLeftClose className="size-3.5" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="size-3.5" aria-hidden="true" />
          )}
        </button>
      </Tooltip>

      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <span className={cn("size-1.5 rounded-full", dotClass)} aria-hidden="true" />
        <span className="text-foreground/85">转换引擎</span>
        <span>{backendStateLabel(state)}</span>
        {devDetails && backend?.version ? (
          <span className="font-mono text-[10px]">v{backend.version}</span>
        ) : null}
        {devDetails && backend?.pid ? (
          <span className="hidden font-mono text-[10px] xl:inline">PID {backend.pid}</span>
        ) : null}
      </span>

      <span className="h-3 w-px bg-border" aria-hidden="true" />

      {task.status === "running" ? (
        <span className="flex min-w-0 items-center gap-2 text-foreground">
          <Loader2 className="size-3 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span className="shrink-0">{task.stage || "处理中"}</span>
          <Progress value={task.progress} className="h-1 w-24" />
          <span className="font-mono tabular-nums">{Math.round(task.progress)}%</span>
          <span className="max-w-64 truncate text-muted-foreground">{task.message}</span>
        </span>
      ) : task.status === "error" ? (
        <span className="flex min-w-0 items-center gap-1.5 text-destructive">
          <CircleAlert className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{task.error}</span>
        </span>
      ) : task.status === "success" ? (
        <span className="flex min-w-0 items-center gap-1.5 text-success">
          <CircleCheck className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{task.message}</span>
        </span>
      ) : (
        <span className="truncate">
          {lastAction ?? "SkyKit 就绪 · 拖入图片或点击「导入图片」开始"}
        </span>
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
              {build.zip_only ? "ZIP" : "资源包"}：
              {build.zip_only ? build.zip_path : build.pack_dir}
              {build.zip_size > 0 ? `（${formatBytes(build.zip_size)}）` : ""}
            </span>
          </Button>
        ) : (
          <span className="hidden shrink-0 text-[10px] text-muted-foreground/80 lg:inline">
            本地处理 · PNG / JPG / WebP
          </span>
        )}

        {/* 参考 Blockbench：右侧栏快捷收起/展开 */}
        <Tooltip label={visible.right ? "收起右侧停靠槽" : "展开右侧停靠槽"}>
          <button
            type="button"
            aria-label={visible.right ? "收起右侧停靠槽" : "展开右侧停靠槽"}
            onClick={() => {
              togglePanel("right");
            }}
            className="flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            {visible.right ? (
              <PanelRightClose className="size-3.5" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </Tooltip>
      </span>
    </footer>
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
