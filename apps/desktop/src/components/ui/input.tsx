import type * as React from "react";

import { cn } from "@/lib/utils";

export interface InputProps extends React.ComponentProps<"input"> {
  /** 视觉错误态（同时设置 aria-invalid）。 */
  invalid?: boolean;
}

export function Input({ className, type = "text", invalid = false, ...props }: InputProps): React.JSX.Element {
  return (
    <input
      data-slot="input"
      type={type}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-8 w-full min-w-0 rounded-md border border-border-strong bg-input px-2.5 text-sm text-input-foreground",
        "placeholder:text-muted-foreground",
        "transition-[border-color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
        "focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/30",
        "file:mr-3 file:h-6 file:rounded-sm file:border-0 file:bg-secondary file:px-2 file:text-xs file:text-secondary-foreground",
        className,
      )}
      {...props}
    />
  );
}
