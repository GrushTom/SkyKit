import { Check, Palette, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ACCENT_PRESETS, DEFAULT_ACCENT, normalizeHexColor } from "@/lib/accent";
import { cn } from "@/lib/utils";

/**
 * 主题色自定义浮层：支持 7 组精选预设、原生取色器与 HEX 输入。
 */
export function AccentPicker(): React.JSX.Element {
  const { accentColor, setAccentColor, resetAccentColor, theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const displayedHex = hexDraft ?? accentColor;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent): void => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const commitHex = (raw: string): void => {
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      setAccentColor(normalized);
    }
    setHexDraft(null);
  };

  return (
    <div ref={containerRef} className="relative">
      <Tooltip label="自定义外观与主题色">
        <Button
          variant="ghost"
          size="icon"
          aria-label="自定义外观与主题色"
          aria-expanded={open}
          onClick={() => {
            setOpen((prev) => !prev);
          }}
          className={cn(open && "bg-surface-hover text-foreground")}
        >
          <span className="relative flex items-center justify-center">
            <Palette className="size-3.5" aria-hidden="true" />
            <span
              className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-titlebar"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            />
          </span>
        </Button>
      </Tooltip>

      {open ? (
        <div
          role="dialog"
          aria-label="外观与主题色设置"
          className="animate-fade-in absolute top-full right-0 z-50 mt-1.5 w-64 rounded-lg border border-border-strong bg-popover p-3 text-popover-foreground shadow-popover"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold">外观主题</span>
            <button
              type="button"
              onClick={resetAccentColor}
              disabled={accentColor === DEFAULT_ACCENT}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              恢复默认
            </button>
          </div>

          <div className="mb-3 grid grid-cols-3 gap-1 rounded-md bg-muted p-0.5">
            {(
              [
                { value: "dark", label: "深色" },
                { value: "light", label: "浅色" },
                { value: "system", label: "跟随系统" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  setTheme(option.value);
                }}
                className={cn(
                  "rounded px-2 py-1 text-[11px] font-medium transition-colors",
                  theme === option.value
                    ? "bg-card text-foreground shadow-card"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>主题强调色</span>
            <span className="font-mono text-[10px] uppercase">{accentColor}</span>
          </div>

          <div className="mb-3 grid grid-cols-7 gap-1.5">
            {ACCENT_PRESETS.map((preset) => {
              const active = accentColor.toUpperCase() === preset.hex.toUpperCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.label}
                  aria-label={`选择主题色：${preset.label}`}
                  aria-pressed={active}
                  onClick={() => {
                    setAccentColor(preset.hex);
                  }}
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full border transition-transform hover:scale-110",
                    active
                      ? "border-foreground ring-2 ring-ring/50"
                      : "border-border-strong",
                  )}
                  style={{ backgroundColor: preset.hex }}
                >
                  {active ? (
                    <Check
                      className="size-3.5 text-white drop-shadow"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label className="relative flex size-7 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-border-strong">
              <input
                type="color"
                aria-label="自定义取色器"
                value={accentColor}
                onChange={(event) => {
                  setAccentColor(event.target.value);
                }}
                className="absolute inset-0 size-10 -translate-x-1 -translate-y-1 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
            <input
              type="text"
              aria-label="自定义主题色十六进制值"
              value={displayedHex}
              onChange={(event) => {
                setHexDraft(event.target.value);
              }}
              onBlur={() => {
                commitHex(displayedHex);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  commitHex(displayedHex);
                }
              }}
              placeholder="#3B82F6"
              className="h-7 min-w-0 flex-1 rounded-md border border-border bg-input px-2 font-mono text-xs text-input-foreground uppercase focus:border-primary focus:outline-none"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
