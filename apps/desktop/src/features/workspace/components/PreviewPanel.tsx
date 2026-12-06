import { useMemo, useState } from "react";
import { Box, ImageIcon, Loader2, RotateCcw, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  SKY_PREVIEW_DEFAULT_OPTIONS,
  type SkyBackground,
  type SkyPreviewOptions,
} from "@/lib/sky-preview-meta";

import { useWorkspaceStore } from "../store";
import { faceLabel, FACE_ORDER } from "../types";
import { SkyPreviewCanvas } from "./SkyPreviewCanvas";

type ViewMode = "3d" | "2d";

const BACKGROUND_OPTIONS: ReadonlyArray<{ value: SkyBackground; label: string }> = [
  { value: "checker", label: "棋盘格" },
  { value: "black", label: "纯黑" },
  { value: "gradient", label: "渐变" },
];

export function PreviewPanel(): React.JSX.Element {
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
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
  /** 没有转换结果时 3D 视图没有意义，自动退回 2D 源图。 */
  const effectiveView: ViewMode = canUse3d ? viewMode : "2d";

  return (
    <Card className="flex h-full min-h-0 flex-col">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle>天空预览</CardTitle>
          <p className="text-xs text-muted-foreground">
            3D 视图使用转换后的六面贴图实时渲染；2D 视图显示 3×2 天空总图与六个面。
          </p>
        </div>
        <div className="flex items-center gap-2">
          {inspect ? <Badge variant="outline">{inspect.kind_label}</Badge> : null}
          {convert ? (
            <Badge variant={seamVariant}>接缝 {convert.seam_score.toFixed(1)}</Badge>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="relative flex min-h-0 flex-1 flex-col gap-3">
        {converting ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {task.message || "正在转换…"}
            </div>
          </div>
        ) : null}

        {!imagePath ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border-strong bg-muted/20 text-center">
            <ImageIcon className="size-10 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">还没有导入图片</p>
            <p className="max-w-xs text-xs text-muted-foreground/80">
              把图片拖入窗口任意位置，或点击工具栏「导入图片」。支持 2:1 全景图、3:2 立方体贴图模板与普通图片。
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-md border border-border bg-muted/20 p-0.5">
                <Button
                  size="sm"
                  variant={effectiveView === "3d" ? "secondary" : "ghost"}
                  aria-pressed={effectiveView === "3d"}
                  disabled={!canUse3d}
                  onClick={() => {
                    setViewMode("3d");
                  }}
                >
                  <Box className="size-4" aria-hidden="true" />
                  3D 实时预览
                </Button>
                <Button
                  size="sm"
                  variant={effectiveView === "2d" ? "secondary" : "ghost"}
                  aria-pressed={effectiveView === "2d"}
                  onClick={() => {
                    setViewMode("2d");
                  }}
                >
                  <ImageIcon className="size-4" aria-hidden="true" />
                  2D 贴图
                </Button>
              </div>
              {effectiveView === "3d" ? (
                <span className="text-[11px] text-muted-foreground">
                  拖动旋转视角 · 滚轮缩放 · 双击复位
                </span>
              ) : null}
            </div>

            {effectiveView === "3d" && canUse3d ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-muted/20 px-3 py-2">
                  <Button
                    size="sm"
                    variant="ghost"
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
                    <RotateCcw className="size-4" aria-hidden="true" />
                    重置预览
                  </Button>

                  <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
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
                      className="range-slider w-24"
                      aria-label="预览亮度"
                    />
                    <span className="w-9 tabular-nums text-foreground">{Math.round(brightness * 100)}%</span>
                  </label>

                  <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    背景
                    <Select
                      value={background}
                      onValueChange={(value) => {
                        setBackground(value as SkyBackground);
                      }}
                    >
                      <SelectTrigger className="h-7 w-24 text-xs" aria-label="预览背景">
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

                  <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    天空旋转
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={Math.round(skyRotation)}
                      onChange={(event) => {
                        setSkyRotation(Number.parseInt(event.target.value, 10));
                      }}
                      className="range-slider w-24"
                      aria-label="天空旋转角度"
                    />
                    <span className="w-10 tabular-nums text-foreground">{Math.round(skyRotation)}°</span>
                  </label>

                  <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Switch
                      checked={autoRotate}
                      onCheckedChange={setAutoRotate}
                      aria-label="自动旋转"
                    />
                    自动旋转
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Switch
                      checked={showSeams}
                      onCheckedChange={setShowSeams}
                      aria-label="显示接缝"
                    />
                    显示接缝
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Switch
                      checked={showLabels}
                      onCheckedChange={setShowLabels}
                      aria-label="方向标识"
                    />
                    方向标识
                  </label>
                </div>

                <div className="relative min-h-0 flex-1">
                  <SkyPreviewCanvas
                    faces={faceUrls}
                    options={previewOptions}
                    onError={(message) => {
                      setPreviewError(message);
                    }}
                  />
                  {previewError ? (
                    <p
                      className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-lg bg-background/85 p-2 text-[11px] text-muted-foreground"
                    >
                      {previewError}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
                <div className="preview-checker flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md border border-border p-3">
                  <img
                    src={(convert && skyUrl ? skyUrl : imageUrl) ?? undefined}
                    alt={convert ? "转换后的天空总图" : "原始图片预览"}
                    className="max-h-full max-w-full object-contain shadow-card"
                  />
                </div>

                {convert ? (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {FACE_ORDER.map((face) => (
                        <figure key={face} className="space-y-1">
                          <div className="preview-checker overflow-hidden rounded border border-border bg-muted/20">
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
                          <figcaption className="text-center text-[11px] text-muted-foreground">
                            {faceLabel(face)}
                          </figcaption>
                        </figure>
                      ))}
                    </div>

                    {convert.notes.length > 0 ? (
                      <ul className="space-y-1 rounded-md bg-muted/30 p-2 text-[11px] text-muted-foreground">
                        {convert.notes.map((note) => (
                          <li key={note} className="flex items-start gap-1.5">
                            <Sparkles className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <p className="text-[11px] text-muted-foreground">
                      天空总图 {convert.texture_width}×{convert.texture_height}，单面 {convert.face_size}px
                      {convert.supersample > 1
                        ? `，使用 ${String(convert.supersample)}× 超采样`
                        : ""}
                      。
                    </p>
                  </>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    点击工具栏「转换预览」生成天空贴图。
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
