import {
  Cloud,
  Code,
  FolderOpen,
  Globe,
  LayoutGrid,
  MessageCircle,
  Play,
  RefreshCw,
  Save,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { AccentPicker } from "@/components/accent-picker";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Toast,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { WindowControls } from "@/components/window-controls";
import { TourOverlay, shouldAutoStart, useOnboardingStore } from "@/features/onboarding";
import { LibraryPage } from "@/features/projects/LibraryPage";
import { bindAutoSaveEvents, useProjectsStore } from "@/features/projects/store";
import { UnsavedChangesDialog } from "@/features/projects/UnsavedChangesDialog";
import { UpdateDialog } from "@/features/update/UpdateDialog";
import { useUpdateStore } from "@/features/update/store";
import { useDockStore } from "@/features/workspace/dock-store";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";
import { isTauriRuntime, openExternalUrl } from "@/lib/backend";
import { ShowcasePage } from "@/pages/showcase-page";
import { StatusPage } from "@/pages/status-page";

type PageKey = "library" | "workspace" | "status" | "showcase";

const EXTERNAL_LINKS = [
  { label: "GitHub 仓库", url: "https://github.com/GrushTom/SkyKit", icon: Code },
  { label: "QQ 群", url: "https://qm.qq.com/q/P1frZn0QUg", icon: MessageCircle },
  { label: "博客", url: "https://blog.grushtom.com/", icon: Globe },
  { label: "B 站", url: "https://space.bilibili.com/306384186", icon: Play },
] as const;

// 运行状态与组件库属于开发期页面，生产构建中隐藏，避免出现在发布版界面里。
const showDevPages = import.meta.env.DEV;

function isPageKey(value: string): value is PageKey {
  return (
    value === "library" ||
    value === "workspace" ||
    value === "status" ||
    value === "showcase"
  );
}

export default function App(): React.JSX.Element {
  const [page, setPage] = useState<PageKey>("library");
  const [hasWorkspace, setHasWorkspace] = useState(false);
  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const resetDockLayout = useDockStore((state) => state.resetDockLayout);
  const startTour = useOnboardingStore((state) => state.start);
  const tourActive = useOnboardingStore((state) => state.active);
  const saveProject = useProjectsStore((state) => state.saveProject);
  const saveStatus = useProjectsStore((state) => state.saveStatus);
  const saveMessage = useProjectsStore((state) => state.saveMessage);
  const clearSaveMessage = useProjectsStore((state) => state.clearSaveMessage);
  const currentName = useProjectsStore((state) => state.currentName);
  const dirty = useProjectsStore((state) => state.dirty);
  const refreshProjects = useProjectsStore((state) => state.refresh);
  const initializeUpdates = useUpdateStore((state) => state.initialize);
  const openUpdateDialog = useUpdateStore((state) => state.openDialog);
  const hasUpdate = useUpdateStore((state) => state.info?.hasUpdate ?? false);

  const activePage: PageKey = !showDevPages && page !== "library" && page !== "workspace"
    ? "workspace"
    : page;

  useEffect(() => {
    void initializeUpdates();
  }, [initializeUpdates]);

  // 事件驱动自动保存：在 UI 提交事件（点击、change、失焦）后保存当前项目。
  useEffect(() => bindAutoSaveEvents(), []);

  // 拦截窗口关闭（自绘关闭键 / Alt+F4 / 任务栏关闭）：有未保存改动时先询问用户。
  useEffect(() => {
    if (!isTauriRuntime()) return undefined;
    const lifecycle = { active: true };
    let unlisten: (() => void) | undefined;
    const isActive = (): boolean => lifecycle.active;

    const register = async (): Promise<void> => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        if (!isActive()) return;
        const off = await getCurrentWindow().onCloseRequested((event) => {
          if (!useProjectsStore.getState().hasUnsavedChanges()) return;
          event.preventDefault();
          setClosePromptOpen(true);
        });
        if (!isActive()) off();
        else unlisten = off;
      } catch {
        // 权限受限或非 Tauri 环境静默降级
      }
    };

    void register();
    return () => {
      lifecycle.active = false;
      unlisten?.();
    };
  }, []);

  // 保存结果以 Toast 短暂提示，随后清除消息
  useEffect(() => {
    if (!saveMessage) return undefined;
    const timer = window.setTimeout(() => {
      clearSaveMessage();
    }, 2800);
    return () => {
      window.clearTimeout(timer);
    };
  }, [saveMessage, clearSaveMessage]);

  // 新手引导只在编辑器内播放（项目库启动时不打断用户选项目）
  useEffect(() => {
    if (activePage !== "workspace" || tourActive || !shouldAutoStart()) return undefined;
    // 延迟一帧多再启动，等停靠布局与首帧渲染稳定后测量高亮区域
    const timer = window.setTimeout(() => {
      startTour();
    }, 420);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activePage, tourActive, startTour]);

  const saveNow = useCallback(() => {
    if (activePage !== "workspace" || saveStatus === "saving") return;
    void saveProject();
  }, [activePage, saveProject, saveStatus]);

  // 全局 Ctrl+S / Cmd+S 保存项目
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      if (activePage !== "workspace") return;
      event.preventDefault();
      saveNow();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activePage, saveNow]);

  const handlePageChange = (value: string): void => {
    if (isPageKey(value)) {
      setPage(value);
    }
  };

  const enterWorkspace = (): void => {
    setHasWorkspace(true);
    setPage("workspace");
  };

  const handleTitlebarDoubleClick = (): void => {
    if (!isTauriRuntime()) return;
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().toggleMaximize())
      .catch(() => undefined);
  };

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
        {/* 左侧：SkyKit 品牌标识 + 版本号 + 快捷布局重置 / 项目操作 */}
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

          {activePage === "workspace" ? (
            <>
              <Tooltip label="返回项目库">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="返回项目库"
                  data-tour="project-library"
                  className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  onClick={() => {
                    setPage("library");
                    void refreshProjects();
                  }}
                >
                  <FolderOpen className="size-3" aria-hidden="true" />
                  项目库
                </Button>
              </Tooltip>
              <Tooltip label="保存项目 (Ctrl+S)">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="保存项目"
                  data-tour="save-project"
                  className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  disabled={saveStatus === "saving"}
                  onClick={saveNow}
                >
                  <Save className="size-3" aria-hidden="true" />
                  {saveStatus === "saving" ? "保存中…" : "保存"}
                </Button>
              </Tooltip>
              <span
                className="hidden max-w-32 truncate text-[11px] text-muted-foreground lg:inline"
                title={currentName}
              >
                {currentName}
              </span>
              {dirty && saveStatus !== "saving" ? (
                <Badge
                  variant="outline"
                  className="h-4.5 px-1.5 text-[10px] text-warning"
                  title="有尚未保存到本地项目的修改"
                >
                  未保存
                </Badge>
              ) : null}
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
            </>
          ) : null}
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
                <TabsTrigger value="library" className="h-5.5 px-2.5 text-[11px]">
                  项目库
                </TabsTrigger>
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

        {/* 右侧：检查更新 + 外链 + 主题色板 + 明暗切换 + 自绘窗口三键 */}
        <div
          className="flex shrink-0 items-center"
          onDoubleClick={(event) => {
            event.stopPropagation();
          }}
        >
          <div className="flex items-center gap-0.5 pr-1.5">
            <Tooltip label="检查更新">
              <Button
                variant="ghost"
                size="icon"
                aria-label="检查更新"
                data-tour="update-check"
                className="relative size-7 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                onClick={openUpdateDialog}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                {hasUpdate ? (
                  <span
                    className="absolute right-1 top-1 size-1.5 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                ) : null}
              </Button>
            </Tooltip>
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
        <TabsContent value="library" className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden">
          <LibraryPage hasWorkspace={hasWorkspace} onEnterWorkspace={enterWorkspace} />
        </TabsContent>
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
      {activePage === "workspace" ? <TourOverlay /> : null}
      <UnsavedChangesDialog open={closePromptOpen} onOpenChange={setClosePromptOpen} />
      <UpdateDialog />
      <ToastProvider swipeDirection="right">
        <Toast
          open={Boolean(saveMessage)}
          onOpenChange={(open) => {
            if (!open) clearSaveMessage();
          }}
          variant={saveStatus === "error" ? "destructive" : "success"}
        >
          <div className="flex flex-col">
            <ToastTitle>
              {saveStatus === "error"
                ? "保存失败"
                : saveStatus === "saving"
                  ? "正在保存项目"
                  : "项目已保存"}
            </ToastTitle>
            <ToastDescription className="max-w-64 break-words">
              {saveMessage}
            </ToastDescription>
          </div>
        </Toast>
        <ToastViewport />
      </ToastProvider>
    </Tabs>
  );
}
