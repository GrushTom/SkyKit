/**
 * 本地字体：通过 Tauri 命令读取系统字体列表，并把选中字体注册为 WebView FontFace
 * 以便图层画布实时预览。实际导出渲染由 Python 读取同一个字体文件完成。
 */

import { invokeCommand, isTauriRuntime, toAssetUrl } from "./backend";

export interface LocalFont {
  family: string;
  style: string;
  path: string;
}

let fontListPromise: Promise<LocalFont[]> | null = null;
const loadedFonts = new Map<string, Promise<string | null>>();

export function listLocalFonts(refresh = false): Promise<LocalFont[]> {
  if (!isTauriRuntime()) return Promise.resolve([]);
  if (refresh || !fontListPromise) {
    fontListPromise = invokeCommand<LocalFont[]>("list_local_fonts").catch(() => []);
  }
  return fontListPromise;
}

/** 根据字体路径生成稳定的 FontFace 家族别名。 */
export function fontAlias(fontPath: string): string {
  let hash = 2166136261;
  for (let index = 0; index < fontPath.length; index += 1) {
    hash ^= fontPath.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `SkyFont_${(hash >>> 0).toString(16)}`;
}

/** 授权并加载本地字体到当前 WebView；失败时返回 null，由调用方回退到 sans-serif。 */
export function ensureLocalFont(fontPath: string): Promise<string | null> {
  if (!fontPath || !isTauriRuntime()) return Promise.resolve(null);
  const existing = loadedFonts.get(fontPath);
  if (existing) return existing;
  const promise = (async (): Promise<string | null> => {
    try {
      await invokeCommand<undefined>("allow_asset_path", { path: fontPath });
      const url = await toAssetUrl(fontPath);
      if (!url) return null;
      const alias = fontAlias(fontPath);
      const face = new FontFace(alias, `url("${url}")`);
      await face.load();
      document.fonts.add(face);
      return alias;
    } catch {
      return null;
    }
  })();
  loadedFonts.set(fontPath, promise);
  return promise;
}
