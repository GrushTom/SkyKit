import { Cloud, Code, Globe, LayoutGrid, MessageCircle, Play } from "lucide-react";
import { useEffect, useState } from "react";

import { AccentPicker } from "@/components/accent-picker";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { WindowControls } from "@/components/window-controls";
import { TourOverlay, shouldAutoStart, useOnboardingStore } from "@/features/onboarding";
import { useDockStore } from "@/features/workspace/dock-store";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";
import { isTauriRuntime, openExternalUrl } from "@/lib/backend";
import { ShowcasePage } from "@/pages/showcase-page";
import { StatusPage } from "@/pages/status-page";

type PageKey = "workspace" | "status" | "showcase";

const EXTERNAL_LINKS = [
  { label: "GitHub 仓库", url: "https://github.com/GrushTom/mcSkyOverlayMaker", icon: Code },
  { label: "QQ 群", url: "https://qm.qq.com/q/P1frZn0QUg", icon: MessageCircle },
  { label: "博客", url: "https://blog.grushtom.com/", icon: Globe },
  { label: "B 站", url: "https://space.bilibili.com/306384186", icon: Play },
] as const;

// 运行状态与组件库属于开发期页面，生产构建中隐藏，避免出现在发布版界面里。
const showDevPages = import.meta.env.DEV;

function isPageKey(value: string): value is PageKey {
  return value === "workspace" || value === "status" || value === "showcase";
}

export default function App(): React.JSX.Element {
  const [page, setPage] = useState<PageKey>("workspace");
  const resetDockLayout = useDockStore((state) => state.resetDockLayout);
  const startTour = useOnboardingStore((state) => state.start);

  // 首次打开自动播放新手引导；延迟一帧多再启动，等停靠布局与首帧渲染稳定后测量高亮区域
  useEffect(() => {
    if (!shouldAutoStart()) return undefined;
    const timer = window.setTimeout(() => {
      startTour();
    }, 420);
    return () => {
      window.clearTimeout(timer);
    };
  }, [startTour]);

  const handlePageChange = (value: string): void => {
    if (isPageKey(value)) {
      setPage(value);
    }
  };

  const handleTitlebarDoubleClick = (): void => {
    if (!isTauriRuntime()) return;
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().toggleMaximize())
      .catch(() => undefined);
  };

  const activePage: PageKey = !showDevPages && page !== "workspace" ? "workspace" : page;

  return (
    <Tabs
      value={activePage}
      onValueChange={handlePageChange}
      className="flex h-full min-h-0 flex-col bg-canvas text-foreground"
    >
      {/* 36px 自绘无边框标题栏（遵循 ALL_UI_SPEC） */}
      <header
        data-tauri-drag-region
        data-tour="titlebar"
        onDoubleClick={handleTitlebarDoubleClick}
        className="flex h-9 shrink-0 items-center border-b border-border bg-titlebar pl-3 select-none"
      >
        {/* 左侧：SkyKit 品牌标识 + 版本号 + 快捷布局重置 */}
        <div className="flex shrink-0 items-center gap-2" data-tauri-drag-region>
          <span
            className="flex size-5 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs"
            data-tauri-drag-region
          >
            <Cloud className="size-3" strokeWidth={2} aria-hidden="true" />
          </span>
          <span
            className="text-[13px] font-semibold tracking-tight text-foreground"
            data-tauri-drag-region
          >
            SkyKit
          </span>
          <Badge
            variant="outline"
            className="h-4.5 px-1.5 font-mono text-[10px] text-muted-foreground"
          >
            v{__APP_VERSION__}
          </Badge>

          <span className="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />

          <Tooltip label="重置所有卡片停靠位置与折叠状态">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              onClick={resetDockLayout}
              onDoubleClick={(event) => {
                event.stopPropagation();
              }}
            >
              <LayoutGrid className="size-3" aria-hidden="true" />
              重置布局
            </Button>
          </Tooltip>
        </div>

        {/* 中间：可拖拽空白区（仅 DEV 展示开发期页面切换） */}
        <div
          data-tauri-drag-region
          className="flex min-w-6 flex-1 items-center justify-center px-2"
        >
          {showDevPages ? (
            <div
              onDoubleClick={(event) => {
                event.stopPropagation();
              }}
            >
              <TabsList className="h-6.5 bg-muted/80 p-0.5">
                <TabsTrigger value="workspace" className="h-5.5 px-2.5 text-[11px]">
                  工作台
                </TabsTrigger>
                <TabsTrigger value="status" className="h-5.5 px-2.5 text-[11px]">
                  运行状态
                </TabsTrigger>
                <TabsTrigger value="showcase" className="h-5.5 px-2.5 text-[11px]">
                  组件库
                </TabsTrigger>
              </TabsList>
            </div>
          ) : null}
        </div>

        {/* 右侧：外链 + 主题色板 + 明暗切换 + 自绘窗口三键 */}
        <div
          className="flex shrink-0 items-center"
          onDoubleClick={(event) => {
            event.stopPropagation();
          }}
        >
          <div className="flex items-center gap-0.5 pr-1.5">
            {EXTERNAL_LINKS.map((link) => (
              <Tooltip key={link.url} label={link.label}>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={link.label}
                  className="size-7 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  onClick={() => {
                    void openExternalUrl(link.url);
                  }}
                >
                  <link.icon className="size-3.5" aria-hidden="true" />
                </Button>
              </Tooltip>
            ))}
            <span className="mx-1 h-3.5 w-px bg-border" aria-hidden="true" />
            <AccentPicker />
            <ThemeToggle />
          </div>

          <span className="h-4 w-px bg-border" aria-hidden="true" />
          <WindowControls />
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <TabsContent value="workspace" className="m-0 flex min-h-0 flex-1 flex-col">
          <WorkspacePage />
        </TabsContent>
        {showDevPages ? (
          <TabsContent value="status" className="m-0 min-h-0 flex-1 overflow-y-auto bg-background">
            <div className="mx-auto w-full max-w-6xl px-6 py-5">
              <StatusPage />
            </div>
          </TabsContent>
        ) : null}
        {showDevPages ? (
          <TabsContent value="showcase" className="m-0 min-h-0 flex-1 overflow-y-auto bg-background">
            <div className="mx-auto w-full max-w-6xl px-6 py-5">
              <ShowcasePage />
            </div>
          </TabsContent>
        ) : null}
      </main>

      {/* 新手引导浮层（Portal 到 body，覆盖整个无边框窗口） */}
      <TourOverlay />
    </Tabs>
  );
}
