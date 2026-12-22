import { Loader2, RefreshCw, Type } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ensureLocalFont, listLocalFonts, type LocalFont } from "@/lib/local-fonts";
import { textLayerAspect } from "@/lib/text-layer-render";

import { useWorkspaceStore } from "../store";
import {
  cloneLayerText,
  DEFAULT_LAYER_TEXT,
  type LayerSpec,
  type LayerTextSettings,
} from "../types";

const DEFAULT_FONT_VALUE = "__default__";

function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  ariaLabel,
  disabled,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  ariaLabel: string;
  disabled?: boolean;
  onPreview: (value: number) => void;
  onCommit: () => void;
}): React.JSX.Element {
  return (
    <label className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(event) => {
            onPreview(Number.parseFloat(event.target.value));
          }}
          onPointerUp={onCommit}
          onKeyUp={onCommit}
          className="range-slider min-w-0 flex-1"
        />
        <span className="w-12 shrink-0 text-right font-mono text-[11px] tabular-nums text-foreground">
          {suffix ? `${String(value)}${suffix}` : String(value)}
        </span>
      </span>
    </label>
  );
}

function ColorInput({
  label,
  value,
  disabled,
  ariaLabel,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border-strong">
          <input
            type="color"
            aria-label={ariaLabel}
            value={value}
            disabled={disabled}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            className="absolute inset-0 size-10 -translate-x-1 -translate-y-1 cursor-pointer border-0 bg-transparent p-0"
          />
        </span>
        <Input
          value={value}
          readOnly
          aria-label={`${ariaLabel}颜色值`}
          className="h-6 font-mono text-[11px] uppercase"
        />
      </span>
    </div>
  );
}

function EffectHead({
  title,
  checked,
  disabled,
  onToggle,
}: {
  title: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: (checked: boolean) => void;
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </span>
      <Switch
        checked={checked}
        disabled={disabled}
        aria-label={`启用${title}`}
        onCheckedChange={onToggle}
      />
    </div>
  );
}

/** 文字图层参数编辑器：内容、本地字体排版与 PS 风格文字特效。 */
export function TextLayerEditor({ layer }: { layer: LayerSpec }): React.JSX.Element {
  const updateLayer = useWorkspaceStore((state) => state.updateLayer);
  const commitLayerChange = useWorkspaceStore((state) => state.commitLayerChange);
  const layerBusy = useWorkspaceStore((state) => state.layerBusy);
  const [fonts, setFonts] = React.useState<LocalFont[]>([]);
  const [fontsLoading, setFontsLoading] = React.useState(true);
  const [fontError, setFontError] = React.useState<string | null>(null);

  const text = layer.text ?? cloneLayerText(DEFAULT_LAYER_TEXT);

  const loadFonts = React.useCallback(async () => {
    setFontsLoading(true);
    setFontError(null);
    try {
      setFonts(await listLocalFonts(true));
    } catch {
      setFontError("读取本地字体列表失败");
    } finally {
      setFontsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void listLocalFonts()
      .then((list) => {
        if (!cancelled) setFonts(list);
      })
      .catch(() => {
        if (!cancelled) setFontError("读取本地字体列表失败");
      })
      .finally(() => {
        if (!cancelled) setFontsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyText = (patch: Partial<LayerTextSettings>, label: string, commit = false): void => {
    const next: LayerTextSettings = { ...cloneLayerText(text), ...patch };
    updateLayer(layer.id, {
      text: next,
      aspect: textLayerAspect(next, next.fontFamily || "sans-serif"),
    });
    if (commit) commitLayerChange(`${label}：${layer.name}`);
  };

  const currentFontPath = text.fontPath || DEFAULT_FONT_VALUE;
  const fontKnown =
    currentFontPath === DEFAULT_FONT_VALUE ||
    fonts.some((font) => font.path === currentFontPath);

  const effectKeys = [
    ["stroke", "描边"],
    ["shadow", "投影"],
    ["outerGlow", "外发光"],
    ["innerShadow", "内阴影"],
    ["innerGlow", "内发光"],
    ["bevel", "斜面和浮雕"],
    ["gradient", "渐变叠加"],
  ] as const;

  return (
    <div className="space-y-2 rounded-md border border-border/75 bg-muted/35 p-2.5">
      <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        <Type className="size-3.5" aria-hidden="true" />
        文字 · {layer.name}
      </h3>

      <label className="grid grid-cols-[64px_1fr] items-start gap-2 text-xs text-muted-foreground">
        <span className="pt-1">内容</span>
        <Textarea
          value={text.content}
          rows={2}
          aria-label="文字内容"
          disabled={layerBusy}
          className="min-h-14 text-xs"
          onChange={(event) => {
            applyText({ content: event.target.value }, "编辑文字");
          }}
          onBlur={() => {
            commitLayerChange(`编辑文字：${layer.name}`);
          }}
          placeholder="输入要显示的文字（支持换行）"
        />
      </label>

      <div className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
        <span>字体</span>
        <div className="flex items-center gap-1.5">
          <Select
            value={currentFontPath}
            disabled={layerBusy}
            onValueChange={(value) => {
              if (value === DEFAULT_FONT_VALUE) {
                applyText({ fontPath: "", fontFamily: "" }, "选择字体", true);
                return;
              }
              const font = fonts.find((item) => item.path === value);
              applyText(
                {
                  fontPath: value,
                  fontFamily: font?.family ?? "",
                },
                "选择字体",
                true,
              );
              void ensureLocalFont(value);
            }}
          >
            <SelectTrigger aria-label="文字字体" className="h-6 min-w-0 flex-1 text-xs">
              <SelectValue placeholder="默认字体" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DEFAULT_FONT_VALUE} className="text-xs">
                默认字体
              </SelectItem>
              {!fontKnown && currentFontPath !== DEFAULT_FONT_VALUE ? (
                <SelectItem value={currentFontPath} className="text-xs">
                  {text.fontFamily || text.fontPath.split(/[\\/]/).pop()}
                </SelectItem>
              ) : null}
              {fonts.map((font) => (
                <SelectItem key={font.path} value={font.path} className="text-xs">
                  {font.family}
                  {font.style && font.style !== "Regular" ? ` · ${font.style}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 shrink-0 p-0"
            disabled={fontsLoading}
            title="刷新本地字体列表"
            aria-label="刷新本地字体列表"
            onClick={() => {
              void loadFonts();
            }}
          >
            {fontsLoading ? (
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>
      {fontError ? <p className="text-[10px] text-destructive">{fontError}</p> : null}

      <div className="grid grid-cols-[64px_1fr] items-center gap-2 text-xs text-muted-foreground">
        <span>字号</span>
        <Input
          type="number"
          min={8}
          max={512}
          value={Math.round(text.fontSize)}
          disabled={layerBusy}
          aria-label="文字字号"
          className="h-6 w-24 font-mono text-xs"
          onChange={(event) => {
            const value = Number.parseInt(event.target.value, 10);
            if (!Number.isFinite(value)) return;
            applyText({ fontSize: Math.min(512, Math.max(8, value)) }, "调整字号");
          }}
          onBlur={() => {
            commitLayerChange(`调整字号：${layer.name}`);
          }}
        />
      </div>

      <ColorInput
        label="颜色"
        ariaLabel="文字颜色"
        value={text.color}
        disabled={layerBusy}
        onChange={(value) => {
          applyText({ color: value }, "文字颜色", true);
        }}
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Switch
            checked={text.bold}
            disabled={layerBusy}
            aria-label="文字加粗"
            onCheckedChange={(checked) => {
              applyText({ bold: checked }, "文字加粗", true);
            }}
          />
          加粗
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Switch
            checked={text.italic}
            disabled={layerBusy}
            aria-label="文字斜体"
            onCheckedChange={(checked) => {
              applyText({ italic: checked }, "文字斜体", true);
            }}
          />
          斜体
        </label>
        <Select
          value={text.align}
          disabled={layerBusy}
          onValueChange={(value) => {
            applyText(
              { align: value as LayerTextSettings["align"] },
              "文字对齐",
              true,
            );
          }}
        >
          <SelectTrigger aria-label="文字对齐方式" className="h-6 w-24 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="left" className="text-xs">左对齐</SelectItem>
            <SelectItem value="center" className="text-xs">居中</SelectItem>
            <SelectItem value="right" className="text-xs">右对齐</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <RangeField
        label="字距"
        ariaLabel="文字字距"
        value={text.letterSpacing}
        min={-20}
        max={100}
        step={1}
        suffix="px"
        disabled={layerBusy}
        onPreview={(value) => {
          applyText({ letterSpacing: value }, "文字字距");
        }}
        onCommit={() => {
          commitLayerChange(`文字字距：${layer.name}`);
        }}
      />
      <RangeField
        label="行高"
        ariaLabel="文字行高"
        value={text.lineHeight}
        min={0.6}
        max={3}
        step={0.05}
        disabled={layerBusy}
        onPreview={(value) => {
          applyText({ lineHeight: value }, "文字行高");
        }}
        onCommit={() => {
          commitLayerChange(`文字行高：${layer.name}`);
        }}
      />

      {effectKeys.map(([key, label]) => {
        const effect = text[key];
        return (
          <div key={key} className="space-y-1.5 rounded-md border border-border/75 bg-panel/60 p-2">
            <EffectHead
              title={label}
              checked={effect.enabled}
              disabled={layerBusy}
              onToggle={(checked) => {
                applyText(
                  { [key]: { ...effect, enabled: checked } },
                  `${label}开关`,
                  true,
                );
              }}
            />
            {effect.enabled ? (
              <div className="space-y-1.5">
                {key === "stroke" ? (
                  <>
                    <ColorInput
                      label="颜色"
                      ariaLabel="描边颜色"
                      value={text.stroke.color}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ stroke: { ...text.stroke, color: value } }, "描边颜色", true);
                      }}
                    />
                    <RangeField
                      label="宽度"
                      ariaLabel="描边宽度"
                      value={text.stroke.width}
                      min={0}
                      max={64}
                      step={0.5}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ stroke: { ...text.stroke, width: value } }, "描边宽度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`描边宽度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="描边不透明度"
                      value={Math.round(text.stroke.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ stroke: { ...text.stroke, opacity: value / 100 } }, "描边不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`描边不透明度：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
                {key === "shadow" ? (
                  <>
                    <ColorInput
                      label="颜色"
                      ariaLabel="投影颜色"
                      value={text.shadow.color}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ shadow: { ...text.shadow, color: value } }, "投影颜色", true);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="投影不透明度"
                      value={Math.round(text.shadow.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ shadow: { ...text.shadow, opacity: value / 100 } }, "投影不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`投影不透明度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="角度"
                      ariaLabel="投影角度"
                      value={Math.round(text.shadow.angle)}
                      min={-180}
                      max={180}
                      suffix="°"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ shadow: { ...text.shadow, angle: value } }, "投影角度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`投影角度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="距离"
                      ariaLabel="投影距离"
                      value={Math.round(text.shadow.distance)}
                      min={0}
                      max={100}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ shadow: { ...text.shadow, distance: value } }, "投影距离");
                      }}
                      onCommit={() => {
                        commitLayerChange(`投影距离：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="大小"
                      ariaLabel="投影模糊大小"
                      value={text.shadow.size}
                      min={0}
                      max={64}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ shadow: { ...text.shadow, size: value } }, "投影大小");
                      }}
                      onCommit={() => {
                        commitLayerChange(`投影大小：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="扩展"
                      ariaLabel="投影扩展"
                      value={text.shadow.spread}
                      min={0}
                      max={32}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ shadow: { ...text.shadow, spread: value } }, "投影扩展");
                      }}
                      onCommit={() => {
                        commitLayerChange(`投影扩展：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
                {key === "outerGlow" ? (
                  <>
                    <ColorInput
                      label="颜色"
                      ariaLabel="外发光颜色"
                      value={text.outerGlow.color}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ outerGlow: { ...text.outerGlow, color: value } }, "外发光颜色", true);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="外发光不透明度"
                      value={Math.round(text.outerGlow.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ outerGlow: { ...text.outerGlow, opacity: value / 100 } }, "外发光不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`外发光不透明度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="大小"
                      ariaLabel="外发光大小"
                      value={text.outerGlow.size}
                      min={0}
                      max={64}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ outerGlow: { ...text.outerGlow, size: value } }, "外发光大小");
                      }}
                      onCommit={() => {
                        commitLayerChange(`外发光大小：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="扩展"
                      ariaLabel="外发光扩展"
                      value={text.outerGlow.spread}
                      min={0}
                      max={32}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ outerGlow: { ...text.outerGlow, spread: value } }, "外发光扩展");
                      }}
                      onCommit={() => {
                        commitLayerChange(`外发光扩展：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
                {key === "innerShadow" ? (
                  <>
                    <ColorInput
                      label="颜色"
                      ariaLabel="内阴影颜色"
                      value={text.innerShadow.color}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ innerShadow: { ...text.innerShadow, color: value } }, "内阴影颜色", true);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="内阴影不透明度"
                      value={Math.round(text.innerShadow.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ innerShadow: { ...text.innerShadow, opacity: value / 100 } }, "内阴影不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`内阴影不透明度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="角度"
                      ariaLabel="内阴影角度"
                      value={Math.round(text.innerShadow.angle)}
                      min={-180}
                      max={180}
                      suffix="°"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ innerShadow: { ...text.innerShadow, angle: value } }, "内阴影角度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`内阴影角度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="距离"
                      ariaLabel="内阴影距离"
                      value={Math.round(text.innerShadow.distance)}
                      min={0}
                      max={100}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ innerShadow: { ...text.innerShadow, distance: value } }, "内阴影距离");
                      }}
                      onCommit={() => {
                        commitLayerChange(`内阴影距离：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="大小"
                      ariaLabel="内阴影大小"
                      value={text.innerShadow.size}
                      min={0}
                      max={32}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ innerShadow: { ...text.innerShadow, size: value } }, "内阴影大小");
                      }}
                      onCommit={() => {
                        commitLayerChange(`内阴影大小：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
                {key === "innerGlow" ? (
                  <>
                    <ColorInput
                      label="颜色"
                      ariaLabel="内发光颜色"
                      value={text.innerGlow.color}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ innerGlow: { ...text.innerGlow, color: value } }, "内发光颜色", true);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="内发光不透明度"
                      value={Math.round(text.innerGlow.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ innerGlow: { ...text.innerGlow, opacity: value / 100 } }, "内发光不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`内发光不透明度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="大小"
                      ariaLabel="内发光大小"
                      value={text.innerGlow.size}
                      min={0}
                      max={32}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ innerGlow: { ...text.innerGlow, size: value } }, "内发光大小");
                      }}
                      onCommit={() => {
                        commitLayerChange(`内发光大小：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
                {key === "bevel" ? (
                  <>
                    <RangeField
                      label="深度"
                      ariaLabel="斜面深度"
                      value={Math.round(text.bevel.depth)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ bevel: { ...text.bevel, depth: value } }, "斜面深度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`斜面深度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="大小"
                      ariaLabel="斜面大小"
                      value={text.bevel.size}
                      min={0}
                      max={32}
                      suffix="px"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ bevel: { ...text.bevel, size: value } }, "斜面大小");
                      }}
                      onCommit={() => {
                        commitLayerChange(`斜面大小：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="角度"
                      ariaLabel="斜面角度"
                      value={Math.round(text.bevel.angle)}
                      min={-180}
                      max={180}
                      suffix="°"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ bevel: { ...text.bevel, angle: value } }, "斜面角度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`斜面角度：${layer.name}`);
                      }}
                    />
                    <ColorInput
                      label="高光"
                      ariaLabel="斜面高光颜色"
                      value={text.bevel.highlightColor}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ bevel: { ...text.bevel, highlightColor: value } }, "斜面高光", true);
                      }}
                    />
                    <ColorInput
                      label="阴影"
                      ariaLabel="斜面阴影颜色"
                      value={text.bevel.shadowColor}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ bevel: { ...text.bevel, shadowColor: value } }, "斜面阴影", true);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="斜面不透明度"
                      value={Math.round(text.bevel.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ bevel: { ...text.bevel, opacity: value / 100 } }, "斜面不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`斜面不透明度：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
                {key === "gradient" ? (
                  <>
                    <ColorInput
                      label="颜色1"
                      ariaLabel="渐变起始颜色"
                      value={text.gradient.color1}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ gradient: { ...text.gradient, color1: value } }, "渐变起始颜色", true);
                      }}
                    />
                    <ColorInput
                      label="颜色2"
                      ariaLabel="渐变结束颜色"
                      value={text.gradient.color2}
                      disabled={layerBusy}
                      onChange={(value) => {
                        applyText({ gradient: { ...text.gradient, color2: value } }, "渐变结束颜色", true);
                      }}
                    />
                    <RangeField
                      label="角度"
                      ariaLabel="渐变角度"
                      value={Math.round(text.gradient.angle)}
                      min={-180}
                      max={180}
                      suffix="°"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ gradient: { ...text.gradient, angle: value } }, "渐变角度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`渐变角度：${layer.name}`);
                      }}
                    />
                    <RangeField
                      label="不透明度"
                      ariaLabel="渐变不透明度"
                      value={Math.round(text.gradient.opacity * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      disabled={layerBusy}
                      onPreview={(value) => {
                        applyText({ gradient: { ...text.gradient, opacity: value / 100 } }, "渐变不透明度");
                      }}
                      onCommit={() => {
                        commitLayerChange(`渐变不透明度：${layer.name}`);
                      }}
                    />
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
