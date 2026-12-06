import * as React from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";

import { onBackendEvent, onFileDrop } from "@/lib/backend";

import {
  ActionBar,
  LeftPanel,
  PreviewPanel,
  RightInspector,
  StatusBar,
} from "./components";
import { useWorkspaceStore } from "./store";
import { isSupportedImagePath } from "./types";

export function WorkspacePage(): React.JSX.Element {
  const visible = useWorkspaceStore((state) => state.visible);
  const layout = useWorkspaceStore((state) => state.layout);
  const initialize = useWorkspaceStore((state) => state.initialize);
  const importPath = useWorkspaceStore((state) => state.importPath);
  const applyProgress = useWorkspaceStore((state) => state.applyProgress);
  const setLayout = useWorkspaceStore((state) => state.setLayout);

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
        void importPath(image);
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
  }, [applyProgress, importPath]);

  const anyVisible = visible.left || visible.center || visible.right;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ActionBar />
      {anyVisible ? (
        <PanelGroup
          direction="horizontal"
          className="min-h-0 flex-1"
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
                minSize={16}
                maxSize={40}
                className="min-w-0"
              >
                <LeftPanel />
              </Panel>
              <PanelResizeHandle className="w-px bg-border transition-colors data-[resize-handle-state=drag]:bg-ring" />
            </>
          ) : null}

          {visible.center ? (
            <Panel id="panel-center" order={2} defaultSize={layout.center} minSize={25} className="min-w-0">
              <div className="h-full min-h-0 p-3">
                <PreviewPanel />
              </div>
            </Panel>
          ) : null}

          {visible.right ? (
            <>
              {visible.center || visible.left ? (
                <PanelResizeHandle className="w-px bg-border transition-colors data-[resize-handle-state=drag]:bg-ring" />
              ) : null}
              <Panel
                id="panel-right"
                order={3}
                defaultSize={layout.right}
                minSize={20}
                maxSize={45}
                className="min-w-0 border-l border-border bg-card/40"
              >
                <RightInspector />
              </Panel>
            </>
          ) : null}
        </PanelGroup>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
          所有面板都已隐藏，使用工具栏右侧按钮恢复面板。
        </div>
      )}
      <StatusBar />
    </div>
  );
}
