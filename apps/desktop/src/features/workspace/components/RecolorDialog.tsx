import { Loader2, Palette, RotateCcw } from "lucide-react";
import * as React from "react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

import { useWorkspaceStore } from "../store";
import {
  formatBytes,
  RECOLOR_MODES,
  RECOLOR_PRESETS,
  type RecolorModeValue,
} from "../types";

/**
 * 天空一键换色：沿用 Recolour 引擎的原理（亮度守恒，只重算色相），
 * 点一下预设就会把换色结果作为当前工作图，3D / 2D 预览同步显示换色后的天空。
 *
 * 交互契约：每次参数变化都从「换色前的原图」重新计算，反复调参不会叠加失真；
 * 关闭对话框保留当前效果，点「还原原色」回到换色前的图片。
 */
export function RecolorDialog(): React.JSX.Element {
  const recolor = useWorkspaceStore((state) => state.recolor);
  const closeRecolor = useWorkspaceStore((state) => state.closeRecolor);
  const setRecolorParams = useWorkspaceStore((state) => state.setRecolorParams);
  const resetRecolor = useWorkspaceStore((state) => state.resetRecolor);
  const applyRecolor = useWorkspaceStore((state) => state.applyRecolor);
  const hasLayerEdits = useWorkspaceStore(
    (state) =>
      state.layers.length > 0 ||
      state.appliedLayers.length > 0 ||
      state.layerHistory.length > 0,
  );
  const [confirmKind, setConfirmKind] = React.useState<"apply" | "reset" | null>(null);

  const { open, busy, color, mode, strength, preview, previewUrl, error } = recolor;

  const requestApply = (): void => {
    if (!preview || busy) return;
    if (hasLayerEdits) {
      setConfirmKind("apply");
      return;
    }
    void applyRecolor();
  };

  const requestReset = (): void => {
    if (busy) return;
    if (hasLayerEdits) {
      setConfirmKind("reset");
      return;
    }
    void resetRecolor();
  };

  const runConfirmed = (): void => {
    const kind = confirmKind;
    setConfirmKind(null);
    if (kind === "apply") {
      void applyRecolor();
    } else if (kind === "reset") {
      void resetRecolor();
    }
  };
  const activePreset = RECOLOR_PRESETS.find(
    (item) => item.color.toUpperCase() === color.toUpperCase(),
  );
  const activeMode = RECOLOR_MODES.find((item) => item.id === mode);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeRecolor();
      }}
    >
      <DialogContent data-tour="recolor-dialog" className="w-[min(94vw,48rem)] max-w-none">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Palette className="size-4 text-ring" aria-hidden="true" />
            天空换色
          </DialogTitle>
          <DialogDescription>
            保持亮度、只重算色相，云层的明暗层次不变；效果实时同步到 3D / 2D 预览。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>预设</span>
            <span className="font-mono uppercase">{color}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
            {RECOLOR_PRESETS.map((preset) => {
              const active = activePreset?.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  aria-label={`换色预设：${preset.label}`}
                  aria-pressed={active}
                  onClick={() => {
                    setRecolorParams({ color: preset.color });
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-md border px-1 py-1.5 text-[11px] transition-colors",
                    active
                      ? "border-ring bg-accent text-foreground"
                      : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
                  )}
                >
                  <span
                    className="size-5 rounded-full border border-border-strong"
                    style={{ backgroundColor: preset.color }}
                    aria-hidden="true"
                  />
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            主色
            <span className="relative flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border-strong">
              <input
                type="color"
                aria-label="自定义换色主色"
                value={color}
                onChange={(event) => {
                  setRecolorParams({ color: event.target.value });
                }}
                className="absolute inset-0 size-10 -translate-x-1 -translate-y-1 cursor-pointer border-0 bg-transparent p-0"
              />
            </span>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            方式
            <Select
              value={mode}
              onValueChange={(value) => {
                setRecolorParams({ mode: value as RecolorModeValue });
              }}
            >
              <SelectTrigger aria-label="换色方式" className="h-7 w-28 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RECOLOR_MODES.map((item) => (
                  <SelectItem key={item.id} value={item.id} className="text-xs">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="flex min-w-48 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
            强度
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(strength * 100)}
              aria-label="换色强度"
              onChange={(event) => {
                setRecolorParams({
                  strength: Number.parseInt(event.target.value, 10) / 100,
                });
              }}
              className="range-slider min-w-24 flex-1"
            />
            <span className="w-9 font-mono text-[11px] tabular-nums text-foreground">
              {Math.round(strength * 100)}%
            </span>
          </label>
        </div>

        <div className="relative grid min-h-56 place-items-center overflow-hidden rounded-md border border-border bg-canvas">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="换色后的天空"
              className="max-h-[46vh] w-full object-contain"
            />
          ) : (
            <span className="p-6 text-sm text-muted-foreground">
              {error ?? "正在生成换色预览…"}
            </span>
          )}
          {busy ? (
            <div className="absolute inset-0 grid place-items-center bg-canvas/60">
              <span className="flex items-center gap-2 rounded-md bg-card px-3 py-1.5 text-xs text-foreground shadow-card">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                正在重算…
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <Badge variant="secondary">{activeMode?.label ?? mode}</Badge>
          {preview ? (
            <>
              <span className="font-mono tabular-nums">
                {String(preview.width)}×{String(preview.height)}
              </span>
              <span className="font-mono tabular-nums">{formatBytes(preview.bytes)}</span>
              {preview.changed ? null : <Badge variant="outline">颜色未变化</Badge>}
            </>
          ) : null}
          {error ? <span className="text-destructive">{error}</span> : null}
        </div>

        <DialogFooter className="items-center justify-between gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">
            预览不会改动当前图片；点击「确定」应用换色后再继续转换或打包
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              onClick={requestReset}
              disabled={busy}
            >
              <RotateCcw aria-hidden="true" />
              还原原色
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                closeRecolor();
              }}
            >
              取消
            </Button>
            <Button
              onClick={requestApply}
              disabled={busy || !preview}
            >
              确定
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      <Dialog
        open={confirmKind !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmKind(null);
        }}
      >
        <DialogContent className="w-[min(92vw,26rem)] max-w-none">
          <DialogHeader>
            <DialogTitle>{confirmKind === "reset" ? "还原原色会重置画布" : "应用换色会重置画布"}</DialogTitle>
            <DialogDescription>
              当前画布已有图层或修改。{confirmKind === "reset" ? "还原原色" : "应用换色"}会清空已添加的素材、图层修改与历史记录，且无法撤销。是否继续？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmKind(null);
              }}
            >
              取消
            </Button>
            <Button onClick={runConfirmed}>
              {confirmKind === "reset" ? "还原并重置画布" : "确定并重置画布"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
