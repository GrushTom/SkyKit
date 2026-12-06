import { AlertTriangle, ImageIcon, Info } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

import { useWorkspaceStore } from "../store";
import {
  FACE_SIZES,
  formatPercent,
  IMAGE_KINDS,
  type FaceSize,
  type ImageKindValue,
} from "../types";

export function LeftPanel(): React.JSX.Element {
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const imageLoading = useWorkspaceStore((state) => state.imageLoading);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const kind = useWorkspaceStore((state) => state.kind);
  const faceSize = useWorkspaceStore((state) => state.faceSize);
  const initError = useWorkspaceStore((state) => state.initError);
  const importFromDialog = useWorkspaceStore((state) => state.importFromDialog);
  const setKind = useWorkspaceStore((state) => state.setKind);
  const setFaceSize = useWorkspaceStore((state) => state.setFaceSize);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      <Card>
        <CardHeader>
          <CardTitle>导入与图片</CardTitle>
          <CardDescription>把图片拖入窗口，或使用文件对话框选择</CardDescription>
        </CardHeader>
        <CardContent className="gap-3">
          <div
            className={cn(
              "flex aspect-[16/10] items-center justify-center overflow-hidden rounded-md border border-dashed border-border-strong bg-muted/30",
              imageLoading && "opacity-70",
            )}
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt="已导入的原始图片"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 p-4 text-center text-muted-foreground">
                <ImageIcon className="size-8" aria-hidden="true" />
                <p className="text-xs">
                  {imageLoading ? "正在分析图片…" : "将 PNG / JPG / JPEG / WebP 拖到这里"}
                </p>
                <p className="text-[11px] text-muted-foreground/80">
                  全窗口支持拖放，转换始终在本地进行
                </p>
              </div>
            )}
          </div>

          {imagePath ? (
            <div className="space-y-1 text-xs">
              <p className="truncate font-medium" title={imagePath}>
                {imagePath.split(/[\\/]/).pop()}
              </p>
              {inspect ? (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-muted-foreground">
                  <span>
                    尺寸：{inspect.width}×{inspect.height}
                  </span>
                  <span>比例：{inspect.aspect_ratio.toFixed(2)}:1</span>
                  <span>格式：{inspect.format}</span>
                  <span>置信度：{formatPercent(inspect.confidence * 100)}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void importFromDialog();
              }}
              disabled={imageLoading}
            >
              {imagePath ? "更换图片" : "选择图片"}
            </Button>
            {inspect ? (
              <Badge variant={inspect.needs_user_choice ? "warning" : "success"}>
                {inspect.kind_label}
              </Badge>
            ) : null}
          </div>

          {inspect?.needs_user_choice ? (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                无法自动确定图片类型，请在下方「图片设置」里手动选择，否则不能转换。
              </span>
            </div>
          ) : null}

          {initError ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>工作目录初始化失败：{initError}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>图片设置</CardTitle>
          <CardDescription>决定如何把源图映射到六个天空面</CardDescription>
        </CardHeader>
        <CardContent className="gap-3">
          <Field label="图片类型" htmlFor="image-kind">
            <Select
              value={kind}
              onValueChange={(value) => {
                setKind(value as ImageKindValue);
              }}
            >
              <SelectTrigger id="image-kind">
                <SelectValue placeholder="选择图片类型" />
              </SelectTrigger>
              <SelectContent>
                {IMAGE_KINDS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="单面分辨率" htmlFor="face-size">
            <Select
              value={String(faceSize)}
              onValueChange={(value) => {
                setFaceSize(Number(value) as FaceSize);
              }}
            >
              <SelectTrigger id="face-size">
                <SelectValue placeholder="选择分辨率" />
              </SelectTrigger>
              <SelectContent>
                {FACE_SIZES.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size} × {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
            单面 {faceSize}px 时天空总图为 3×{faceSize} × 2×{faceSize}（
            {faceSize * 3} × {faceSize * 2}）。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-[84px_1fr] items-center gap-2">
      <label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}
