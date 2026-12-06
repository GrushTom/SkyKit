import { ImageIcon, Loader2, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { useWorkspaceStore } from "../store";
import { faceLabel, FACE_ORDER } from "../types";

export function PreviewPanel(): React.JSX.Element {
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const convert = useWorkspaceStore((state) => state.convert);
  const skyUrl = useWorkspaceStore((state) => state.skyUrl);
  const faceUrls = useWorkspaceStore((state) => state.faceUrls);
  const task = useWorkspaceStore((state) => state.task);

  const converting = task.status === "running" && task.kind === "convert";
  const seamVariant =
    convert && convert.seam_score >= 90
      ? "success"
      : convert && convert.seam_score >= 70
        ? "warning"
        : "destructive";

  return (
    <Card className="flex h-full min-h-0 flex-col">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle>天空预览</CardTitle>
          <p className="text-xs text-muted-foreground">
            转换后在这里预览 3×2 天空贴图与六个面；Three.js 实时预览将在 Task 06 接入。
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
          <div className="preview-checker flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md border border-border p-3">
            <img
              src={(convert && skyUrl ? skyUrl : imageUrl) ?? undefined}
              alt={convert ? "转换后的天空总图" : "原始图片预览"}
              className="max-h-full max-w-full object-contain shadow-card"
            />
          </div>
        )}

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
        ) : imagePath ? (
          <p className="text-[11px] text-muted-foreground">
            点击工具栏「转换预览」生成天空贴图。
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
