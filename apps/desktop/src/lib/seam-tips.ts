/**
 * 接缝诊断 Tips：AI 生成 360° 天空全景时保证首尾环绕连续的提示词模板。
 * 用户可在接缝诊断卡片点击「Tips」查看并复制。
 */

export interface SeamTip {
  id: string;
  title: string;
  description: string;
  text: string;
}

export const SEAM_TIPS: readonly SeamTip[] = [
  {
    id: "prompt-zh",
    title: "中文提示词 · 生成 2:1 全景天空",
    description: "强调首尾环绕连续、不要左右镜像对称，适合直接粘贴给图像生成模型。",
    text: `生成一张 2:1 的 360° 等距柱状投影（equirectangular）全景天空图。

水平方向必须无缝环绕：图像最右边缘自然延续到最左边缘，
跨越 360° 接缝时天空渐变、光照和云层形状保持连续，
不出现可见的竖直接缝线。

不要左右镜像对称，不要重复同一个物体。

太阳、主云团、山体轮廓、建筑等独特元素全部避开画面左右边缘；
左右边缘附近只保留平滑天空渐变和柔和淡云。
地平线位于画面垂直正中，顶部天顶到下方天底保持平滑低细节渐变。

自然光照，真实云层层次，高分辨率。`,
  },
  {
    id: "prompt-en",
    title: "English Prompt · 2:1 Equirectangular Sky",
    description: "English version of the wrap-around prompt.",
    text: `A 2:1 equirectangular 360° panorama of a sky,
horizontally seamless wrap-around:
the right edge continues smoothly into the left edge,
with matching color, lighting gradient, and continuous cloud forms across the boundary,
no visible vertical seam line.

Do NOT use mirror symmetry and do not duplicate objects.

Keep unique elements — the sun, main cloud clusters, mountain silhouettes, buildings —
away from the left and right edges.
Near the horizontal seam, use only smooth open-sky gradients and soft wispy clouds.
Keep the horizon at the vertical center of the image,
and keep the zenith (top) and nadir (bottom) smooth with low detail.

Natural lighting, rich cloud depth, high resolution.`,
  },
  {
    id: "negative",
    title: "负面提示词 · Negative Prompt",
    description: "与上面的正向提示词配合使用。",
    text: `visible vertical seam, hard seam line, mirror symmetry,
duplicated sun, duplicated cloud, cut-off clouds at edges,
edge clutter, sharp details near top/bottom,
fisheye distortion, black borders, text, watermark`,
  },
  {
    id: "repair",
    title: "已有成图 · 偏移修复接缝流程",
    description: "适合已经有 2:1 全景图、只想修好首尾接缝时使用。",
    text: `1. 在 PS 或任意图像工具中对图像应用水平 Offset（偏移宽度的一半，50%），把原本的左右接缝移到画面中央。
2. 此时接缝变成中间一条竖线。用 AI Inpaint / Outpaint 选中中央接缝附近的一条竖带进行重绘，提示词强调「延续左右两侧的云层和天空渐变，消除竖直接缝」。
3. 修复完成后再次偏移 50% 偏移回原位。
4. 在 SkyKit 中查看「3D 实时预览」和「接缝诊断」的分数与实际效果。`,
  },
];

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 回退到 execCommand
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
