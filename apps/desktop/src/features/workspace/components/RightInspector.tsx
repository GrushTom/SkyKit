import { FolderOpen, RefreshCw, Download, CheckCircle2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { useWorkspaceStore } from "../store";
import {
  BLEND_MODES,
  faceLabel,
  formatBytes,
  MC_VERSIONS,
  packFormatFor,
} from "../types";

const EDGE_LABELS: Record<string, string> = {
  top: "上边",
  bottom: "下边",
  left: "左边",
  right: "右边",
};

export function RightInspector(): React.JSX.Element {
  const convert = useWorkspaceStore((state) => state.convert);
  const plan = useWorkspaceStore((state) => state.plan);
  const planError = useWorkspaceStore((state) => state.planError);
  const build = useWorkspaceStore((state) => state.build);
  const ctsExport = useWorkspaceStore((state) => state.ctsExport);
  const sky = useWorkspaceStore((state) => state.sky);
  const pack = useWorkspaceStore((state) => state.pack);
  const task = useWorkspaceStore((state) => state.task);
  const imagePath = useWorkspaceStore((state) => state.imagePath);
  const setSky = useWorkspaceStore((state) => state.setSky);
  const setPack = useWorkspaceStore((state) => state.setPack);
  const planPack = useWorkspaceStore((state) => state.planPack);
  const buildPack = useWorkspaceStore((state) => state.buildPack);
  const exportCtsFaces = useWorkspaceStore((state) => state.exportCtsFaces);
  const pickOutputDir = useWorkspaceStore((state) => state.pickOutputDir);
  const reveal = useWorkspaceStore((state) => state.reveal);

  const busy = task.status === "running";
  const worstSeams = convert
    ? [...convert.seams].sort((a, b) => b.mean_diff - a.mean_diff).slice(0, 8)
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col p-3">
      <Tabs defaultValue="sky" className="flex h-full min-h-0 flex-col">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="sky">天空</TabsTrigger>
          <TabsTrigger value="seam">接缝</TabsTrigger>
          <TabsTrigger value="pack">资源包</TabsTrigger>
          <TabsTrigger value="export">导出</TabsTrigger>
        </TabsList>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
          <TabsContent value="sky" className="space-y-4">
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

            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="sky-rotate">跟随太阳旋转</Label>
                <p className="text-[11px] text-muted-foreground">对应 OptiFine 的 rotate 属性</p>
              </div>
              <Switch
                id="sky-rotate"
                checked={sky.rotate}
                onCheckedChange={(checked) => {
                  setSky({ rotate: checked });
                }}
              />
            </div>

            <Field label="旋转速度">
              <Input
                type="number"
                min={0}
                max={16}
                step={0.1}
                value={String(sky.speed)}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value)) setSky({ speed: value });
                }}
              />
            </Field>

            <Separator />

            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="sky-fade">昼夜淡入淡出</Label>
                <p className="text-[11px] text-muted-foreground">
                  关闭后资源包按「全天可见」写入固定时间
                </p>
              </div>
              <Switch
                id="sky-fade"
                checked={sky.useFade}
                onCheckedChange={(checked) => {
                  setSky({ useFade: checked });
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Field label="日出开始" compact>
                <Input
                  value={sky.startFadeIn}
                  onChange={(event) => {
                    setSky({ startFadeIn: event.target.value });
                  }}
                  placeholder="06:00"
                />
              </Field>
              <Field label="日出完成" compact>
                <Input
                  value={sky.endFadeIn}
                  onChange={(event) => {
                    setSky({ endFadeIn: event.target.value });
                  }}
                  placeholder="07:00"
                />
              </Field>
              <Field label="日落开始" compact>
                <Input
                  value={sky.startFadeOut}
                  onChange={(event) => {
                    setSky({ startFadeOut: event.target.value });
                  }}
                  placeholder="18:00"
                />
              </Field>
              <Field label="日落完成" compact>
                <Input
                  value={sky.endFadeOut}
                  onChange={(event) => {
                    setSky({ endFadeOut: event.target.value });
                  }}
                  placeholder="19:00"
                />
              </Field>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              时间格式 HH:mm。OptiFine 要求四段时间相加为 24 小时，否则天空不会显示。
            </p>
          </TabsContent>

          <TabsContent value="seam" className="space-y-3">
            {convert ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">综合评分</span>
                  <span className="text-lg font-semibold tabular-nums">
                    {convert.seam_score.toFixed(1)}
                    <span className="text-xs font-normal text-muted-foreground"> / 100</span>
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  分数越高说明相邻面边缘越连续。下方按平均色差从大到小列出最差的 8 条边。
                </p>
                <ul className="space-y-1.5">
                  {worstSeams.map((seam) => (
                    <li
                      key={`${seam.face_a}-${seam.edge_a}-${seam.face_b}`}
                      className="rounded-md border border-border bg-muted/30 px-2 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span>
                          {faceLabel(seam.face_a)} {EDGE_LABELS[seam.edge_a] ?? seam.edge_a} ↔{" "}
                          {faceLabel(seam.face_b)} {EDGE_LABELS[seam.edge_b] ?? seam.edge_b}
                        </span>
                        <Badge variant={seam.mean_diff > 8 ? "warning" : "outline"}>
                          平均 {seam.mean_diff.toFixed(1)}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-muted-foreground">
                        最大色差 {seam.max_diff.toFixed(0)}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyHint text="转换后可查看接缝评分与最差边。" />
            )}
          </TabsContent>

          <TabsContent value="pack" className="space-y-4">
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
                      {version.version}（pack_format {version.packFormat}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="输出目录">
              <div className="flex items-center gap-2">
                <Input value={pack.outputDir} readOnly className="flex-1" />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void pickOutputDir();
                  }}
                  disabled={busy}
                >
                  <FolderOpen className="size-4" aria-hidden="true" />
                  浏览
                </Button>
              </div>
            </Field>

            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label htmlFor="pack-zip">仅生成 ZIP</Label>
                  <p className="text-[11px] text-muted-foreground">
                    生成后清理源文件，只保留可直接放入 resourcepacks 的 ZIP
                  </p>
                </div>
                <Switch
                  id="pack-zip"
                  checked={pack.zipOnly}
                  onCheckedChange={(checked) => {
                    setPack({ zipOnly: checked });
                  }}
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label htmlFor="pack-faces">导出六面独立 PNG</Label>
                  <p className="text-[11px] text-muted-foreground">在资源包内保留 cubemap/ 目录</p>
                </div>
                <Switch
                  id="pack-faces"
                  checked={pack.exportFaces}
                  onCheckedChange={(checked) => {
                    setPack({ exportFaces: checked });
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Label htmlFor="pack-sky">导出天空总图</Label>
                  <p className="text-[11px] text-muted-foreground">保留 sky.png 便于排查</p>
                </div>
                <Switch
                  id="pack-sky"
                  checked={pack.exportSkyPng}
                  onCheckedChange={(checked) => {
                    setPack({ exportSkyPng: checked });
                  }}
                />
              </div>
            </div>

            {plan ? (
              <div className="space-y-1 rounded-md bg-muted/30 p-3 text-[11px]">
                <p className="font-medium">预计输出</p>
                <p className="text-muted-foreground">资源包目录：{plan.pack_dir}</p>
                <p className="break-all text-muted-foreground">ZIP：{plan.zip_path}</p>
                <p className="text-muted-foreground">
                  贴图 {plan.texture_width}×{plan.texture_height}，预计 ZIP{" "}
                  {formatBytes(plan.estimated_zip_size)}
                </p>
                <p className="text-muted-foreground">布局：{plan.layout_label}</p>
                {planError ? <p className="text-destructive">预检失败：{planError}</p> : null}
              </div>
            ) : null}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void planPack();
              }}
              disabled={!imagePath || busy}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              重新预检
            </Button>
          </TabsContent>

          <TabsContent value="export" className="space-y-4">
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>
                目标版本：{pack.mcVersion}（pack_format {packFormatFor(pack.mcVersion)}）
              </p>
              <p>输出目录：{pack.outputDir || "未选择"}</p>
              <p>导出方式：{pack.zipOnly ? "仅 ZIP（清理源文件）" : "保留资源包目录"}</p>
            </div>

            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                void buildPack();
              }}
              disabled={!imagePath || !pack.outputDir || busy}
            >
              <Download className="size-4" aria-hidden="true" />
              生成材质包
            </Button>

            {task.status === "running" ? (
              <div className="space-y-1">
                <Progress value={task.progress} />
                <p className="text-[11px] text-muted-foreground">
                  {task.stage || "处理中"} · {Math.round(task.progress)}% {task.message}
                </p>
              </div>
            ) : null}

            {build ? (
              <div className="space-y-2 rounded-md border border-success/40 bg-success/5 p-3 text-[11px]">
                <p className="flex items-center gap-1.5 font-medium text-success">
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  生成完成
                </p>
                <p className="break-all text-muted-foreground">
                  {build.zip_only ? build.zip_path : build.pack_dir}
                </p>
                <p className="text-muted-foreground">
                  pack_format {build.pack_format} · {build.layout_label}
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
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void reveal(build.zip_only ? build.zip_path : build.pack_dir);
                  }}
                >
                  <FolderOpen className="size-4" aria-hidden="true" />
                  打开输出位置
                </Button>
              </div>
            ) : (
              <EmptyHint text="尚未生成资源包。生成后可在这里查看路径与校验信息。" />
            )}

            <Separator />

            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">CTS 六面图</p>
                  <p className="text-[11px] text-muted-foreground">
                    按 bottom / top / back / left / front / right 命名导出为
                    <span className="break-all"> 输出目录\cts\源文件名_方位名.png</span>
                  </p>
                </div>
                <Badge variant="outline">CubeTheSphere</Badge>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => {
                  void exportCtsFaces();
                }}
                disabled={!imagePath || !pack.outputDir || busy}
              >
                <Download className="size-4" aria-hidden="true" />
                按 CTS 方位导出六面
              </Button>
              {ctsExport ? (
                <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                  {ctsExport.faces.map((face) => (
                    <li key={face.path} className="flex items-center justify-between gap-2">
                      <span className="truncate">{face.path.split(/[\\/]/).pop()}</span>
                      <button
                        type="button"
                        className="text-ring underline-offset-2 hover:underline"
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
            </div>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

function Field({
  label,
  children,
  compact = false,
}: {
  label: string;
  children: React.ReactNode;
  compact?: boolean;
}): React.JSX.Element {
  return (
    <div className={compact ? "space-y-1" : "grid grid-cols-[84px_1fr] items-center gap-2"}>
      <Label className="text-xs font-normal text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function EmptyHint({ text }: { text: string }): React.JSX.Element {
  return (
    <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
      {text}
    </p>
  );
}
