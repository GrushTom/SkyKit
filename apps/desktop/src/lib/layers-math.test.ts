import { describe, expect, it } from "vitest";

import {
  clamp,
  cornerSigns,
  layerBoxPercent,
  layerUvRect,
  moveLayerByPixels,
  normalizeLon,
  normalizeRotation,
  pointerAngleDeg,
  rotateByPointer,
  scaleWidthByRadius,
  wrapOffsets,
} from "./layers-math";

describe("layers-math", () => {
  it("normalizeLon keeps longitude in [0, 360)", () => {
    expect(normalizeLon(0)).toBe(0);
    expect(normalizeLon(360)).toBe(0);
    expect(normalizeLon(-90)).toBe(270);
    expect(normalizeLon(450)).toBe(90);
    expect(normalizeLon(Number.NaN)).toBe(0);
  });

  it("normalizeRotation wraps into (-180, 180]", () => {
    expect(normalizeRotation(180)).toBe(180);
    expect(normalizeRotation(-180)).toBe(180);
    expect(normalizeRotation(270)).toBe(-90);
    expect(normalizeRotation(-270)).toBe(90);
  });

  it("clamp guards non-finite values", () => {
    expect(clamp(Number.POSITIVE_INFINITY, 1, 360)).toBe(1);
    expect(clamp(500, 1, 360)).toBe(360);
    expect(clamp(45, 1, 360)).toBe(45);
  });

  it("layerUvRect maps lon/lat/widthDeg to a 2:1 equirect rect", () => {
    const rect = layerUvRect({ lon: 180, lat: 0, widthDeg: 90, aspect: 2 });
    expect(rect.u).toBeCloseTo(0.5);
    expect(rect.v).toBeCloseTo(0.5);
    expect(rect.w).toBeCloseTo(0.25);
    // 高度占比 = 宽度占比 × 2 / aspect = 0.25
    expect(rect.h).toBeCloseTo(0.25);
  });

  it("layerUvRect handles top/bottom latitude and fallback aspect", () => {
    const top = layerUvRect({ lon: 0, lat: 90, widthDeg: 180, aspect: 1 });
    expect(top.v).toBeCloseTo(0);
    expect(top.w).toBeCloseTo(0.5);
    expect(top.h).toBeCloseTo(1);

    const bad = layerUvRect({ lon: 0, lat: -90, widthDeg: 720, aspect: 0 });
    expect(bad.v).toBeCloseTo(1);
    expect(bad.w).toBeCloseTo(1);
    expect(bad.h).toBeCloseTo(2);
  });

  it("wrapOffsets adds a copy across the seam", () => {
    const center = layerUvRect({ lon: 180, lat: 0, widthDeg: 90, aspect: 2 });
    expect(wrapOffsets(center)).toEqual([0]);

    const leftEdge = layerUvRect({ lon: 5, lat: 0, widthDeg: 90, aspect: 2 });
    expect(wrapOffsets(leftEdge)).toContain(1);

    const rightEdge = layerUvRect({ lon: 355, lat: 0, widthDeg: 90, aspect: 2 });
    expect(wrapOffsets(rightEdge)).toContain(-1);
  });

  it("layerBoxPercent positions the layer box by percentage", () => {
    const rect = layerUvRect({ lon: 180, lat: 0, widthDeg: 90, aspect: 2 });
    const box = layerBoxPercent(rect, 0);
    expect(box.left).toBeCloseTo(37.5);
    expect(box.top).toBeCloseTo(37.5);
    expect(box.width).toBeCloseTo(25);
    expect(box.height).toBeCloseTo(25);
  });

  it("moveLayerByPixels converts pixel delta to lon/lat", () => {
    const moved = moveLayerByPixels({ lon: 180, lat: 0 }, 100, 50, 400, 200);
    expect(moved.lon).toBeCloseTo(270);
    expect(moved.lat).toBeCloseTo(-45);

    const wrapped = moveLayerByPixels({ lon: 10, lat: 0 }, -100, 0, 400, 200);
    expect(wrapped.lon).toBeCloseTo(280);
  });

  it("layerUvRect supports 3:2 six-face sheet mapping without wrapping", () => {
    const rect = layerUvRect({
      lon: 180,
      lat: 0,
      widthDeg: 90,
      aspect: 2,
      canvasAspect: 1.5,
      wrap: false,
    });
    expect(rect.u).toBeCloseTo(0.5);
    expect(rect.v).toBeCloseTo(0.5);
    expect(rect.w).toBeCloseTo(0.25);
    // 高度占比 = 宽度占比 × 1.5 / 2 = 0.1875
    expect(rect.h).toBeCloseTo(0.1875);

    const clamped = layerUvRect({
      lon: 400,
      lat: 0,
      widthDeg: 90,
      aspect: 2,
      canvasAspect: 1.5,
      wrap: false,
    });
    expect(clamped.u).toBeCloseTo(1);
  });

  it("moveLayerByPixels clamps longitude on sheet bases", () => {
    const moved = moveLayerByPixels({ lon: 350, lat: 0 }, 100, 0, 600, 400, false);
    expect(moved.lon).toBe(360);
    const back = moveLayerByPixels({ lon: 10, lat: 0 }, -100, 0, 600, 400, false);
    expect(back.lon).toBe(0);
  });

  it("moveLayerByPixels clamps latitude and ignores zero-size canvas", () => {
    const moved = moveLayerByPixels({ lon: 0, lat: 0 }, 0, 10000, 400, 200);
    expect(moved.lat).toBe(-90);

    expect(moveLayerByPixels({ lon: 30, lat: 10 }, 50, 50, 0, 0)).toEqual({ lon: 30, lat: 10 });
  });

  it("scaleWidthByRadius scales from starting radius and clamps", () => {
    expect(scaleWidthByRadius(90, 100, 200)).toBe(180);
    expect(scaleWidthByRadius(90, 100, 400)).toBe(360);
    expect(scaleWidthByRadius(90, 0, 100)).toBe(90);
    expect(scaleWidthByRadius(90, 100, 0)).toBe(90);
  });

  it("rotateByPointer supports snapping", () => {
    expect(pointerAngleDeg(0, 0, 100, 0)).toBe(0);
    expect(pointerAngleDeg(0, 0, 0, 100)).toBe(90);
    expect(rotateByPointer(10, 0, 90)).toBe(100);
    expect(rotateByPointer(10, 0, 14, 15)).toBe(25);
    expect(rotateByPointer(170, 0, 90)).toBe(-100);
  });

  it("cornerSigns maps each corner to relative direction", () => {
    expect(cornerSigns("nw")).toEqual({ sx: -1, sy: -1 });
    expect(cornerSigns("ne")).toEqual({ sx: 1, sy: -1 });
    expect(cornerSigns("se")).toEqual({ sx: 1, sy: 1 });
    expect(cornerSigns("sw")).toEqual({ sx: -1, sy: 1 });
  });
});
