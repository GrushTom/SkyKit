import { ChevronDown, Info, Plus, Search } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";

const COLOR_TOKENS = [
  ["background", "应用背景"],
  ["foreground", "正文"],
  ["card", "卡片"],
  ["popover", "浮层"],
  ["primary", "主操作"],
  ["secondary", "次操作"],
  ["muted", "低调背景"],
  ["accent", "强调背景"],
  ["destructive", "危险"],
  ["success", "成功"],
  ["warning", "警告"],
  ["border", "边框"],
  ["border-strong", "强边框"],
  ["ring", "焦点环"],
] as const;

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function ShowcasePage(): React.JSX.Element {
  const [progress, setProgress] = useState(42);
  const [toastOpen, setToastOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notes, setNotes] = useState("");

  return (
    <ToastProvider swipeDirection="right">
      <div className="flex flex-col gap-4">
        <Section
          title="颜色 Token"
          description="语义色来自 src/styles.css，深色/浅色主题共用同一组变量名。"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {COLOR_TOKENS.map(([token, label]) => (
              <div key={token} className="flex flex-col gap-1.5">
                <div
                  className="h-10 rounded-md border border-border"
                  style={{ backgroundColor: `var(--${token})` }}
                  aria-hidden="true"
                />
                <span className="text-xs font-medium">{token}</span>
                <span className="text-xs text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="排版与层级" description="字号 11–22px，字重 400/500/600，行高统一 1.5。">
          <div className="flex flex-col gap-2">
            <p className="text-2xl font-semibold">页面标题 · 22px / 600</p>
            <p className="text-xl font-semibold">区块标题 · 18px / 600</p>
            <p className="text-lg font-medium">卡片标题 · 15px / 500</p>
            <p className="text-sm">正文 12px，用于表单与列表。</p>
            <p className="text-sm text-muted-foreground">次级说明 12px，使用 muted-foreground。</p>
            <p className="text-xs text-muted-foreground">辅助信息 11px，仅用于元数据。</p>
          </div>
        </Section>

        <Section title="按钮" description="六种变体 × 三种尺寸；loading 与 disabled 状态可用。">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="default">主要操作</Button>
              <Button variant="secondary">次要操作</Button>
              <Button variant="outline">描边</Button>
              <Button variant="ghost">幽灵</Button>
              <Button variant="destructive">危险</Button>
              <Button variant="link">链接</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm">小号 sm</Button>
              <Button size="md">中号 md</Button>
              <Button size="lg">大号 lg</Button>
              <Button size="icon" aria-label="添加">
                <Plus aria-hidden="true" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button loading>处理中</Button>
              <Button disabled>不可用</Button>
              <Button variant="destructive" disabled>
                危险不可用
              </Button>
              <Tooltip label="图标按钮必须提供文字说明">
                <Button size="icon" variant="ghost" aria-label="信息">
                  <Info aria-hidden="true" />
                </Button>
              </Tooltip>
            </div>
          </div>
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="输入控件" description="Input / Textarea / Label，错误态通过 aria-invalid 显示。">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="showcase-name">资源包名称</Label>
                <Input id="showcase-name" placeholder="MySkyPack" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="showcase-search">搜索</Label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input id="showcase-search" className="pl-8" placeholder="搜索面或参数" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="showcase-error">错误示例</Label>
                <Input id="showcase-error" invalid defaultValue="非法值" />
                <p className="text-xs text-destructive">该值不符合要求。</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="showcase-notes">备注</Label>
                <Textarea
                  id="showcase-notes"
                  placeholder="可选说明"
                  value={notes}
                  onChange={(event) => { setNotes(event.target.value); }}
                />
              </div>
            </div>
          </Section>

          <Section title="选择控件" description="Select / Checkbox / Switch，均由键盘可操作。">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label>图片类型</Label>
                <Select defaultValue="auto">
                  <SelectTrigger aria-label="图片类型">
                    <SelectValue placeholder="选择类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">自动检测</SelectItem>
                    <SelectItem value="equirectangular">360° 全景图 (2:1)</SelectItem>
                    <SelectItem value="cubemap">立方体贴图 (3:2)</SelectItem>
                    <SelectItem value="plain">普通图片 (3×2 六等分)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="showcase-check" defaultChecked />
                <Label htmlFor="showcase-check">显示接缝</Label>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-2">
                <div className="flex flex-col">
                  <Label htmlFor="showcase-switch">跟随太阳旋转</Label>
                  <span className="text-xs text-muted-foreground">写入 sky.properties 的 rotate 字段。</span>
                </div>
                <Switch id="showcase-switch" defaultChecked />
              </div>
            </div>
          </Section>
        </div>

        <Section title="标签页 / 徽章 / 卡片" description="Tabs 支撑键盘方向键切换；徽章用于状态标记。">
          <Tabs defaultValue="preview">
            <TabsList>
              <TabsTrigger value="preview">预览</TabsTrigger>
              <TabsTrigger value="settings">天空参数</TabsTrigger>
              <TabsTrigger value="export">导出</TabsTrigger>
            </TabsList>
            <TabsContent value="preview">
              <Card className="border-border/60">
                <CardHeader>
                  <CardTitle>天空预览</CardTitle>
                  <CardDescription>Three.js 预览将在 Task 06 接入。</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-row flex-wrap gap-2">
                  <Badge>已就绪</Badge>
                  <Badge variant="success">通过</Badge>
                  <Badge variant="warning">需检查</Badge>
                  <Badge variant="destructive">接缝异常</Badge>
                  <Badge variant="outline">1.8.9</Badge>
                </CardContent>
                <CardFooter>
                  <Button size="sm" variant="outline">重新渲染</Button>
                </CardFooter>
              </Card>
            </TabsContent>
            <TabsContent value="settings">
              <p className="text-sm text-muted-foreground">混合模式、旋转速度、淡入淡出时间将在此编辑。</p>
            </TabsContent>
            <TabsContent value="export">
              <p className="text-sm text-muted-foreground">资源包名称、目标版本与输出目录将在此配置。</p>
            </TabsContent>
          </Tabs>
        </Section>

        <Section title="覆盖层" description="Dialog / Popover / Tooltip / Toast，均提供关闭与键盘退出。">
          <div className="flex flex-wrap items-center gap-2">
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="outline">打开对话框</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>确认生成材质包？</DialogTitle>
                  <DialogDescription>将覆盖输出目录中的同名文件，此操作不可撤销。</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => { setDialogOpen(false); }}>
                    取消
                  </Button>
                  <Button onClick={() => { setDialogOpen(false); }}>确认生成</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">
                  打开气泡 <ChevronDown aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent>
                <p className="text-sm font-medium">输出目录</p>
                <p className="mt-1 text-xs text-muted-foreground">默认位于“文档/MCSkyPack”。</p>
              </PopoverContent>
            </Popover>

            <Tooltip label="Tooltip 需要文字说明">
              <Button variant="ghost">悬停查看提示</Button>
            </Tooltip>

            <ToastProvider swipeDirection="right">
              <Button variant="outline" onClick={() => { setToastOpen(true); }}>
                显示通知
              </Button>
              <Toast open={toastOpen} onOpenChange={setToastOpen}>
                <div className="flex flex-col">
                  <ToastTitle>导出完成</ToastTitle>
                  <ToastDescription>资源包已生成，可在输出目录查看。</ToastDescription>
                </div>
                <ToastClose />
              </Toast>
              <ToastViewport />
            </ToastProvider>
          </div>
        </Section>

        <Section title="反馈与分隔" description="进度、骨架屏与分隔线。">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Progress value={progress} className="flex-1" />
              <span className="w-10 text-right text-xs text-muted-foreground">{String(progress)}%</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => { setProgress((value) => (value >= 100 ? 0 : value + 17)); }}
              >
                推进进度
              </Button>
            </div>
            <Separator />
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          </div>
        </Section>

        <Section title="可调整面板" description="桌面工作区将使用可拖拽分栏（react-resizable-panels）。">
          <div className="h-44 overflow-hidden rounded-md border border-border">
            <ResizablePanelGroup direction="horizontal">
              <ResizablePanel defaultSize={26} minSize={18} className="p-3">
                <p className="text-sm font-medium">左：图片与设置</p>
              </ResizablePanel>
              <ResizableHandle withHandle />
              <ResizablePanel defaultSize={48} minSize={30} className="p-3">
                <p className="text-sm font-medium">中：3D 预览</p>
              </ResizablePanel>
              <ResizableHandle withHandle />
              <ResizablePanel defaultSize={26} minSize={18} className="p-3">
                <p className="text-sm font-medium">右：结果与导出</p>
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        </Section>
      </div>
    </ToastProvider>
  );
}
