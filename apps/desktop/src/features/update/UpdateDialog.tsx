import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Rocket,
} from "lucide-react";
import type * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";

import { useUpdateStore } from "./store";
import type { UpdateMode } from "./store";

const MODE_OPTIONS: readonly { value: UpdateMode; label: string; hint: string }[] = [
  {
    value: "manual",
    label: "手动更新",
    hint: "只有点击检查更新时才访问 GitHub",
  },
  {
    value: "auto",
    label: "自动检查",
    hint: "启动时自动检查，有新版本时弹出提示",
  },
];

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KiB`;
  return `${(kb / 1024).toFixed(2)} MiB`;
}

function formatDate(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function UpdateDialog(): React.JSX.Element {
  const open = useUpdateStore((state) => state.open);
  const mode = useUpdateStore((state) => state.mode);
  const checking = useUpdateStore((state) => state.checking);
  const info = useUpdateStore((state) => state.info);
  const error = useUpdateStore((state) => state.error);
  const downloading = useUpdateStore((state) => state.downloading);
  const progress = useUpdateStore((state) => state.progress);
  const downloadedPath = useUpdateStore((state) => state.downloadedPath);
  const installing = useUpdateStore((state) => state.installing);
  const setOpen = useUpdateStore((state) => state.setOpen);
  const setMode = useUpdateStore((state) => state.setMode);
  const check = useUpdateStore((state) => state.check);
  const download = useUpdateStore((state) => state.download);
  const install = useUpdateStore((state) => state.install);

  const busy = checking || downloading || installing;
  const currentVersion = info?.currentVersion ?? __APP_VERSION__;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && installing) return;
        setOpen(next);
      }}
    >
      <DialogContent
        data-tour="update-dialog"
        className="w-[min(92vw,36rem)] max-w-none"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="size-4 text-ring" aria-hidden="true" />
            检查更新
          </DialogTitle>
          <DialogDescription>
            从 GitHub Release 获取 SkyKit 最新版本并下载 Windows 安装包。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">当前版本</span>
          <Badge variant="outline" className="font-mono">
            v{currentVersion}
          </Badge>
          <span className="ml-auto text-muted-foreground">更新方式</span>
          <div
            className="flex items-center gap-0.5 rounded-md border border-border bg-surface-control p-0.5"
            role="radiogroup"
            aria-label="更新方式"
          >
            {MODE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                disabled={busy}
                title={option.hint}
                className={
                  mode === option.value
                    ? "h-6 rounded-sm bg-primary px-2.5 text-[11px] font-medium text-primary-foreground"
                    : "h-6 rounded-sm px-2.5 text-[11px] text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                }
                onClick={() => {
                  setMode(option.value);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <p className="-mt-2 text-[11px] text-muted-foreground">
          {MODE_OPTIONS.find((option) => option.value === mode)?.hint}
        </p>

        <div className="min-h-40 rounded-md border border-border bg-muted/40 p-3.5">
          {checking ? (
            <div className="flex h-32 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-ring" aria-hidden="true" />
              正在检查最新版本…
            </div>
          ) : error ? (
            <div className="flex h-32 flex-col items-center justify-center gap-2 text-center text-xs">
              <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
              <span className="text-destructive">检查更新失败</span>
              <span className="max-w-72 break-words text-muted-foreground">{error}</span>
            </div>
          ) : info && !info.hasUpdate ? (
            <div className="flex h-32 flex-col items-center justify-center gap-2 text-center text-xs">
              <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
              <span className="font-medium text-foreground">当前已是最新版本</span>
              <span className="text-muted-foreground">
                v{info.latestVersion}
                {info.publishedAt
                  ? ` · 发布于 ${formatDate(info.publishedAt)}`
                  : ""}
              </span>
            </div>
          ) : info && info.hasUpdate ? (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">发现新版本</Badge>
                <span className="text-[13px] font-semibold text-foreground">
                  {info.name}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  v{info.latestVersion}
                </span>
                {info.publishedAt ? (
                  <span className="ml-auto text-[11px] text-muted-foreground">
                    {formatDate(info.publishedAt)}
                  </span>
                ) : null}
              </div>
              <div className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-card p-2.5 text-xs leading-relaxed text-secondary-foreground">
                {info.body.trim() || "该版本未填写更新说明。"}
              </div>
              {info.asset ? (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate font-mono">{info.asset.name}</span>
                  <span>·</span>
                  <span>{formatSize(info.asset.size)}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-warning">
                  <AlertTriangle className="size-3.5" aria-hidden="true" />
                  该版本未提供 Windows 安装包，请前往 GitHub Release 手动下载。
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-32 flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
              <Download className="size-5" aria-hidden="true" />
              点击「检查更新」获取 GitHub 上的最新版本
            </div>
          )}
        </div>

        {downloading ? (
          <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-card p-3">
            <div className="flex items-center gap-2 text-xs">
              <Loader2 className="size-3.5 animate-spin text-ring" aria-hidden="true" />
              <span>正在下载安装包…</span>
              <span className="ml-auto font-mono tabular-nums text-muted-foreground">
                {String(progress?.percent ?? 0)}%
              </span>
            </div>
            <Progress value={progress?.percent ?? 0} />
            <div className="text-[11px] text-muted-foreground">
              {formatSize(progress?.downloaded ?? 0)} / {formatSize(progress?.total ?? 0)}
            </div>
          </div>
        ) : null}

        {installing ? (
          <div className="flex items-center gap-2 rounded-md border border-border bg-surface-card p-3 text-xs">
            <Loader2 className="size-3.5 animate-spin text-ring" aria-hidden="true" />
            正在启动安装程序，SkyKit 即将关闭并自动重启…
          </div>
        ) : null}

        <DialogFooter className="gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              setOpen(false);
            }}
            disabled={installing}
          >
            关闭
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void check();
            }}
            disabled={busy || !info}
          >
            <RefreshCw
              className={checking ? "size-3.5 animate-spin" : "size-3.5"}
              aria-hidden="true"
            />
            检查更新
          </Button>
          {!info ? (
            <Button
              onClick={() => {
                void check();
              }}
              disabled={busy}
            >
              立即检查
            </Button>
          ) : info.hasUpdate && info.asset && !downloadedPath ? (
            <Button
              onClick={() => {
                void download();
              }}
              disabled={busy}
            >
              {downloading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-3.5" aria-hidden="true" />
              )}
              {downloading ? "下载中…" : "下载更新"}
            </Button>
          ) : info.hasUpdate && downloadedPath ? (
            <Button
              onClick={() => {
                void install();
              }}
              disabled={installing}
            >
              <Rocket className="size-3.5" aria-hidden="true" />
              安装并重启
            </Button>
          ) : null}
        </DialogFooter>
        {downloadedPath ? (
          <p className="-mt-2 text-[11px] text-muted-foreground">
            安装包已下载完成。点击「安装并重启」将静默覆盖当前版本，完成后自动重新打开 SkyKit。
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
