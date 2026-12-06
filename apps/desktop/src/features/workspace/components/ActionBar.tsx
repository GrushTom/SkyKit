import {
  CircleHelp,
  Download,
  ImagePlus,
  Scissors,
  PanelLeft,
  PanelRight,
  Loader2,
  Play,
  RotateCcw,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useState } from "react";

import { useWorkspaceStore } from "../store";

import { ImageAdjustDialog } from "./ImageAdjustDialog";
export function ActionBar(): React.JSX.Element {
  const [adjustOpen, setAdjustOpen] = useState(false);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const imageLoading = useWorkspaceStore((state) => state.imageLoading);
  const kind = useWorkspaceStore((state) => state.kind);
  const pack = useWorkspaceStore((state) => state.pack);
  const task = useWorkspaceStore((state) => state.task);
  const visible = useWorkspaceStore((state) => state.visible);
  const importFromDialog = useWorkspaceStore((state) => state.importFromDialog);
  const convertImage = useWorkspaceStore((state) => state.convertImage);
  const buildPack = useWorkspaceStore((state) => state.buildPack);
  const cancelTask = useWorkspaceStore((state) => state.cancelTask);
  const clearImage = useWorkspaceStore((state) => state.clearImage);
  const togglePanel = useWorkspaceStore((state) => state.togglePanel);

  const busy = task.status === "running" || imageLoading;
  const needsKindChoice = Boolean(inspect?.needs_user_choice) && kind === "auto";
  const canConvert = Boolean(imagePath) && !busy && !needsKindChoice;
  const canBuild =
    Boolean(imagePath) && Boolean(pack.outputDir) && !busy && !needsKindChoice;
  const fileName = imagePath?.split(/[\\/]/).pop() ?? null;

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border bg-card/60 px-4 py-2">
      <Button
        size="sm"
        onClick={() => {
          void importFromDialog();
        }}
        disabled={imageLoading}
      >
        {imageLoading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <ImagePlus className="size-4" aria-hidden="true" />
        )}
        导入图片
      </Button>

      <div className="flex min-w-0 items-center gap-2">
        {fileName ? (
          <>
            <span className="truncate text-xs text-muted-foreground" title={imagePath ?? undefined}>
              {fileName}
            </span>
            {inspect ? (
              <Badge variant={needsKindChoice ? "warning" : "secondary"}>
                {inspect.kind_label}
              </Badge>
            ) : null}
            <Tooltip label="移除当前图片">
              <Button
                variant="ghost"
                size="icon"
                aria-label="移除当前图片"
                className="size-7"
                onClick={clearImage}
                disabled={busy}
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </Tooltip>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">
            拖入图片或点击「导入图片」开始
          </span>
        )}
      </div>

      <Separator orientation="vertical" className="mx-1 h-5" />

      <Tooltip
        label={
          needsKindChoice
            ? "请先在左侧「图片设置」里选择图片类型"
            : "把当前图片转换成 OptiFine 天空贴图"
        }
      >
        <span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void convertImage();
            }}
            disabled={!canConvert}
          >
            <Play className="size-4" aria-hidden="true" />
            转换预览
          </Button>
        </span>
      </Tooltip>

      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setAdjustOpen(true);
        }}
        disabled={!imagePath || busy}
      >
        <Scissors className="size-4" aria-hidden="true" />
        调整图片
      </Button>

      <Button
        size="sm"
        onClick={() => {
          void buildPack();
        }}
        disabled={!canBuild}
      >
        <Download className="size-4" aria-hidden="true" />
        生成材质包
      </Button>

      {task.status === "running" ? (
        <>
          <Badge variant="outline">任务 {taskKindLabel(task.kind)}</Badge>
          <Progress
            value={task.progress}
            aria-label="任务进度"
            className="w-36"
          />
          <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
            {Math.round(task.progress)}%
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void cancelTask();
            }}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            取消
          </Button>
        </>
      ) : null}

      <ImageAdjustDialog open={adjustOpen} onOpenChange={setAdjustOpen} />

      <div className="ml-auto flex items-center gap-1">
        <Tooltip label={visible.left ? "隐藏左侧面板" : "显示左侧面板"}>
          <Button
            variant={visible.left ? "ghost" : "outline"}
            size="icon"
            aria-label={visible.left ? "隐藏左侧面板" : "显示左侧面板"}
            className={cn("size-8", !visible.left && "text-muted-foreground")}
            onClick={() => {
              togglePanel("left");
            }}
          >
            <PanelLeft className="size-4" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip label={visible.right ? "隐藏右侧检查器" : "显示右侧检查器"}>
          <Button
            variant={visible.right ? "ghost" : "outline"}
            size="icon"
            aria-label={visible.right ? "隐藏右侧检查器" : "显示右侧检查器"}
            className={cn("size-8", !visible.right && "text-muted-foreground")}
            onClick={() => {
              togglePanel("right");
            }}
          >
            <PanelRight className="size-4" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip label="工作流说明">
          <Button
            variant="ghost"
            size="icon"
            aria-label="工作流说明"
            className="size-8"
            onClick={() => {
              useWorkspaceStore.setState({
                lastAction:
                  "工作流：导入图片 → 转换预览 → 调整参数 → 生成材质包（ZIP 可直接放入 resourcepacks）",
              });
            }}
          >
            <CircleHelp className="size-4" aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}

function taskKindLabel(kind: string | null): string {
  if (kind === "convert") return "转换";
  if (kind === "build") return "打包";
  if (kind === "adjust") return "图片调整";
  if (kind === "export") return "导出";
  return "";
}
