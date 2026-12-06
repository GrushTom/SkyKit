import type * as React from "react";

import { cn } from "@/lib/utils";

/** 加载占位块；使用 muted 色并在动画期间保持形状稳定。 */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">): React.JSX.Element {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}
