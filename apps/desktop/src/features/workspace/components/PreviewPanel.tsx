import { Box, ImageIcon, Layers, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  SKY_PREVIEW_DEFAULT_OPTIONS,
  type SkyBackground,
  type SkyPreviewOptions,
} from "@/lib/sky-preview-meta";

import { useWorkspaceStore } from "../store";
import { faceLabel, FACE_ORDER } from "../types";
import { LayerEditorCanvas } from "./LayerEditorCanvas";
import { SkyPreviewCanvas } from "./SkyPreviewCanvas";

type ViewMode = "3d" | "2d" | "layers";

const BACKGROUND_OPTIONS: ReadonlyArray<{ value: SkyBackground; label: string }> = [
  { value: "checker", label: "棋盘格" },
  { value: "black", label: "纯黑" },
  { value: "gradient", label: "渐变" },
];

export function PreviewPanel(): React.JSX.Element {
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
  const kind = useWorkspaceStore((state) => state.kind);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const convert = useWorkspaceStore((state) => state.convert);
  const skyUrl = useWorkspaceStore((state) => state.skyUrl);
  const faceUrls = useWorkspaceStore((state) => state.faceUrls);
  const task = useWorkspaceStore((state) => state.task);

  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showSeams, setShowSeams] = useState(SKY_PREVIEW_DEFAULT_OPTIONS.showSeams);
  const [showLabels, setShowLabels] = useState(SKY_PREVIEW_DEFAULT_OPTIONS.showLabels);
  const [autoRotate, setAutoRotate] = useState(SKY_PREVIEW_DEFAULT_OPTIONS.autoRotate);
  const [brightness, setBrightness] = useState(SKY_PREVIEW_DEFAULT_OPTIONS.brightness);
  const [background, setBackground] = useState<SkyBackground>(SKY_PREVIEW_DEFAULT_OPTIONS.background);
  const [skyRotation, setSkyRotation] = useState(SKY_PREVIEW_DEFAULT_OPTIONS.skyRotation);

  const converting = task.status === "running" && task.kind === "convert";
  const seamVariant =
    convert && convert.seam_score >= 90
      ? "success"
      : convert && convert.seam_score >= 70
        ? "warning"
        : "destructive";

  const previewOptions = useMemo<Partial<SkyPreviewOptions>>(
    () => ({
      brightness,
      background,
      showSeams,
      showLabels,
      autoRotate,
      skyRotation,
    }),
    [brightness, background, showSeams, showLabels, autoRotate, skyRotation],
  );

  const canUse3d = Boolean(convert && Object.keys(faceUrls).length > 0);
  const panorama = kind === "equirectangular" || inspect?.kind === "equirectangular";
  const canUseSheet = Boolean(convert?.sky_path);
  const canUseLayers = Boolean(imagePath) && (panorama || canUseSheet);
  /** 没有转换结果时 3D 视图没有意义，自动退回 2D 源图；2:1 全景或已生成六面图时可进入图层编辑。 */
  const effectiveView: ViewMode =
    viewMode === "layers" && canUseLayers ? "layers" : canUse3d && viewMode === "3d" ? "3d" : "2d";

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-canvas">
      {/* 极简画布顶栏：视图切换 + 关键状态徽章 */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-background/85 px-3 select-none">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border border-border bg-input p-0.5">
            <Button
              size="sm"
              variant={effectiveView === "3d" ? "secondary" : "ghost"}
              aria-pressed={effectiveView === "3d"}
              disabled={!canUse3d}
              className="h-6 px-2 text-[11px]"
              onClick={() => {
                setViewMode("3d");
              }}
            >
              <Box className="size-3" aria-hidden="true" />
              3D 实时预览
            </Button>
            <Button
              size="sm"
              variant={effectiveView === "2d" ? "secondary" : "ghost"}
              aria-pressed={effectiveView === "2d"}
              className="h-6 px-2 text-[11px]"
              onClick={() => {
                setViewMode("2d");
              }}
            >
              <ImageIcon className="size-3" aria-hidden="true" />
              2D 贴图
            </Button>
            <Button
              size="sm"
              variant={effectiveView === "layers" ? "secondary" : "ghost"}
              aria-pressed={effectiveView === "layers"}
              disabled={!canUseLayers}
              className="h-6 px-2 text-[11px]"
              data-tour="layer-view"
              title={
                canUseLayers
                  ? panorama
                    ? "图层编辑器（2:1 全景 / 六面图整图 3:2）"
                    : "图层编辑器（六面图整图 3:2）"
                  : "导入 360° 全景图（2:1），或生成六面图后即可编辑图层"
              }
              onClick={() => {
                setViewMode("layers");
              }}
            >
              <Layers className="size-3" aria-hidden="true" />
              图层
            </Button>
          </div>
          {effectiveView === "3d" ? (
            <span className="hidden text-[11px] text-muted-foreground xl:inline">
              拖动旋转 · 滚轮缩放 · 双击复位
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {inspect ? <Badge variant="outline">{inspect.kind_label}</Badge> : null}
          {convert ? (
            <Badge variant={seamVariant} className="font-mono tabular-nums">
              接缝 {convert.seam_score.toFixed(1)}
            </Badge>
          ) : null}
        </div>
      </div>

      {/* 主舞台（Canvas-First 全出血暗房区域） */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {converting ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-canvas/75 backdrop-blur-xs">
            <div className="flex items-center gap-2 rounded-md border border-border-strong bg-panel px-3.5 py-2 text-xs text-foreground shadow-hud">
              <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
              {task.message || "正在转换…"}
            </div>
          </div>
        ) : null}

        {!imagePath ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-8 text-center">
            <div className="flex size-12 items-center justify-center rounded-xl border border-border bg-panel text-muted-foreground">
              <ImageIcon className="size-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-foreground/85">还没有导入图片</p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              把图片拖入窗口任意位置，或点击工具栏「导入图片」。支持 2:1 全景图、3:2 立方体贴图模板与普通图片。
            </p>
          </div>
        ) : effectiveView === "layers" && canUseLayers ? (
          <LayerEditorCanvas />
        ) : effectiveView === "3d" && canUse3d ? (
          <div className="relative min-h-0 flex-1">
            <SkyPreviewCanvas
              faces={faceUrls}
              options={previewOptions}
              onError={(message) => {
                setPreviewError(message);
              }}
            />

            {/* Luminar 风格底部悬浮 HUD 控制条 */}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
              <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 rounded-lg border border-border-strong bg-panel/90 px-3 py-1.5 shadow-hud backdrop-blur-md">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[11px] text-foreground"
                  onClick={() => {
                    setBrightness(SKY_PREVIEW_DEFAULT_OPTIONS.brightness);
                    setBackground(SKY_PREVIEW_DEFAULT_OPTIONS.background);
                    setSkyRotation(SKY_PREVIEW_DEFAULT_OPTIONS.skyRotation);
                    setShowSeams(SKY_PREVIEW_DEFAULT_OPTIONS.showSeams);
                    setShowLabels(SKY_PREVIEW_DEFAULT_OPTIONS.showLabels);
                    setAutoRotate(SKY_PREVIEW_DEFAULT_OPTIONS.autoRotate);
                    window.dispatchEvent(new CustomEvent("mcsky:preview-reset"));
                  }}
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  重置
                </Button>

                <span className="h-3.5 w-px bg-border" aria-hidden="true" />

                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  亮度
                  <input
                    type="range"
                    min={20}
                    max={300}
                    step={5}
                    value={Math.round(brightness * 100)}
                    onChange={(event) => {
                      setBrightness(Number.parseInt(event.target.value, 10) / 100);
                    }}
                    className="range-slider w-20"
                    aria-label="预览亮度"
                  />
                  <span className="w-8 font-mono text-[11px] tabular-nums text-foreground">
                    {Math.round(brightness * 100)}%
                  </span>
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  旋转
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={Math.round(skyRotation)}
                    onChange={(event) => {
                      setSkyRotation(Number.parseInt(event.target.value, 10));
                    }}
                    className="range-slider w-20"
                    aria-label="天空旋转角度"
                  />
                  <span className="w-8 font-mono text-[11px] tabular-nums text-foreground">
                    {Math.round(skyRotation)}°
                  </span>
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  背景
                  <Select
                    value={background}
                    onValueChange={(value) => {
                      setBackground(value as SkyBackground);
                    }}
                  >
                    <SelectTrigger className="h-6 w-20 text-[11px]" aria-label="预览背景">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BACKGROUND_OPTIONS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>

                <span className="h-3.5 w-px bg-border" aria-hidden="true" />

                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Switch
                    checked={autoRotate}
                    onCheckedChange={setAutoRotate}
                    aria-label="自动旋转"
                  />
                  自动旋转
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Switch
                    checked={showSeams}
                    onCheckedChange={setShowSeams}
                    aria-label="显示接缝"
                  />
                  接缝
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Switch
                    checked={showLabels}
                    onCheckedChange={setShowLabels}
                    aria-label="方向标识"
                  />
                  方位
                </label>
              </div>
            </div>

            {previewError ? (
              <p className="pointer-events-none absolute inset-x-3 top-3 z-10 rounded-md border border-warning/40 bg-panel/90 px-3 py-1.5 text-[11px] text-warning shadow-hud">
                {previewError}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
            <div className="preview-checker flex min-h-48 flex-1 items-center justify-center overflow-hidden rounded-md border border-border p-3">
              <img
                src={(convert && skyUrl ? skyUrl : imageUrl) ?? undefined}
                alt={convert ? "转换后的天空总图" : "原始图片预览"}
                className="max-h-full max-w-full object-contain shadow-card"
              />
            </div>

            {convert ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {FACE_ORDER.map((face) => (
                    <figure
                      key={face}
                      className="overflow-hidden rounded-md border border-border bg-panel"
                    >
                      <div className="preview-checker overflow-hidden">
                        {faceUrls[face] ? (
                          <img
                            src={faceUrls[face]}
                            alt={`${faceLabel(face)}贴图`}
                            className="aspect-square w-full object-cover"
                          />
                        ) : (
                          <div className="flex aspect-square items-center justify-center text-[11px] text-muted-foreground">
                            无
                          </div>
                        )}
                      </div>
                      <figcaption className="border-t border-border py-1 text-center text-[11px] text-muted-foreground">
                        {faceLabel(face)}
                      </figcaption>
                    </figure>
                  ))}
                </div>

                {convert.notes.length > 0 ? (
                  <ul className="space-y-1 rounded-md border border-border bg-panel px-3 py-2 text-[11px] text-muted-foreground">
                    {convert.notes.map((note) => (
                      <li key={note} className="flex items-start gap-1.5">
                        <Sparkles className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden="true" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  天空总图 {convert.texture_width}×{convert.texture_height} · 单面 {convert.face_size}px
                  {convert.supersample > 1 ? ` · ${String(convert.supersample)}× 超采样` : ""}
                </p>
              </div>
            ) : (
              <p className="text-center text-[11px] text-muted-foreground">
                点击工具栏「转换预览」生成 OptiFine 天空贴图与 3D 预览。
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
