import { describe, expect, it } from "vitest";

import {
  aspectForKind,
  boxFromAnchor,
  boxSizeText,
  clampZoom,
  fitScale,
  largestCenteredCrop,
  normalizeBox,
  targetSizeFor,
  targetSizeText,
  zoomPercentText,
  ZOOM_MAX,
  ZOOM_MIN,
} from "./geometry";

describe("aspectForKind", () => {
  it("全景图是 2:1", () => {
    expect(aspectForKind("equirectangular")).toBe(2);
  });

  it("立方体贴图与普通图片是 3:2", () => {
    expect(aspectForKind("cubemap")).toBe(1.5);
    expect(aspectForKind("plain")).toBe(1.5);
  });
});

describe("targetSizeFor", () => {
  it("2:1 输出 4N×2N", () => {
    expect(targetSizeFor(2, 1024)).toEqual({ width: 4096, height: 2048 });
  });

  it("3:2 输出 3N×2N", () => {
    expect(targetSizeFor(1.5, 512)).toEqual({ width: 1536, height: 1024 });
  });

  it("faceSize 做取整与下限保护", () => {
    expect(targetSizeFor(1.5, 0)).toEqual({ width: 3, height: 2 });
    expect(targetSizeFor(1.5, 512.6)).toEqual({ width: 1539, height: 1026 });
  });

  it("文本格式使用 ×", () => {
    expect(targetSizeText(2, 1024)).toBe("4096×2048");
  });
});

describe("largestCenteredCrop", () => {
  it("比例一致时返回整图", () => {
    expect(largestCenteredCrop({ width: 2048, height: 1024 }, 2)).toEqual({
      x: 0,
      y: 0,
      width: 2048,
      height: 1024,
    });
  });

  it("图片比目标更宽时按高度取满并水平居中", () => {
    expect(largestCenteredCrop({ width: 1600, height: 1200 }, 2)).toEqual({
      x: 0,
      y: 200,
      width: 1600,
      height: 800,
    });
  });

  it("图片比目标更高时按宽度取满并垂直居中", () => {
    expect(largestCenteredCrop({ width: 1200, height: 1600 }, 1.5)).toEqual({
      x: 0,
      y: 400,
      width: 1200,
      height: 800,
    });
  });
});

describe("normalizeBox", () => {
  const image = { width: 1000, height: 600 };

  it("把越界框夹回图片内并保持比例", () => {
    const box = normalizeBox({ x: 950, y: 580, width: 400, height: 200 }, image, 2);
    expect(box.width).toBe(400);
    expect(box.height).toBe(200);
    expect(box.x).toBe(600);
    expect(box.y).toBe(400);
  });

  it("过高的框会按图片高度收缩", () => {
    const box = normalizeBox({ x: 0, y: 0, width: 3000, height: 1500 }, image, 2);
    expect(box.width).toBe(1000);
    expect(box.height).toBe(500);
  });

  it("保证最小边长", () => {
    const box = normalizeBox({ x: 10, y: 10, width: 1, height: 0 }, image, 2);
    expect(box.width).toBe(8);
    expect(box.height).toBe(4);
  });
});

describe("boxFromAnchor", () => {
  const image = { width: 1920, height: 1080 };

  it("向右下拖拽得到锁定比例的框", () => {
    const box = boxFromAnchor({ x: 100, y: 100 }, { x: 500, y: 300 }, image, 2);
    expect(box.x).toBe(100);
    expect(box.y).toBe(100);
    expect(box.width).toBe(400);
    expect(box.height).toBe(200);
  });

  it("向左上拖拽时框从锚点反向扩展", () => {
    const box = boxFromAnchor({ x: 500, y: 400 }, { x: 100, y: 200 }, image, 2);
    expect(box.x).toBe(100);
    expect(box.y).toBe(200);
    expect(box.width).toBe(400);
    expect(box.height).toBe(200);
  });

  it("比例锁定优先：竖直位移更大时按高度反算宽度", () => {
    const box = boxFromAnchor({ x: 100, y: 100 }, { x: 200, y: 500 }, image, 2);
    expect(box.height).toBe(400);
    expect(box.width).toBe(800);
  });
});

describe("boxSizeText", () => {
  it("显示四舍五入后的像素尺寸", () => {
    expect(boxSizeText({ x: 0, y: 0, width: 1024.4, height: 512.6 })).toBe(
      "1024×513 像素",
    );
  });
});

describe("clampZoom", () => {
  it("限制在旧版 0.05–12 倍范围", () => {
    expect(clampZoom(0.001)).toBe(ZOOM_MIN);
    expect(clampZoom(100)).toBe(ZOOM_MAX);
    expect(clampZoom(2.5)).toBe(2.5);
  });

  it("非法值回退到 100%", () => {
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe("fitScale", () => {
  it("图片大于视口时按较小方向缩小", () => {
    expect(fitScale({ width: 2048, height: 1024 }, { width: 1024, height: 400 })).toBe(0.390625);
  });

  it("小图不放大超过 100%", () => {
    expect(fitScale({ width: 100, height: 50 }, { width: 1000, height: 800 })).toBe(1);
  });

  it("视口无尺寸时回退到 100%", () => {
    expect(fitScale({ width: 2048, height: 1024 }, { width: 0, height: 0 })).toBe(1);
  });
});

describe("zoomPercentText", () => {
  it("按四舍五入显示百分比", () => {
    expect(zoomPercentText(1)).toBe("缩放：100%");
    expect(zoomPercentText(0.390625)).toBe("缩放：39%");
  });
});
