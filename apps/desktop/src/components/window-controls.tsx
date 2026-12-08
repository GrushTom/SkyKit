import { Copy, Minus, Square, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { isTauriRuntime } from "@/lib/backend";

/**
 * Tauri 无边框窗口自绘三键（最小化 / 最大化还原 / 关闭）。
 * 严格遵循 ALL_UI_SPEC：单键 44×36px，直角紧贴窗口右上角，浏览器预览安全降级。
 */
export function WindowControls(): React.JSX.Element {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const syncMaximized = async (): Promise<void> => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const appWindow = getCurrentWindow();
        const current = await appWindow.isMaximized();
        if (!cancelled) setMaximized(current);

        const off = await appWindow.onResized(() => {
          void appWindow.isMaximized().then((next) => {
            if (!cancelled) setMaximized(next);
          });
        });
        if (cancelled) {
          off();
        } else {
          unlisten = off;
        }
      } catch {
        // 非 Tauri 或权限受限时静默降级
      }
    };

    void syncMaximized();
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const handleMinimize = useCallback((): void => {
    if (!isTauriRuntime()) return;
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().minimize())
      .catch(() => undefined);
  }, []);

  const handleToggleMaximize = useCallback((): void => {
    if (!isTauriRuntime()) return;
    void import("@tauri-apps/api/window")
      .then(async ({ getCurrentWindow }) => {
        const appWindow = getCurrentWindow();
        await appWindow.toggleMaximize();
        const next = await appWindow.isMaximized();
        setMaximized(next);
      })
      .catch(() => undefined);
  }, []);

  const handleClose = useCallback((): void => {
    if (!isTauriRuntime()) return;
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().close())
      .catch(() => undefined);
  }, []);

  return (
    <div
      className="flex h-9 shrink-0 items-stretch"
      onMouseDown={(event) => {
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        aria-label="最小化窗口"
        title="最小化"
        onClick={handleMinimize}
        className="flex h-9 w-11 items-center justify-center rounded-none text-muted-foreground transition-colors duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <Minus className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-label={maximized ? "还原窗口" : "最大化窗口"}
        title={maximized ? "还原" : "最大化"}
        onClick={handleToggleMaximize}
        className="flex h-9 w-11 items-center justify-center rounded-none text-muted-foreground transition-colors duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {maximized ? (
          <Copy className="size-3 -scale-x-100" strokeWidth={1.6} aria-hidden="true" />
        ) : (
          <Square className="size-3" strokeWidth={1.6} aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        aria-label="关闭窗口"
        title="关闭"
        onClick={handleClose}
        className="flex h-9 w-11 items-center justify-center rounded-none text-muted-foreground transition-colors duration-100 hover:bg-[#E81123] hover:text-white active:bg-[#C50F1F] active:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <X className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
