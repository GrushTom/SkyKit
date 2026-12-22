import {
  Check,
  Loader2,
  Redo2,
  RotateCw,
  Undo2,
  X,
} from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  clamp,
  layerBoxPercent,
  layerUvRect,
  moveLayerByPixels,
  normalizeLon,
  pointerAngleDeg,
  rotateByPointer,
  scaleWidthByRadius,
  wrapOffsets,
} from "@/lib/layers-math";
import { ensureLocalFont } from "@/lib/local-fonts";
import { drawTextLayer, textLayerAspect } from "@/lib/text-layer-render";
import { cn } from "@/lib/utils";

import { isLayerDirty, useWorkspaceStore } from "../store";
import { faceLabel, type LayerSpec, type LayerTextSettings } from "../types";

type Corner = "nw" | "ne" | "se" | "sw";
type DragMode = "move" | "scale" | "rotate";

const HANDLE_POSITIONS: Record<Corner, React.CSSProperties> = {
  nw: { left: -5, top: -5 },
  ne: { right: -5, top: -5 },
  se: { right: -5, bottom: -5 },
  sw: { left: -5, bottom: -5 },
};

const CORNER_CURSORS: Record<Corner, string> = {
  nw: "nwse-resize",
  ne: "nesw-resize",
  se: "nwse-resize",
  sw: "nesw-resize",
};

interface DragSession {
  mode: DragMode;
  layerId: string;
  layerName: string;
  startLon: number;
  startLat: number;
  startWidthDeg: number;
  startRotation: number;
  startRadiusPx: number;
  startAngleDeg: number;
  centerX: number;
  centerY: number;
  startX: number;
  startY: number;
  boxWidth: number;
  boxHeight: number;
}

function useTextFamily(layer: LayerSpec): string {
  const fallback = layer.kind === "text" ? layer.text?.fontFamily.trim() || "sans-serif" : "sans-serif";
  const fontPath = layer.kind === "text" ? (layer.text?.fontPath ?? "") : "";
  const [loaded, setLoaded] = React.useState<{ path: string; family: string } | null>(null);

  React.useEffect(() => {
    let alive = true;
    if (!fontPath) return undefined;
    void ensureLocalFont(fontPath).then((alias) => {
      if (alive) setLoaded({ path: fontPath, family: alias ?? fallback });
    });
    return () => {
      alive = false;
    };
  }, [fontPath, fallback]);

  return fontPath && loaded?.path === fontPath ? loaded.family : fallback;
}

function LayerTextCanvas({
  text,
  family,
}: {
  text: LayerTextSettings;
  family: string;
}): React.JSX.Element {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    const draw = (): void => {
      if (!alive) return;
      drawTextLayer(canvas, text, family);
    };
    draw();
    void document.fonts.ready.then(draw).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [text, family]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="文字图层预览"
      className="pointer-events-none size-full object-fill"
    />
  );
}

interface LayerNodeProps {
  layer: LayerSpec;
  sheet: boolean;
  canvasAspect: number;
  selected: boolean;
  layerBusy: boolean;
  onBeginDrag: (
    event: React.PointerEvent<HTMLElement>,
    layer: LayerSpec,
    mode: DragMode,
  ) => void;
}

function LayerNode({
  layer,
  sheet,
  canvasAspect,
  selected,
  layerBusy,
  onBeginDrag,
}: LayerNodeProps): React.JSX.Element {
  const family = useTextFamily(layer);
  const isText = layer.kind === "text" && Boolean(layer.text);
  const layerAspect =
    isText && layer.text ? textLayerAspect(layer.text, family) : layer.aspect;
  const rect = layerUvRect({
    lon: layer.lon,
    lat: layer.lat,
    widthDeg: layer.widthDeg,
    aspect: layerAspect,
    canvasAspect,
    wrap: !sheet,
  });
  const offsets = sheet ? [0] : wrapOffsets(rect);
  const scaleX = layer.flipH ? -1 : 1;
  const scaleY = layer.flipV ? -1 : 1;
  const transform = `rotate(${String(layer.rotation)}deg) scaleX(${String(scaleX)}) scaleY(${String(scaleY)})`;

  return (
    <>
      {offsets.map((offset) => {
        const box = layerBoxPercent(rect, offset);
        const primary = offset === 0;
        return (
          <div
            key={`${layer.id}:${String(offset)}`}
            data-layer-id={layer.id}
            data-layer-primary={primary ? "true" : "false"}
            data-selected={selected ? "true" : "false"}
            className={cn(
              "absolute touch-none",
              layerBusy ? "cursor-wait" : "cursor-move",
            )}
            style={{
              left: `${String(box.left)}%`,
              top: `${String(box.top)}%`,
              width: `${String(box.width)}%`,
              height: `${String(box.height)}%`,
              transform,
              transformOrigin: "50% 50%",
              opacity: layer.opacity,
              mixBlendMode: layer.blend,
            }}
            onPointerDown={(event) => {
              onBeginDrag(event, layer, "move");
            }}
          >
            {isText && layer.text ? (
              <LayerTextCanvas text={layer.text} family={family} />
            ) : (
              <img
                src={layer.imageUrl}
                alt={layer.name}
                draggable={false}
                className="pointer-events-none size-full object-fill"
              />
            )}
            {primary && selected ? (
              <div className="pointer-events-none absolute inset-0 border border-primary">
                {(["nw", "ne", "se", "sw"] as const).map((corner) => (
                  <span
                    key={corner}
                    role="presentation"
                    onPointerDown={(event) => {
                      onBeginDrag(event, layer, "scale");
                    }}
                    style={{
                      ...HANDLE_POSITIONS[corner],
                      cursor: CORNER_CURSORS[corner],
                    }}
                    className="pointer-events-auto absolute size-2.5 rounded-[2px] border border-primary bg-background shadow"
                  />
                ))}
                <button
                  type="button"
                  aria-label="旋转图层（按住 Shift 吸附 15°）"
                  title="旋转（Shift 吸附 15°）"
                  onPointerDown={(event) => {
                    onBeginDrag(event, layer, "rotate");
                  }}
                  style={{ top: -30 }}
                  className="pointer-events-auto absolute left-1/2 flex size-6 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-primary bg-background text-primary shadow active:cursor-grabbing"
                >
                  <RotateCw className="size-3" aria-hidden="true" />
                </button>
                <span
                  className="absolute left-1/2 -translate-x-1/2 rounded-[2px] bg-primary"
                  style={{ top: -6, width: 1, height: 6 }}
                  aria-hidden="true"
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

/** 把画布（按宽高比 aspect）贴合可用区域（保留 12px 内边距）。 */
function useFitBox(canvasAspect: number): {
  containerRef: React.RefObject<HTMLDivElement | null>;
  width: number;
  height: number;
} {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [size, setSize] = React.useState({ width: 0, height: 0 });

  React.useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = (): void => {
      const availableWidth = Math.max(120, element.clientWidth - 24);
      const availableHeight = Math.max(80, element.clientHeight - 24);
      const width = Math.floor(Math.min(availableWidth, availableHeight * canvasAspect));
      const height = Math.floor(width / canvasAspect);
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [canvasAspect]);

  return { containerRef, width: size.width, height: size.height };
}

/**
 * 平面图层编辑画布（支持两种底图）：
 * - 全景 2:1（layerBaseUrl）：等距柱状底图，横向经度环绕；
 * - 六面图整图 3:2（sheetBaseUrl）：生成后的 sky 贴图快照，横向不环绕、越界裁剪；
 * - 图层按经纬度投影为 DOM 叠层（所见即所得），拖动平移、四角等比缩放、顶部手柄旋转；
 * - 所有交互只修改草稿，点「确定」才调用后端合成并重新生成天空。
 */
export function LayerEditorCanvas(): React.JSX.Element {
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
  const layerBaseUrl = useWorkspaceStore((state) => state.layerBaseUrl);
  const sheetBaseUrl = useWorkspaceStore((state) => state.sheetBaseUrl);
  const layerSpace = useWorkspaceStore((state) => state.layerSpace);
  const convert = useWorkspaceStore((state) => state.convert);
  const kind = useWorkspaceStore((state) => state.kind);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const layers = useWorkspaceStore((state) => state.layers);
  const appliedLayers = useWorkspaceStore((state) => state.appliedLayers);
  const selectedLayerId = useWorkspaceStore((state) => state.selectedLayerId);
  const historyIndex = useWorkspaceStore((state) => state.historyIndex);
  const historyLength = useWorkspaceStore((state) => state.layerHistory.length);
  const layerBusy = useWorkspaceStore((state) => state.layerBusy);
  const layerError = useWorkspaceStore((state) => state.layerError);
  const selectLayer = useWorkspaceStore((state) => state.selectLayer);
  const updateLayer = useWorkspaceStore((state) => state.updateLayer);
  const commitLayerChange = useWorkspaceStore((state) => state.commitLayerChange);
  const undoHistory = useWorkspaceStore((state) => state.undoHistory);
  const redoHistory = useWorkspaceStore((state) => state.redoHistory);
  const applyLayers = useWorkspaceStore((state) => state.applyLayers);
  const discardDraft = useWorkspaceStore((state) => state.discardDraft);
  const setLayerSpace = useWorkspaceStore((state) => state.setLayerSpace);
  const prepareSheetBase = useWorkspaceStore((state) => state.prepareSheetBase);
  const convertImage = useWorkspaceStore((state) => state.convertImage);

  const sheet = layerSpace === "sheet";
  const aspect = sheet ? 1.5 : 2;
  const { containerRef, width, height } = useFitBox(aspect);
  const canvasRef = React.useRef<HTMLDivElement | null>(null);

  const panorama =
    kind === "equirectangular" || inspect?.kind === "equirectangular";
  const sheetReady = Boolean(convert?.sky_path);
  const baseUrl = sheet ? sheetBaseUrl : (layerBaseUrl ?? imageUrl);
  const selectedLayer = layers.find((item) => item.id === selectedLayerId) ?? null;
  const dirty = isLayerDirty({ layers, appliedLayers });
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < historyLength - 1;

  // 六面图整图底图是生成结果的快照；进入整图编辑视图时若还没准备好，自动生成一次。
  React.useEffect(() => {
    if (sheet && sheetReady && !sheetBaseUrl && !layerBusy) {
      void prepareSheetBase(true);
    }
  }, [sheet, sheetReady, sheetBaseUrl, layerBusy, prepareSheetBase]);

  const beginDrag = React.useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      layer: LayerSpec,
      mode: DragMode,
    ): void => {
      event.preventDefault();
      event.stopPropagation();
      if (layerBusy) return;
      const state = useWorkspaceStore.getState();
      state.selectLayer(layer.id);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const primary = canvas.querySelector<HTMLElement>(
        `[data-layer-primary="true"][data-layer-id="${CSS.escape(layer.id)}"]`,
      );
      if (!primary) return;
      const rect = primary.getBoundingClientRect();
      const boxRect = canvas.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const session: DragSession = {
        mode,
        layerId: layer.id,
        layerName: layer.name,
        startLon: layer.lon,
        startLat: layer.lat,
        startWidthDeg: layer.widthDeg,
        startRotation: layer.rotation,
        startRadiusPx: Math.hypot(event.clientX - centerX, event.clientY - centerY),
        startAngleDeg: pointerAngleDeg(centerX, centerY, event.clientX, event.clientY),
        centerX,
        centerY,
        startX: event.clientX,
        startY: event.clientY,
        boxWidth: boxRect.width,
        boxHeight: boxRect.height,
      };

      const handleMove = (moveEvent: PointerEvent): void => {
        const current = useWorkspaceStore.getState();
        const target = current.layers.find((item) => item.id === session.layerId);
        if (!target) return;
        if (session.mode === "move") {
          const next = moveLayerByPixels(
            { lon: session.startLon, lat: session.startLat },
            moveEvent.clientX - session.startX,
            moveEvent.clientY - session.startY,
            session.boxWidth,
            session.boxHeight,
            !sheet,
          );
          current.updateLayer(session.layerId, next);
        } else if (session.mode === "scale") {
          const radius = Math.hypot(
            moveEvent.clientX - session.centerX,
            moveEvent.clientY - session.centerY,
          );
          current.updateLayer(session.layerId, {
            widthDeg: scaleWidthByRadius(
              session.startWidthDeg,
              session.startRadiusPx,
              radius,
            ),
          });
        } else {
          const angle = pointerAngleDeg(
            session.centerX,
            session.centerY,
            moveEvent.clientX,
            moveEvent.clientY,
          );
          current.updateLayer(session.layerId, {
            rotation: rotateByPointer(
              session.startRotation,
              session.startAngleDeg,
              angle,
              moveEvent.shiftKey ? 15 : 0,
            ),
          });
        }
      };

      const handleUp = (): void => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        const label =
          session.mode === "move"
            ? `移动图层：${session.layerName}`
            : session.mode === "scale"
              ? `缩放图层：${session.layerName}`
              : `旋转图层：${session.layerName}`;
        useWorkspaceStore.getState().commitLayerChange(label);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [layerBusy, sheet],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redoHistory();
      else undoHistory();
      return;
    }
    if (modifier && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redoHistory();
      return;
    }
    if (!selectedLayer) return;
    const step = event.shiftKey ? 5 : 1;
    const nextLon = (raw: number): number =>
      sheet ? clamp(raw, 0, 360) : normalizeLon(raw);
    let next: Partial<LayerSpec> | null = null;
    if (event.key === "ArrowLeft") {
      next = { lon: nextLon(selectedLayer.lon - step) };
    } else if (event.key === "ArrowRight") {
      next = { lon: nextLon(selectedLayer.lon + step) };
    } else if (event.key === "ArrowUp") {
      next = { lat: Math.min(90, selectedLayer.lat + step) };
    } else if (event.key === "ArrowDown") {
      next = { lat: Math.max(-90, selectedLayer.lat - step) };
    }
    if (next) {
      event.preventDefault();
      updateLayer(selectedLayer.id, next);
      commitLayerChange(`移动图层：${selectedLayer.name}`);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 图层编辑工具条 */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-background/85 px-3 select-none">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className="flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-input p-0.5"
            role="group"
            aria-label="图层编辑底图"
            data-tour="layer-space"
          >
            <Button
              size="sm"
              variant={!sheet ? "secondary" : "ghost"}
              aria-pressed={!sheet}
              disabled={layerBusy || sheet || !panorama}
              className="h-6 px-2 text-[11px]"
              title={panorama ? "在 2:1 全景图上编辑（横向环绕）" : "仅 360° 全景图（2:1）可用"}
              onClick={() => {
                void setLayerSpace("panorama");
              }}
            >
              全景 2:1
            </Button>
            <Button
              size="sm"
              variant={sheet ? "secondary" : "ghost"}
              aria-pressed={sheet}
              disabled={layerBusy || sheet || !sheetReady}
              className="h-6 px-2 text-[11px]"
              title={
                sheetReady
                  ? "在生成后的六面图整图（3:2）上编辑（不环绕）"
                  : "请先点击「转换预览」生成六面图"
              }
              onClick={() => {
                void setLayerSpace("sheet");
              }}
            >
              六面图整图 3:2
            </Button>
          </div>
          <span className="hidden truncate text-[11px] text-muted-foreground 2xl:inline">
            {sheet
              ? "整图空间不环绕，图层越界会被裁剪 · 拖动移动 · 四角缩放 · 顶部旋转"
              : "拖动移动 · 四角等比缩放 · 顶部手柄旋转（Shift 吸附 15°）· 方向键微调"}
          </span>
          {dirty ? (
            <Badge variant="warning">有未应用修改</Badge>
          ) : layers.length > 0 ? (
            <Badge variant="success">已应用</Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-[11px]"
            disabled={!canUndo}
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
            disabled={!canRedo}
            onClick={redoHistory}
            aria-label="重做"
            title="重做 (Ctrl+Y)"
          >
            <Redo2 className="size-3" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="h-6 px-2 text-[11px]"
            disabled={layerBusy}
            onClick={discardDraft}
            title="回到最近一次已应用的画面"
          >
            <X className="size-3" aria-hidden="true" />
            放弃修改
          </Button>
          <Button
            size="sm"
            className="h-6 px-2 text-[11px]"
            disabled={layerBusy || !dirty}
            onClick={() => {
              void applyLayers();
            }}
            data-tour="layer-apply"
          >
            {layerBusy ? (
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-3" aria-hidden="true" />
            )}
            确定
          </Button>
        </div>
      </div>

      {layerError ? (
        <p className="mx-3 mt-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">
          {layerError}
        </p>
      ) : null}

      <div
        ref={containerRef}
        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3"
      >
        {baseUrl && width > 0 ? (
          <div
            ref={canvasRef}
            tabIndex={0}
            role="application"
            aria-label="图层编辑画布"
            data-tour="layer-canvas"
            onKeyDown={handleKeyDown}
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) selectLayer(null);
            }}
            className="relative shrink-0 overflow-hidden rounded-md border border-border bg-canvas shadow-card outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ width, height }}
          >
            <img
              src={baseUrl}
              alt={sheet ? "六面图整图底图" : "全景底图"}
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full object-fill"
            />

            {sheet ? (
              <div
                className="pointer-events-none absolute inset-0 z-[1]"
                aria-hidden="true"
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-primary/25" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-primary/25" />
                <div className="absolute inset-x-0 top-1/2 h-px bg-primary/25" />
                {(
                  [
                    ["bottom", "0%", "0%"],
                    ["top", "33.3333%", "0%"],
                    ["east", "66.6667%", "0%"],
                    ["south", "0%", "50%"],
                    ["west", "33.3333%", "50%"],
                    ["north", "66.6667%", "50%"],
                  ] as const
                ).map(([face, left, top]) => (
                  <span
                    key={face}
                    className="absolute rounded-br-sm bg-panel/75 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-muted-foreground"
                    style={{ left, top }}
                  >
                    {faceLabel(face)}
                  </span>
                ))}
              </div>
            ) : null}

            {layers.map((layer) =>
              layer.visible ? (
                <LayerNode
                  key={layer.id}
                  layer={layer}
                  sheet={sheet}
                  canvasAspect={aspect}
                  selected={layer.id === selectedLayerId}
                  layerBusy={layerBusy}
                  onBeginDrag={beginDrag}
                />
              ) : null,
            )}

            {layers.length === 0 ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="rounded-md border border-border bg-panel/85 px-3 py-1.5 text-[11px] text-muted-foreground shadow-hud backdrop-blur">
                  在左侧「图层」卡片添加图片图层后，即可在这里拖动、缩放、旋转
                </span>
              </div>
            ) : null}
          </div>
        ) : sheet && !sheetReady ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <p className="text-[11px] text-muted-foreground">
              尚未生成六面图，请先点击「转换预览」生成六面图后再在此整图上编辑
            </p>
            <Button
              size="sm"
              variant="secondary"
              disabled={layerBusy}
              onClick={() => {
                void convertImage();
              }}
            >
              立即转换
            </Button>
          </div>
        ) : sheet && layerBusy ? (
          <p className="text-[11px] text-muted-foreground">正在准备六面图整图…</p>
        ) : (
          <p className="text-[11px] text-muted-foreground">正在准备画布…</p>
        )}
      </div>
    </div>
  );
}
