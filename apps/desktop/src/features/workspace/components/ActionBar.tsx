import {
  CircleHelp,
  Download,
  ImagePlus,
  LayoutGrid,
  Loader2,
  PanelLeft,
  PanelRight,
  Palette,
  Play,
  RotateCcw,
  Scissors,
  Shuffle,
  X,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tooltip } from "@/components/ui/tooltip";
import { useOnboardingStore } from "@/features/onboarding";
import { cn } from "@/lib/utils";

import { useDockStore } from "../dock-store";
import { useWorkspaceStore } from "../store";
import { RANDOM_CATEGORIES } from "../types";

import { ImageAdjustDialog } from "./ImageAdjustDialog";

export function ActionBar(): React.JSX.Element {
  const [adjustOpen, setAdjustOpen] = useState(false);
  const startTour = useOnboardingStore((state) => state.start);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const imageLoading = useWorkspaceStore((state) => state.imageLoading);
  const kind = useWorkspaceStore((state) => state.kind);
  const pack = useWorkspaceStore((state) => state.pack);
  const task = useWorkspaceStore((state) => state.task);
  const visible = useWorkspaceStore((state) => state.visible);
  const importFromDialog = useWorkspaceStore((state) => state.importFromDialog);
  const openRandomImage = useWorkspaceStore((state) => state.openRandomImage);
  const openRecolor = useWorkspaceStore((state) => state.openRecolor);
  const randomCategory = useWorkspaceStore((state) => state.randomImage.category);
  const setRandomCategory = useWorkspaceStore((state) => state.setRandomCategory);
  const convertImage = useWorkspaceStore((state) => state.convertImage);
  const buildPack = useWorkspaceStore((state) => state.buildPack);
  const cancelTask = useWorkspaceStore((state) => state.cancelTask);
  const clearImage = useWorkspaceStore((state) => state.clearImage);
  const togglePanel = useWorkspaceStore((state) => state.togglePanel);
  const resetDockLayout = useDockStore((state) => state.resetDockLayout);

  const busy = task.status === "running" || imageLoading;
  const hasImage = Boolean(imagePath);
  const needsKindChoice = Boolean(inspect?.needs_user_choice) && kind === "auto";
  const canConvert = Boolean(imagePath) && !busy && !needsKindChoice;
  const canBuild =
    Boolean(imagePath) && Boolean(pack.outputDir) && !busy && !needsKindChoice;
  const fileName = imagePath?.split(/[\\/]/).pop() ?? null;
  const activeCategory = RANDOM_CATEGORIES.find(
    (item) => item.id === randomCategory,
  );

  return (
    <div
      data-tour="toolbar"
      className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background px-3 select-none"
    >
      {/* 左侧：导入与当前素材胶囊 */}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          void importFromDialog();
        }}
        disabled={imageLoading}
      >
        {imageLoading ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <ImagePlus aria-hidden="true" />
        )}
        导入图片
      </Button>

      <Tooltip label="从公开图源随机取一张图，可先选类型">
        <Button
          size="sm"
          variant="outline"
          data-tour="random-image"
          onClick={() => {
            void openRandomImage();
          }}
          disabled={imageLoading}
        >
          <Shuffle aria-hidden="true" />
          随机出图
        </Button>
      </Tooltip>

      <Tooltip label="按 Recolour 引擎的原理一键换色，换色后可直接看 3D 预览">
        <Button
          size="sm"
          variant="outline"
          data-tour="recolor-image"
          onClick={() => {
            void openRecolor();
          }}
          disabled={imageLoading || !hasImage}
        >
          <Palette aria-hidden="true" />
          换色
        </Button>
      </Tooltip>

      <Tooltip label={activeCategory?.hint ?? "随机出图的图片类型"}>
        <Select
          value={randomCategory}
          onValueChange={(value) => {
            void setRandomCategory(value);
          }}
          disabled={imageLoading}
        >
          <SelectTrigger
            aria-label="随机出图类型"
            data-tour="random-category"
            className="h-7 w-[104px] rounded-md border-border bg-card text-xs shadow-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANDOM_CATEGORIES.map((item) => (
              <SelectItem key={item.id} value={item.id} className="text-xs">
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Tooltip>

      <div className="flex min-w-0 items-center gap-1.5">
        {fileName ? (
          <div className="flex min-w-0 items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 shadow-xs">
            <span
              className="max-w-48 truncate text-xs font-medium text-foreground"
              title={imagePath ?? undefined}
            >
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
                className="size-5"
                onClick={() => {
                  clearImage();
                }}
                disabled={busy}
              >
                <X className="size-3" aria-hidden="true" />
              </Button>
            </Tooltip>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">
            拖入图片或点击「导入图片」开始
          </span>
        )}
      </div>

      <Separator orientation="vertical" className="mx-1 h-4" />

      {/* 中间：核心编辑与输出动作组 */}
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setAdjustOpen(true);
          }}
          disabled={!imagePath || busy}
          className="text-foreground"
        >
          <Scissors aria-hidden="true" />
          调整图片
        </Button>

        <Tooltip
          label={
            needsKindChoice
              ? "请先在「图片设置」卡片里选择图片类型"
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
              <Play aria-hidden="true" />
              转换预览
            </Button>
          </span>
        </Tooltip>

        <Button
          size="sm"
          variant="default"
          onClick={() => {
            void buildPack();
          }}
          disabled={!canBuild}
        >
          <Download aria-hidden="true" />
          生成材质包
        </Button>
      </div>

      {/* 进行中的任务反馈 */}
      {task.status === "running" ? (
        <div className="ml-1 flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1">
          <Badge variant="outline">{taskKindLabel(task.kind)}</Badge>
          <Progress
            value={task.progress}
            aria-label="任务进度"
            className="h-1 w-28"
          />
          <span className="w-8 text-right font-mono text-[11px] tabular-nums text-foreground">
            {Math.round(task.progress)}%
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-5 px-1.5 text-[11px]"
            onClick={() => {
              void cancelTask();
            }}
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            取消
          </Button>
        </div>
      ) : null}

      <ImageAdjustDialog open={adjustOpen} onOpenChange={setAdjustOpen} />

      {/* 右侧：面板显隐、重置布局与帮助 */}
      <div className="ml-auto flex items-center gap-1">
        <Tooltip label={visible.left ? "隐藏左侧停靠槽" : "显示左侧停靠槽"}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={visible.left ? "隐藏左侧面板" : "显示左侧面板"}
            aria-pressed={visible.left}
            className={cn(
              visible.left
                ? "bg-primary-soft text-primary"
                : "text-muted-foreground",
            )}
            onClick={() => {
              togglePanel("left");
            }}
          >
            <PanelLeft aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip label={visible.right ? "隐藏右侧停靠槽" : "显示右侧停靠槽"}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={visible.right ? "隐藏右侧检查器" : "显示右侧检查器"}
            aria-pressed={visible.right}
            className={cn(
              visible.right
                ? "bg-primary-soft text-primary"
                : "text-muted-foreground",
            )}
            onClick={() => {
              togglePanel("right");
            }}
          >
            <PanelRight aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip label="重置卡片停靠布局">
          <Button
            variant="ghost"
            size="icon"
            aria-label="重置卡片停靠布局"
            className="text-muted-foreground hover:text-foreground"
            onClick={resetDockLayout}
          >
            <LayoutGrid aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip label="新手引导（可随时重看）">
          <Button
            variant="ghost"
            size="icon"
            aria-label="新手引导"
            data-tour="tour-launcher"
            className="text-muted-foreground hover:text-foreground"
            onClick={startTour}
          >
            <CircleHelp aria-hidden="true" />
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
  if (kind === "recolor") return "换色";
  if (kind === "layers") return "图层";
  return "";
}
