import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  History,
  ImagePlus,
  Layers,
  Redo2,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { useWorkspaceStore } from "../store";
import {
  LAYER_BLEND_MODES,
  MAX_LAYERS,
  type LayerBlendValue,
  type LayerSpec,
} from "../types";

import { TextLayerEditor } from "./TextLayerEditor";

function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onPreview,
  onCommit,
  ariaLabel,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onPreview: (value: number) => void;
  onCommit?: () => void;
  ariaLabel: string;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <label className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(event) => {
            onPreview(Number.parseFloat(event.target.value));
          }}
          onPointerUp={
            onCommit
              ? () => {
                  onCommit();
                }
              : undefined
          }
          onKeyUp={
            onCommit
              ? () => {
                  onCommit();
                }
              : undefined
          }
          className="range-slider min-w-0 flex-1"
        />
        <span className="w-12 shrink-0 text-right font-mono text-[11px] tabular-nums text-foreground">
          {suffix ? `${String(value)}${suffix}` : String(value)}
        </span>
      </span>
    </label>
  );
}

/**
 * 左侧「图层」卡片：添加/管理图片图层、选中层的变换/混合/边缘参数。
 */
export function LayersCardContent(): React.JSX.Element {
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const kind = useWorkspaceStore((state) => state.kind);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const layerSpace = useWorkspaceStore((state) => state.layerSpace);
  const convert = useWorkspaceStore((state) => state.convert);
  const layers = useWorkspaceStore((state) => state.layers);
  const selectedLayerId = useWorkspaceStore((state) => state.selectedLayerId);
  const layerBusy = useWorkspaceStore((state) => state.layerBusy);
  const layerError = useWorkspaceStore((state) => state.layerError);
  const addLayerFromDialog = useWorkspaceStore((state) => state.addLayerFromDialog);
  const addTextLayer = useWorkspaceStore((state) => state.addTextLayer);
  const removeLayer = useWorkspaceStore((state) => state.removeLayer);
  const updateLayer = useWorkspaceStore((state) => state.updateLayer);
  const updateLayerEdge = useWorkspaceStore((state) => state.updateLayerEdge);
  const commitLayerChange = useWorkspaceStore((state) => state.commitLayerChange);
  const selectLayer = useWorkspaceStore((state) => state.selectLayer);
  const moveLayerOrder = useWorkspaceStore((state) => state.moveLayerOrder);
  const reorderLayer = useWorkspaceStore((state) => state.reorderLayer);

  const [dragId, setDragId] = React.useState<string | null>(null);
  const [dropTarget, setDropTarget] = React.useState<string | null>(null);

  const panorama =
    Boolean(imagePath) &&
    (kind === "equirectangular" || inspect?.kind === "equirectangular");
  const sheet = layerSpace === "sheet";
  const sheetReady = Boolean(convert?.sky_path);
  const usable = Boolean(imagePath) && (sheet ? sheetReady : panorama);
  const selected = layers.find((layer) => layer.id === selectedLayerId) ?? null;
  const topDown = [...layers].reverse();

  const commit = (layer: LayerSpec, label: string): void => {
    commitLayerChange(`${label}：${layer.name}`);
  };

  if (!usable) {
    return (
      <p className="rounded-md border border-dashed border-border bg-input/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
        {sheet
          ? "六面图整图尚未生成。请先点击工具栏「转换预览」生成六面图，再在整图上添加和调整图层；也可切换到 2:1 全景图编辑。"
          : "图层编辑仅支持 360° 全景图（2:1）或生成后的六面图整图（3:2）。请先导入全景图，并将「图片设置」中的图片类型设为自动检测或 360° 全景图。"}
      </p>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {sheet ? "六面图整图（3:2）" : "全景图（2:1）"} · 图层 {layers.length}/{MAX_LAYERS}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            className="h-6 px-2 text-[11px]"
            disabled={layerBusy || layers.length >= MAX_LAYERS}
            onClick={() => {
              void addLayerFromDialog();
            }}
            data-tour="layer-add"
          >
            <ImagePlus className="size-3" aria-hidden="true" />
            添加图片
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="h-6 px-2 text-[11px]"
            disabled={layerBusy || layers.length >= MAX_LAYERS}
            onClick={addTextLayer}
            data-tour="layer-add-text"
          >
            <Type className="size-3" aria-hidden="true" />
            添加文字
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        {topDown.length === 0 ? (
          <p className="rounded-md border border-dashed border-border bg-input/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
            还没有图层。可添加带透明通道的 PNG（人物剪影、月亮、浮空岛等）或纯文字图层（支持本地字体与 PS 风格文字特效）；在预览区「图层」视图里拖动、缩放和旋转它们，支持 2:1 全景图与生成后的六面图整图（3:2）。
          </p>
        ) : null}

        {topDown.map((layer) => {
          const index = layers.findIndex((item) => item.id === layer.id);
          const active = layer.id === selectedLayerId;
          return (
            <div
              key={layer.id}
              draggable
              onDragStart={(event) => {
                setDragId(layer.id);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", layer.id);
              }}
              onDragOver={(event) => {
                if (!dragId || dragId === layer.id) return;
                event.preventDefault();
                setDropTarget(layer.id);
              }}
              onDragLeave={() => {
                setDropTarget((current) => (current === layer.id ? null : current));
              }}
              onDrop={(event) => {
                event.preventDefault();
                const dragged = dragId || event.dataTransfer.getData("text/plain");
                if (dragged && dragged !== layer.id) reorderLayer(dragged, layer.id);
                setDragId(null);
                setDropTarget(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDropTarget(null);
              }}
              onClick={() => {
                selectLayer(layer.id);
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-xs transition-colors",
                active
                  ? "border-ring bg-accent text-foreground"
                  : "border-border bg-panel text-muted-foreground hover:border-border-strong",
                dropTarget === layer.id && "ring-1 ring-primary/60",
                dragId === layer.id && "opacity-60",
              )}
            >
              <GripVertical
                className="size-3.5 shrink-0 cursor-grab text-muted-foreground"
                aria-hidden="true"
              />
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={layer.visible ? `隐藏图层 ${layer.name}` : `显示图层 ${layer.name}`}
                aria-pressed={layer.visible}
                onClick={(event) => {
                  event.stopPropagation();
                  updateLayer(layer.id, { visible: !layer.visible });
                  commit(layer, layer.visible ? "隐藏图层" : "显示图层");
                }}
              >
                {layer.visible ? (
                  <Eye className="size-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="size-3.5" aria-hidden="true" />
                )}
              </button>
              <span className="preview-checker flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border">
                {layer.kind === "text" ? (
                  <Type className="size-3.5 text-primary" aria-hidden="true" />
                ) : (
                  <img
                    src={layer.imageUrl}
                    alt=""
                    draggable={false}
                    className="size-full object-contain"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate" title={layer.name}>
                {layer.name}
              </span>
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                aria-label={`上移图层 ${layer.name}`}
                disabled={index >= layers.length - 1}
                onClick={(event) => {
                  event.stopPropagation();
                  moveLayerOrder(layer.id, 1);
                }}
              >
                <ArrowUp className="size-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                aria-label={`下移图层 ${layer.name}`}
                disabled={index <= 0}
                onClick={(event) => {
                  event.stopPropagation();
                  moveLayerOrder(layer.id, -1);
                }}
              >
                <ArrowDown className="size-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                aria-label={`删除图层 ${layer.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  removeLayer(layer.id);
                }}
              >
                <Trash2 className="size-3" aria-hidden="true" />
              </button>
            </div>
          );
        })}

        <div className="flex items-center gap-1.5 rounded-md border border-dashed border-border bg-input/50 px-1.5 py-1 text-[11px] text-muted-foreground">
          <Layers className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">背景（底图）</span>
          <Badge variant="outline" className="ml-auto">
            最底层
          </Badge>
        </div>
      </div>

      {layerError ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
          {layerError}
        </p>
      ) : null}

      {selected ? (
        <>
          {selected.kind === "text" && selected.text ? (
            <TextLayerEditor layer={selected} />
          ) : null}

          <div className="space-y-1.5 rounded-md border border-border/75 bg-muted/35 p-2.5">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              变换 · {selected.name}
            </h3>
            <SliderField
              label="经度"
              ariaLabel="图层经度"
              value={Math.round(selected.lon)}
              min={0}
              max={360}
              suffix="°"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayer(selected.id, { lon: value });
              }}
              onCommit={() => {
                commit(selected, "移动图层");
              }}
            />
            <SliderField
              label="纬度"
              ariaLabel="图层纬度"
              value={Math.round(selected.lat)}
              min={-90}
              max={90}
              suffix="°"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayer(selected.id, { lat: value });
              }}
              onCommit={() => {
                commit(selected, "移动图层");
              }}
            />
            <SliderField
              label="宽度"
              ariaLabel="图层角宽度"
              value={Math.round(selected.widthDeg)}
              min={1}
              max={360}
              suffix="°"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayer(selected.id, { widthDeg: value });
              }}
              onCommit={() => {
                commit(selected, "缩放图层");
              }}
            />
            <SliderField
              label="旋转"
              ariaLabel="图层旋转角"
              value={Math.round(selected.rotation)}
              min={-180}
              max={180}
              suffix="°"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayer(selected.id, { rotation: value });
              }}
              onCommit={() => {
                commit(selected, "旋转图层");
              }}
            />
            <div className="flex items-center justify-between gap-3 pt-0.5">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch
                  checked={selected.flipH}
                  disabled={layerBusy}
                  aria-label="水平翻转图层"
                  onCheckedChange={(checked) => {
                    updateLayer(selected.id, { flipH: checked });
                    commit(selected, "翻转图层");
                  }}
                />
                水平翻转
              </label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch
                  checked={selected.flipV}
                  disabled={layerBusy}
                  aria-label="垂直翻转图层"
                  onCheckedChange={(checked) => {
                    updateLayer(selected.id, { flipV: checked });
                    commit(selected, "翻转图层");
                  }}
                />
                垂直翻转
              </label>
            </div>
          </div>

          <div className="space-y-1.5 rounded-md border border-border/75 bg-muted/35 p-2.5">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              混合与不透明度
            </h3>
            <div className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
              <Label htmlFor="layer-blend" className="text-xs font-normal text-muted-foreground">
                混合模式
              </Label>
              <Select
                value={selected.blend}
                disabled={layerBusy}
                onValueChange={(value) => {
                  updateLayer(selected.id, { blend: value as LayerBlendValue });
                  commit(selected, "混合模式");
                }}
              >
                <SelectTrigger id="layer-blend" aria-label="图层混合模式" className="h-6 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LAYER_BLEND_MODES.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="text-xs">
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <SliderField
              label="不透明度"
              ariaLabel="图层不透明度"
              value={Math.round(selected.opacity * 100)}
              min={0}
              max={100}
              suffix="%"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayer(selected.id, { opacity: value / 100 });
              }}
              onCommit={() => {
                commit(selected, "图层不透明度");
              }}
            />
          </div>

          <div className="space-y-1.5 rounded-md border border-border/75 bg-muted/35 p-2.5">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              边缘处理
            </h3>
            <div className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
              <span>描边颜色</span>
              <span className="flex items-center gap-2">
                <span className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border-strong">
                  <input
                    type="color"
                    aria-label="描边颜色"
                    value={selected.edge.strokeColor}
                    disabled={layerBusy}
                    onChange={(event) => {
                      updateLayerEdge(selected.id, { strokeColor: event.target.value });
                      commit(selected, "描边颜色");
                    }}
                    className="absolute inset-0 size-10 -translate-x-1 -translate-y-1 cursor-pointer border-0 bg-transparent p-0"
                  />
                </span>
                <Input
                  value={selected.edge.strokeColor}
                  readOnly
                  aria-label="描边颜色值"
                  className="h-6 font-mono text-[11px] uppercase"
                />
              </span>
            </div>
            <SliderField
              label="内描边"
              ariaLabel="边缘内描边"
              value={Math.round(selected.edge.strokePx * 10) / 10}
              min={0}
              max={16}
              step={0.5}
              suffix="px"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayerEdge(selected.id, { strokePx: value });
              }}
              onCommit={() => {
                commit(selected, "边缘描边");
              }}
            />
            <SliderField
              label="内缩"
              ariaLabel="边缘内缩"
              value={Math.round(selected.edge.erodePx * 10) / 10}
              min={0}
              max={8}
              step={0.5}
              suffix="px"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayerEdge(selected.id, { erodePx: value });
              }}
              onCommit={() => {
                commit(selected, "边缘内缩");
              }}
            />
            <SliderField
              label="羽化"
              ariaLabel="边缘羽化"
              value={Math.round(selected.edge.blurPx * 10) / 10}
              min={0}
              max={12}
              step={0.5}
              suffix="px"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayerEdge(selected.id, { blurPx: value });
              }}
              onCommit={() => {
                commit(selected, "边缘羽化");
              }}
            />
            <SliderField
              label="加深"
              ariaLabel="边缘加深"
              value={Math.round(selected.edge.darken * 100)}
              min={0}
              max={100}
              suffix="%"
              disabled={layerBusy}
              onPreview={(value) => {
                updateLayerEdge(selected.id, { darken: value / 100 });
              }}
              onCommit={() => {
                commit(selected, "边缘加深");
              }}
            />
            <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>去白边（边缘去色污染）</span>
              <Switch
                checked={selected.edge.decontaminate}
                disabled={layerBusy}
                aria-label="边缘去白边"
                onCheckedChange={(checked) => {
                  updateLayerEdge(selected.id, { decontaminate: checked });
                  commit(selected, "去白边");
                }}
              />
            </label>
          </div>
        </>
      ) : layers.length > 0 ? (
        <p className="rounded-md border border-dashed border-border bg-input/60 p-2.5 text-[11px] text-muted-foreground">
          选中一个图层以编辑它的位置、尺寸、旋转、混合与边缘参数。
        </p>
      ) : null}
    </>
  );
}

/** 左侧「历史记录」卡片：类似 PS / paint.net 的步骤列表，可点击跳转任意历史。 */
export function HistoryCardContent(): React.JSX.Element {
  const history = useWorkspaceStore((state) => state.layerHistory);
  const historyIndex = useWorkspaceStore((state) => state.historyIndex);
  const jumpHistory = useWorkspaceStore((state) => state.jumpHistory);
  const undoHistory = useWorkspaceStore((state) => state.undoHistory);
  const redoHistory = useWorkspaceStore((state) => state.redoHistory);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <History className="size-3.5" aria-hidden="true" />
          共 {history.length} 步 · 当前 {history.length === 0 ? 0 : historyIndex + 1}
        </span>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-[11px]"
            disabled={historyIndex <= 0}
            onClick={undoHistory}
            aria-label="撤销"
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 className="size-3" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-[11px]"
            disabled={historyIndex >= history.length - 1}
            onClick={redoHistory}
            aria-label="重做"
            title="重做 (Ctrl+Y)"
          >
            <Redo2 className="size-3" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {history.length === 0 ? (
        <p className="rounded-md border border-dashed border-border bg-input/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
          添加图层或调整参数后，这里会记录每一步。点击任意一步即可回溯到当时的画面，也可以继续修改或重新应用。
        </p>
      ) : (
        <ol className="max-h-56 space-y-0.5 overflow-y-auto">
          {history.map((entry, index) => {
            const active = index === historyIndex;
            const future = index > historyIndex;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => {
                    jumpHistory(index);
                  }}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[11px] transition-colors",
                    active
                      ? "border-ring bg-accent text-foreground"
                      : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                    future && "opacity-55",
                  )}
                >
                  <span className="w-5 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  {entry.applied ? (
                    <Badge variant="success" className="shrink-0">
                      已应用
                    </Badge>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
