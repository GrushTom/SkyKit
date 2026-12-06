import { describe, expect, it } from "vitest";

import {
  SKY_FACE_BASIS,
  SKY_FACE_LABELS,
  SKY_FACE_ORDER,
  SKY_PREVIEW_DEFAULT_OPTIONS,
} from "./sky-preview-meta";

type Vec3 = readonly [number, number, number];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

describe("sky preview metadata", () => {
  it("六面顺序与 OptiFine sky0.png 一致", () => {
    expect([...SKY_FACE_ORDER]).toEqual([
      "bottom",
      "top",
      "east",
      "south",
      "west",
      "north",
    ]);
  });

  it("六面都有中文标签", () => {
    for (const face of SKY_FACE_ORDER) {
      expect(SKY_FACE_LABELS[face].length).toBeGreaterThan(0);
    }
  });

  it("每个面的基向量是单位正交且右手系（out = right × down）", () => {
    for (const face of SKY_FACE_ORDER) {
      const { out, right, down } = SKY_FACE_BASIS[face];
      expect(dot(out, out)).toBeCloseTo(1, 10);
      expect(dot(right, right)).toBeCloseTo(1, 10);
      expect(dot(down, down)).toBeCloseTo(1, 10);
      expect(dot(out, right)).toBeCloseTo(0, 10);
      expect(dot(out, down)).toBeCloseTo(0, 10);
      expect(dot(right, down)).toBeCloseTo(0, 10);

      const normal = cross(right, down);
      expect(normal[0]).toBeCloseTo(out[0], 10);
      expect(normal[1]).toBeCloseTo(out[1], 10);
      expect(normal[2]).toBeCloseTo(out[2], 10);
    }
  });

  it("底部/顶部朝下/朝上，东西南北与 Minecraft 坐标一致", () => {
    expect(SKY_FACE_BASIS.bottom.out).toEqual([0, -1, 0]);
    expect(SKY_FACE_BASIS.top.out).toEqual([0, 1, 0]);
    expect(SKY_FACE_BASIS.east.out).toEqual([1, 0, 0]);
    expect(SKY_FACE_BASIS.west.out).toEqual([-1, 0, 0]);
    expect(SKY_FACE_BASIS.south.out).toEqual([0, 0, 1]);
    expect(SKY_FACE_BASIS.north.out).toEqual([0, 0, -1]);
  });

  it("默认参数与旧 Qt 预览一致", () => {
    expect(SKY_PREVIEW_DEFAULT_OPTIONS).toMatchObject({
      brightness: 1,
      background: "checker",
      showSeams: false,
      showLabels: true,
      autoRotate: false,
      autoRotateSpeed: 2,
      fov: 80,
      skyRotation: 0,
    });
  });
});
