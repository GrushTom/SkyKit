import { useEffect, useRef, useState } from "react";

import type { SkyCubemapUrls, SkyPreviewOptions } from "@/lib/sky-preview-meta";
import type { SkyPreviewRenderer } from "@/lib/sky-preview";

declare global {
  interface Window {
    /** 仅开发模式暴露，供本地自动化脚本采样朝向/状态。 */
    __mcskyPreviewRenderer?: SkyPreviewRenderer;
  }
}

export interface SkyPreviewCanvasProps {
  /** 六面贴图 URL；null 表示还没有可预览的结果。 */
  faces: SkyCubemapUrls | null;
  /** 渲染器选项（与旧预览页保持同名同义）。 */
  options?: Partial<SkyPreviewOptions>;
  /** WebGL 不可用或上下文丢失时的提示。 */
  onError?: (message: string) => void;
  className?: string;
}

/**
 * 3D 天空预览画布。
 *
 * 渲染器实例由组件持有：mount 时动态加载渲染模块并创建，unmount 时 dispose；
 * faces / options 变化只更新渲染器状态，不会重建 WebGL 上下文。
 * 动态 import 让 three.js 单独成 chunk，避免拖慢工作台首屏。
 */
export function SkyPreviewCanvas({ faces, options, onError, className }: SkyPreviewCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<SkyPreviewRenderer | null>(null);
  const facesRef = useRef<SkyCubemapUrls | null>(faces);
  const optionsRef = useRef<Partial<SkyPreviewOptions> | undefined>(options);
  const onErrorRef = useRef(onError);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    void (async () => {
      const { SKY_PREVIEW_DEFAULT_OPTIONS, SkyPreviewRenderer: Renderer } = await import(
        "@/lib/sky-preview"
      );
      if (!container.isConnected) {
        return;
      }
      const renderer = new Renderer(container, optionsRef.current ?? SKY_PREVIEW_DEFAULT_OPTIONS, {
        onError: (message) => {
          setFailedMessage((current) => current ?? message);
          onErrorRef.current?.(message);
        },
      });
      rendererRef.current = renderer;
      if (import.meta.env.DEV) {
        window.__mcskyPreviewRenderer = renderer;
      }
      if (!renderer.getState().webglOk) {
        setFailedMessage((current) =>
          current ?? "当前环境不支持 WebGL，无法显示 3D 预览；可继续使用 2D 贴图视图。",
        );
      } else {
        renderer.setCubemap(facesRef.current);
      }
    })();

    return () => {
      if (window.__mcskyPreviewRenderer === rendererRef.current) {
        delete window.__mcskyPreviewRenderer;
      }
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    facesRef.current = faces;
    rendererRef.current?.setCubemap(faces);
  }, [faces]);

  useEffect(() => {
    optionsRef.current = options;
    if (options) {
      rendererRef.current?.setOptions(options);
    }
  }, [options]);

  return (
    <div className={className ?? "relative h-full w-full"}>
      <div
        ref={containerRef}
        className="sky-bg-checker relative h-full w-full overflow-hidden rounded-lg"
      />
      {failedMessage ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/85 p-2 text-[11px] leading-relaxed text-muted-foreground">
          {failedMessage}
        </div>
      ) : null}
    </div>
  );
}
