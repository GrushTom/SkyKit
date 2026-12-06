import type * as React from "react";
import {
  Panel,
  PanelGroup,
  PanelResizeHandle,
  type PanelGroupProps,
  type PanelProps,
  type PanelResizeHandleProps,
} from "react-resizable-panels";

import { cn } from "@/lib/utils";

export function ResizablePanelGroup({
  className,
  ...props
}: PanelGroupProps): React.JSX.Element {
  return (
    <PanelGroup
      data-slot="resizable-panel-group"
      className={cn("flex h-full w-full", className)}
      {...props}
    />
  );
}

export function ResizablePanel({ className, ...props }: PanelProps): React.JSX.Element {
  return <Panel data-slot="resizable-panel" className={cn("min-w-0", className)} {...props} />;
}

export function ResizableHandle({
  className,
  withHandle = false,
  ...props
}: PanelResizeHandleProps & {
  withHandle?: boolean;
}): React.JSX.Element {
  return (
    <PanelResizeHandle
      data-slot="resizable-handle"
      className={cn(
        "group relative flex w-px shrink-0 items-center justify-center bg-border",
        "transition-colors hover:bg-ring/60 data-[resize-handle-active]:bg-ring",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
        className,
      )}
      {...props}
    >
      {withHandle ? (
        <span className="z-10 flex h-8 w-1.5 items-center justify-center rounded-full border border-border bg-secondary">
          <span className="h-4 w-px bg-border-strong" aria-hidden="true" />
        </span>
      ) : null}
    </PanelResizeHandle>
  );
}

export { Panel, PanelGroup, PanelResizeHandle };
