import * as React from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";

import { onBackendEvent, onFileDrop } from "@/lib/backend";
import { cn } from "@/lib/utils";

import {
  ActionBar,
  DockColumn,
  FloatingCardsLayer,
  ImportConfirmDialog,
  PreviewPanel,
  RandomImageDialog,
  RecolorDialog,
  StatusBar,
  usePanelCardRegistry,
} from "./components";
import { DOCK_DRAG_MIME } from "./components/DockCard";
import { useDockStore, type PanelCardId } from "./dock-store";
import { useWorkspaceStore } from "./store";
import { isSupportedImagePath } from "./types";

export function WorkspacePage(): React.JSX.Element {
  const visible = useWorkspaceStore((state) => state.visible);
  const layout = useWorkspaceStore((state) => state.layout);
  const initialize = useWorkspaceStore((state) => state.initialize);
  const requestImport = useWorkspaceStore((state) => state.requestImport);
  const applyProgress = useWorkspaceStore((state) => state.applyProgress);
  const setLayout = useWorkspaceStore((state) => state.setLayout);

  const draggingCardId = useDockStore((state) => state.draggingCardId);
  const floatCard = useDockStore((state) => state.floatCard);
  const setDraggingCard = useDockStore((state) => state.setDraggingCard);

  const [viewportDropActive, setViewportDropActive] = React.useState(false);
  const registry = usePanelCardRegistry();

  React.useEffect(() => {
    void initialize();
  }, [initialize]);

  React.useEffect(() => {
    let cancelled = false;
    const unlisteners: Array<() => void> = [];

    const register = async (): Promise<void> => {
      const offEvent = await onBackendEvent((payload) => {
        if (payload.event !== "progress") return;
        const data = payload.data;
        if (!payload.task_id || data?.progress === undefined) return;
        applyProgress(
          payload.task_id,
          data.stage ?? "",
          data.progress,
          data.message ?? "",
        );
      });

      const offDrop = await onFileDrop((paths) => {
        const image = paths.find((path) => isSupportedImagePath(path));
        if (!image) {
          useWorkspaceStore.setState({
            task: {
              status: "error",
              kind: null,
              taskId: null,
              stage: "",
              progress: 0,
              message: "",
              error: `不支持的文件类型：${paths[0] ?? "未知文件"}（支持 PNG / JPG / JPEG / WebP）`,
            },
          });
          return;
        }
        requestImport(image);
      });

      if (cancelled) {
        offEvent();
        offDrop();
        return;
      }
      unlisteners.push(offEvent, offDrop);
    };

    void register();

    return () => {
      cancelled = true;
      for (const off of unlisteners) off();
    };
  }, [applyProgress, requestImport]);

  const handleViewportDragOver = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!draggingCardId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!viewportDropActive) setViewportDropActive(true);
  };

  const handleViewportDragLeave = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setViewportDropActive(false);
    }
  };

  const handleViewportDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!draggingCardId) return;
    event.preventDefault();
    setViewportDropActive(false);
    const dragged =
      (event.dataTransfer.getData(DOCK_DRAG_MIME) as PanelCardId | "") ||
      draggingCardId;
    floatCard(dragged, {
      x: Math.max(24, event.clientX - 150),
      y: Math.max(48, event.clientY - 20),
    });
    setDraggingCard(null);
  };

  const anyVisible = visible.left || visible.center || visible.right;

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-canvas">
      <ActionBar />

      {anyVisible ? (
        <div className="min-h-0 flex-1 p-1.5">
          <PanelGroup
            direction="horizontal"
            className="h-full min-h-0"
            onLayout={(sizes) => {
              if (sizes.length !== 3) return;
              setLayout({
                left: Math.round(sizes[0] ?? 0),
                center: Math.round(sizes[1] ?? 0),
                right: Math.round(sizes[2] ?? 0),
              });
            }}
          >
            {visible.left ? (
              <>
                <Panel
                  id="panel-left"
                  order={1}
                  defaultSize={layout.left}
                  minSize={15}
                  maxSize={36}
                  className="min-w-0"
                >
                  <DockColumn zone="left" registry={registry} />
                </Panel>
                <PanelResizeHandle className="group flex w-1.5 items-center justify-center focus-visible:outline-none">
                  <span className="h-10 w-0.5 rounded-full bg-border transition-colors group-hover:bg-primary/70 group-data-[resize-handle-state=drag]:h-16 group-data-[resize-handle-state=drag]:bg-primary" />
                </PanelResizeHandle>
              </>
            ) : null}

            {visible.center ? (
              <Panel
                id="panel-center"
                order={2}
                defaultSize={layout.center}
                minSize={28}
                className="min-w-0"
              >
                <div
                  data-tour="viewport"
                  onDragOver={handleViewportDragOver}
                  onDragLeave={handleViewportDragLeave}
                  onDrop={handleViewportDrop}
                  className={cn(
                    "relative h-full min-h-0 overflow-hidden rounded-lg border bg-card shadow-card transition-colors",
                    viewportDropActive
                      ? "border-primary ring-2 ring-primary/45"
                      : "border-border",
                  )}
                >
                  <PreviewPanel />
                  {viewportDropActive ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary-soft backdrop-blur-[1px]"
                    >
                      <span className="rounded-md bg-elevated/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-card">
                        松手将卡片浮出为独立悬浮窗
                      </span>
                    </div>
                  ) : null}
                </div>
              </Panel>
            ) : null}

            {visible.right ? (
              <>
                {visible.center || visible.left ? (
                  <PanelResizeHandle className="group flex w-1.5 items-center justify-center focus-visible:outline-none">
                    <span className="h-10 w-0.5 rounded-full bg-border transition-colors group-hover:bg-primary/70 group-data-[resize-handle-state=drag]:h-16 group-data-[resize-handle-state=drag]:bg-primary" />
                  </PanelResizeHandle>
                ) : null}
                <Panel
                  id="panel-right"
                  order={3}
                  defaultSize={layout.right}
                  minSize={18}
                  maxSize={42}
                  className="min-w-0"
                >
                  <DockColumn zone="right" registry={registry} />
                </Panel>
              </>
            ) : null}
          </PanelGroup>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-canvas text-xs text-muted-foreground">
          所有面板已隐藏，可点击工具栏或状态栏按钮恢复。
        </div>
      )}

      <FloatingCardsLayer registry={registry} />
      <RandomImageDialog />
      <RecolorDialog />
      <ImportConfirmDialog />
      <StatusBar />
    </div>
  );
}
