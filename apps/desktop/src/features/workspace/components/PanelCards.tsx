import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Copy,
  Download,
  FolderOpen,
  History,
  ImageIcon,
  Info,
  Layers,
  Lightbulb,
  Package,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copyTextToClipboard, SEAM_TIPS } from "@/lib/seam-tips";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import type { PanelCardId } from "../dock-store";
import { useWorkspaceStore } from "../store";
import {
  BLEND_MODES,
  FACE_SIZES,
  faceLabel,
  formatBytes,
  formatPercent,
  IMAGE_KINDS,
  MC_VERSIONS,
  packFormatLabelFor,
  type FaceSize,
  type ImageKindValue,
} from "../types";

import type { DockCardMeta } from "./DockCard";
import { HistoryCardContent, LayersCardContent } from "./LayerCards";

const EDGE_LABELS: Record<string, string> = {
  top: "上边",
  bottom: "下边",
  left: "左边",
  right: "右边",
};

/** 卡片 1：导入与图片 */
function ImportCardContent(): React.JSX.Element {
  const imageUrl = useWorkspaceStore((state) => state.imageUrl);
  const inspect = useWorkspaceStore((state) => state.inspect);
  const imageLoading = useWorkspaceStore((state) => state.imageLoading);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const initError = useWorkspaceStore((state) => state.initError);
  const importFromDialog = useWorkspaceStore((state) => state.importFromDialog);
  const openRandomImage = useWorkspaceStore((state) => state.openRandomImage);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          void importFromDialog();
        }}
        disabled={imageLoading}
        className={cn(
          "group relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-canvas transition-colors",
          "hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          !imageUrl && "border-dashed",
          imageLoading && "opacity-65",
        )}
      >
        {imageUrl ? (
          <>
            <img
              src={imageUrl}
              alt="已导入的原始图片"
              className="max-h-full max-w-full object-contain"
            />
            <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/65 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100">
              <Upload className="size-3" aria-hidden="true" />
              点击更换图片
            </span>
          </>
        ) : (
          <div className="flex flex-col items-center gap-1.5 px-3 text-center text-muted-foreground">
            <ImageIcon className="size-6 opacity-70" aria-hidden="true" />
            <p className="text-xs text-foreground/85">
              {imageLoading ? "正在分析图片…" : "拖入或点击导入图片"}
            </p>
            <p className="text-[11px] text-muted-foreground/80">
              PNG / JPG / JPEG / WebP
            </p>
          </div>
        )}
      </button>

      {imagePath ? (
        <div className="space-y-2 rounded-md border border-border bg-muted/60 p-2">
          <p className="truncate text-xs font-medium text-foreground" title={imagePath}>
            {imagePath.split(/[\\/]/).pop()}
          </p>
          {inspect ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <MetaRow
                label="尺寸"
                value={`${String(inspect.width)}×${String(inspect.height)}`}
                mono
              />
              <MetaRow label="比例" value={`${inspect.aspect_ratio.toFixed(2)}:1`} mono />
              <MetaRow label="格式" value={inspect.format} mono />
              <MetaRow label="置信度" value={formatPercent(inspect.confidence * 100)} mono />
            </dl>
          ) : null}
        </div>
      ) : null}

      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="flex-1"
          onClick={() => {
            void importFromDialog();
          }}
          disabled={imageLoading}
        >
          {imagePath ? "更换图片" : "选择图片"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          onClick={() => {
            void openRandomImage();
          }}
          disabled={imageLoading}
        >
          <Shuffle aria-hidden="true" />
          随机出图
        </Button>
      </div>

      {inspect?.needs_user_choice ? (
        <div className="flex items-start gap-2 rounded-md border border-warning/35 bg-warning/10 p-2 text-[11px] leading-relaxed text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            无法自动确定图片类型，请在「图片设置」卡片里手动选择，否则不能转换。
          </span>
        </div>
      ) : null}

      {initError ? (
        <div className="flex items-start gap-2 rounded-md border border-destructive/35 bg-destructive/10 p-2 text-[11px] leading-relaxed text-destructive">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>工作目录初始化失败：{initError}</span>
        </div>
      ) : null}
    </>
  );
}

/** 卡片 2：图片设置 */
function ImageSettingsCardContent(): React.JSX.Element {
  const kind = useWorkspaceStore((state) => state.kind);
  const faceSize = useWorkspaceStore((state) => state.faceSize);
  const setKind = useWorkspaceStore((state) => state.setKind);
  const setFaceSize = useWorkspaceStore((state) => state.setFaceSize);

  return (
    <>
      <div className="space-y-2">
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
      </div>

      <p className="flex items-start gap-1.5 rounded-md bg-muted/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden="true" />
        <span>
          单面 <span className="font-mono tabular-nums text-foreground">{faceSize}px</span>{" "}
          时总图为{" "}
          <span className="font-mono tabular-nums text-foreground">
            {faceSize * 3}×{faceSize * 2}
          </span>
        </span>
      </p>
    </>
  );
}

/** 卡片 3：天空参数 */
function SkyCardContent(): React.JSX.Element {
  const sky = useWorkspaceStore((state) => state.sky);
  const setSky = useWorkspaceStore((state) => state.setSky);

  return (
    <>
      <SubSection title="渲染与旋转">
        <Field label="混合模式">
          <Select
            value={sky.blend}
            onValueChange={(value) => {
              setSky({ blend: value });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="选择混合模式" />
            </SelectTrigger>
            <SelectContent>
              {BLEND_MODES.map((mode) => (
                <SelectItem key={mode.value} value={mode.value}>
                  {mode.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <ToggleRow
          id="sky-rotate"
          label="跟随太阳旋转"
          hint="对应 OptiFine 的 rotate 属性"
          checked={sky.rotate}
          onCheckedChange={(checked) => {
            setSky({ rotate: checked });
          }}
        />

        <Field label="旋转速度">
          <Input
            type="number"
            min={0}
            max={16}
            step={0.1}
            className="font-mono tabular-nums"
            value={String(sky.speed)}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value)) setSky({ speed: value });
            }}
          />
        </Field>
      </SubSection>

      <SubSection title="昼夜淡入淡出">
        <ToggleRow
          id="sky-fade"
          label="启用昼夜淡入淡出"
          hint="关闭后资源包按「全天可见」写入固定时间"
          checked={sky.useFade}
          onCheckedChange={(checked) => {
            setSky({ useFade: checked });
          }}
        />

        <div className="grid grid-cols-2 gap-2">
          <Field label="日出开始" compact>
            <Input
              className="font-mono tabular-nums"
              value={sky.startFadeIn}
              onChange={(event) => {
                setSky({ startFadeIn: event.target.value });
              }}
              placeholder="06:00"
            />
          </Field>
          <Field label="日出完成" compact>
            <Input
              className="font-mono tabular-nums"
              value={sky.endFadeIn}
              onChange={(event) => {
                setSky({ endFadeIn: event.target.value });
              }}
              placeholder="07:00"
            />
          </Field>
          <Field label="日落开始" compact>
            <Input
              className="font-mono tabular-nums"
              value={sky.startFadeOut}
              onChange={(event) => {
                setSky({ startFadeOut: event.target.value });
              }}
              placeholder="18:00"
            />
          </Field>
          <Field label="日落完成" compact>
            <Input
              className="font-mono tabular-nums"
              value={sky.endFadeOut}
              onChange={(event) => {
                setSky({ endFadeOut: event.target.value });
              }}
              placeholder="19:00"
            />
          </Field>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          格式 HH:mm。OptiFine 要求四段时间相加为 24 小时，否则天空不会显示。
        </p>
      </SubSection>
    </>
  );
}

/** 卡片 4：接缝诊断 */
function SeamCardContent(): React.JSX.Element {
  const convert = useWorkspaceStore((state) => state.convert);
  const [tipsOpen, setTipsOpen] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const worstSeams = convert
    ? [...convert.seams].sort((a, b) => b.mean_diff - a.mean_diff).slice(0, 8)
    : [];

  const copyTip = async (id: string, text: string): Promise<void> => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">接缝诊断</span>
        <Button
          size="sm"
          variant="secondary"
          className="h-6 px-2 text-[11px]"
          data-tour="seam-tips"
          onClick={() => {
            setTipsOpen(true);
          }}
        >
          <Lightbulb className="size-3" aria-hidden="true" />
          Tips
        </Button>
      </div>

      <Dialog open={tipsOpen} onOpenChange={setTipsOpen}>
        <DialogContent className="w-[min(92vw,46rem)] max-w-none">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lightbulb className="size-4 text-primary" aria-hidden="true" />
              接缝 Tips · 生成首尾环绕连续的 360° 天空
            </DialogTitle>
            <DialogDescription>
              目标不是左右镜像对称，而是图像最左和最右在 360° 环绕处连续衔接。选择需要的提示词复制即可。
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[62vh] space-y-3 overflow-y-auto pr-1">
            {SEAM_TIPS.map((tip) => (
              <section
                key={tip.id}
                className="rounded-md border border-border bg-muted/40 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-foreground">{tip.title}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {tip.description}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 shrink-0 px-2 text-[11px]"
                    onClick={() => {
                      void copyTip(tip.id, tip.text);
                    }}
                  >
                    {copiedId === tip.id ? (
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3" aria-hidden="true" />
                    )}
                    {copiedId === tip.id ? "已复制" : "复制"}
                  </Button>
                </div>
                <pre className="mt-2 max-h-56 overflow-y-auto rounded-md border border-border bg-background/70 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground select-text">
                  {tip.text}
                </pre>
              </section>
            ))}
          </div>
          <DialogFooter>
            <Button size="sm" variant="secondary" onClick={() => { setTipsOpen(false); }}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!convert ? (
        <EmptyHint text="转换后可查看接缝评分与最差边。" />
      ) : (
        <>
      <div className="rounded-md border border-border bg-muted/50 p-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-muted-foreground">综合得分</span>
          <span className="font-mono text-xl font-semibold tabular-nums text-foreground">
            {convert.seam_score.toFixed(1)}
            <span className="text-xs font-normal text-muted-foreground"> / 100</span>
          </span>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          分数越高说明相邻面边缘越连续。以下列出平均色差最大的 8 条边。
        </p>
      </div>

      <ul className="space-y-1.5">
        {worstSeams.map((seam) => (
          <li
            key={`${seam.face_a}-${seam.edge_a}-${seam.face_b}`}
            className="rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-[11px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-foreground">
                {faceLabel(seam.face_a)} {EDGE_LABELS[seam.edge_a] ?? seam.edge_a} ↔{" "}
                {faceLabel(seam.face_b)} {EDGE_LABELS[seam.edge_b] ?? seam.edge_b}
              </span>
              <Badge
                variant={seam.mean_diff > 8 ? "warning" : "outline"}
                className="font-mono tabular-nums"
              >
                {seam.mean_diff.toFixed(1)}
              </Badge>
            </div>
            <p className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
              最大色差 {seam.max_diff.toFixed(0)}
            </p>
          </li>
        ))}
      </ul>
        </>
      )}
    </>
  );
}

/** 卡片 5：资源包配置 */
function PackCardContent(): React.JSX.Element {
  const pack = useWorkspaceStore((state) => state.pack);
  const plan = useWorkspaceStore((state) => state.plan);
  const planError = useWorkspaceStore((state) => state.planError);
  const task = useWorkspaceStore((state) => state.task);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const setPack = useWorkspaceStore((state) => state.setPack);
  const planPack = useWorkspaceStore((state) => state.planPack);
  const pickOutputDir = useWorkspaceStore((state) => state.pickOutputDir);

  const busy = task.status === "running";

  return (
    <>
      <SubSection title="元数据与目标">
        <Field label="资源包名称">
          <Input
            value={pack.name}
            onChange={(event) => {
              setPack({ name: event.target.value });
            }}
            placeholder="MySkyPack"
          />
        </Field>

        <Field label="MC 版本">
          <Select
            value={pack.mcVersion}
            onValueChange={(value) => {
              setPack({ mcVersion: value });
              void planPack();
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="选择 Minecraft 版本" />
            </SelectTrigger>
            <SelectContent>
              {MC_VERSIONS.map((version) => (
                <SelectItem key={version.version} value={version.version}>
                  {version.version}（pack_format {packFormatLabelFor(version.version)}）
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="输出目录">
          <div className="flex items-center gap-1.5">
            <Input value={pack.outputDir} readOnly className="flex-1 font-mono text-[11px]" />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void pickOutputDir();
              }}
              disabled={busy}
            >
              <FolderOpen aria-hidden="true" />
              浏览
            </Button>
          </div>
        </Field>
      </SubSection>

      <SubSection title="打包内容">
        <ToggleRow
          id="pack-zip"
          label="仅生成 ZIP"
          hint="生成后清理源文件，只保留可直接放入 resourcepacks 的 ZIP"
          checked={pack.zipOnly}
          onCheckedChange={(checked) => {
            setPack({ zipOnly: checked });
          }}
        />
        <ToggleRow
          id="pack-faces"
          label="导出六面独立 PNG"
          hint="在资源包内保留 cubemap/ 目录"
          checked={pack.exportFaces}
          onCheckedChange={(checked) => {
            setPack({ exportFaces: checked });
          }}
        />
        <ToggleRow
          id="pack-sky"
          label="导出天空总图"
          hint="保留 sky.png 便于排查"
          checked={pack.exportSkyPng}
          onCheckedChange={(checked) => {
            setPack({ exportSkyPng: checked });
          }}
        />
      </SubSection>

      {plan ? (
        <SubSection title="预检结果">
          <div className="space-y-1 text-[11px] text-muted-foreground">
            <p className="break-all">目录：{plan.pack_dir}</p>
            <p className="break-all font-mono">ZIP：{plan.zip_path}</p>
            <p className="font-mono tabular-nums">
              贴图 {plan.texture_width}×{plan.texture_height} · 预计{" "}
              {formatBytes(plan.estimated_zip_size)}
            </p>
            <p>布局：{plan.layout_label}</p>
            {planError ? <p className="text-destructive">预检失败：{planError}</p> : null}
          </div>
        </SubSection>
      ) : null}

      <Button
        variant="secondary"
        size="sm"
        className="w-full"
        onClick={() => {
          void planPack();
        }}
        disabled={!imagePath || busy}
      >
        <RefreshCw aria-hidden="true" />
        重新预检
      </Button>
    </>
  );
}

/** 卡片 6：导出与 CTS */
function ExportCardContent(): React.JSX.Element {
  const pack = useWorkspaceStore((state) => state.pack);
  const build = useWorkspaceStore((state) => state.build);
  const ctsExport = useWorkspaceStore((state) => state.ctsExport);
  const task = useWorkspaceStore((state) => state.task);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const buildPack = useWorkspaceStore((state) => state.buildPack);
  const exportCtsFaces = useWorkspaceStore((state) => state.exportCtsFaces);
  const reveal = useWorkspaceStore((state) => state.reveal);

  const busy = task.status === "running";

  return (
    <>
      <SubSection title="OptiFine 资源包">
        <dl className="space-y-1 text-[11px]">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">目标版本</dt>
            <dd className="font-mono text-foreground">
              {pack.mcVersion}（format {packFormatLabelFor(pack.mcVersion)}）
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">导出方式</dt>
            <dd className="text-foreground">
              {pack.zipOnly ? "仅 ZIP（清理源文件）" : "保留资源包目录"}
            </dd>
          </div>
          <div className="space-y-0.5 pt-0.5">
            <dt className="text-muted-foreground">输出目录</dt>
            <dd className="break-all font-mono text-[10px] text-foreground/85">
              {pack.outputDir || "未选择"}
            </dd>
          </div>
        </dl>

        <Button
          size="lg"
          variant="default"
          className="w-full"
          onClick={() => {
            void buildPack();
          }}
          disabled={!imagePath || !pack.outputDir || busy}
        >
          <Download aria-hidden="true" />
          生成材质包
        </Button>

        {task.status === "running" ? (
          <div className="space-y-1">
            <Progress value={task.progress} />
            <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {task.stage || "处理中"} · {Math.round(task.progress)}% {task.message}
            </p>
          </div>
        ) : null}

        {build ? (
          <div className="space-y-2 rounded-md border border-success/35 bg-success/10 p-2.5 text-[11px]">
            <p className="flex items-center gap-1.5 font-medium text-success">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              生成完成
            </p>
            <p className="break-all font-mono text-[10px] text-foreground/85">
              {build.zip_only ? build.zip_path : build.pack_dir}
            </p>
            <p className="text-muted-foreground">
              pack_format {build.pack_format_text ?? build.pack_format} ·{" "}
              {build.layout_label}
              {build.zip_size > 0 ? ` · ZIP ${formatBytes(build.zip_size)}` : ""}
            </p>
            {build.warnings.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-4 text-warning">
                {build.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => {
                void reveal(build.zip_only ? build.zip_path : build.pack_dir);
              }}
            >
              <FolderOpen aria-hidden="true" />
              打开输出位置
            </Button>
          </div>
        ) : (
          <EmptyHint text="尚未生成资源包。生成后可在这里查看路径与校验信息。" />
        )}
      </SubSection>

      <SubSection
        title="CTS 六面图"
        badge={<Badge variant="outline">CubeTheSphere</Badge>}
      >
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          按 bottom / top / back / left / front / right 命名导出为
          <span className="break-all font-mono text-foreground/80">
            {" "}
            输出目录\cts\源文件名_方位名.png
          </span>
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          onClick={() => {
            void exportCtsFaces();
          }}
          disabled={!imagePath || !pack.outputDir || busy}
        >
          <Download aria-hidden="true" />
          按 CTS 方位导出六面
        </Button>
        {ctsExport ? (
          <ul className="space-y-1 text-[11px] text-muted-foreground">
            {ctsExport.faces.map((face) => (
              <li
                key={face.path}
                className="flex items-center justify-between gap-2 rounded-sm bg-input px-2 py-1"
              >
                <span className="truncate font-mono text-[10px] text-foreground">
                  {face.path.split(/[\\/]/).pop()}
                </span>
                <button
                  type="button"
                  className="shrink-0 text-primary underline-offset-2 hover:underline"
                  onClick={() => {
                    void reveal(face.path);
                  }}
                >
                  定位
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </SubSection>
    </>
  );
}

/**
 * 统一注册 6 张可停靠/可浮出工作台卡片的元数据与内容。
 */
export function usePanelCardRegistry(): Record<PanelCardId, DockCardMeta> {
  const inspect = useWorkspaceStore((state) => state.inspect);
  const convert = useWorkspaceStore((state) => state.convert);

  return React.useMemo<Record<PanelCardId, DockCardMeta>>(
    () => ({
      import: {
        id: "import",
        title: "导入与图片",
        icon: ImageIcon,
        badge: inspect ? (
          <Badge variant={inspect.needs_user_choice ? "warning" : "success"}>
            {inspect.kind_label}
          </Badge>
        ) : undefined,
        content: <ImportCardContent />,
      },
      "image-settings": {
        id: "image-settings",
        title: "图片设置",
        icon: SlidersHorizontal,
        content: <ImageSettingsCardContent />,
      },
      layers: {
        id: "layers",
        title: "图层",
        icon: Layers,
        content: <LayersCardContent />,
      },
      history: {
        id: "history",
        title: "历史记录",
        icon: History,
        content: <HistoryCardContent />,
      },
      sky: {
        id: "sky",
        title: "天空参数",
        icon: CloudSun,
        content: <SkyCardContent />,
      },
      seam: {
        id: "seam",
        title: "接缝诊断",
        icon: Activity,
        badge: convert ? (
          <Badge
            variant={
              convert.seam_score >= 90
                ? "success"
                : convert.seam_score >= 70
                  ? "warning"
                  : "destructive"
            }
            className="font-mono tabular-nums"
          >
            {convert.seam_score.toFixed(1)}
          </Badge>
        ) : undefined,
        content: <SeamCardContent />,
      },
      pack: {
        id: "pack",
        title: "资源包配置",
        icon: Package,
        content: <PackCardContent />,
      },
      export: {
        id: "export",
        title: "导出与 CTS",
        icon: Download,
        content: <ExportCardContent />,
      },
    }),
    [inspect, convert],
  );
}

function MetaRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}): React.JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-foreground", mono && "font-mono tabular-nums")}>{value}</dd>
    </div>
  );
}

function SubSection({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="space-y-2 rounded-md border border-border/75 bg-muted/35 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          {title}
        </h3>
        {badge}
      </div>
      {children}
    </div>
  );
}

function ToggleRow({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-xs font-medium text-foreground">
          {label}
        </Label>
        <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
  compact = false,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
  compact?: boolean;
}): React.JSX.Element {
  return (
    <div className={compact ? "space-y-1" : "grid grid-cols-[72px_1fr] items-center gap-2"}>
      <Label htmlFor={htmlFor} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function EmptyHint({ text }: { text: string }): React.JSX.Element {
  return (
    <p className="rounded-md border border-dashed border-border bg-input/60 p-2.5 text-xs text-muted-foreground">
      {text}
    </p>
  );
}
