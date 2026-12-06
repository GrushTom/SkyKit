import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InspectInfo, TaskState } from "../types";
import { IDLE_TASK } from "../types";

const backendMock = vi.hoisted(() => ({
  allowAssetPath: vi.fn(() => Promise.resolve(undefined)),
  cancelTask: vi.fn(() => Promise.resolve(undefined)),
  fetchHealth: vi.fn(() => Promise.resolve({ ok: true })),
  pickDirectory: vi.fn(() => Promise.resolve(null)),
  pickImageFile: vi.fn(() => Promise.resolve(null)),
  prepareWorkDir: vi.fn(() => Promise.resolve("C:\\work")),
  requestResult: vi.fn(),
  revealPath: vi.fn(() => Promise.resolve(undefined)),
  toAssetUrl: vi.fn((path: string) => `asset://${path}`),
}));

vi.mock("@/lib/backend", () => backendMock);

import { useWorkspaceStore } from "../store";

import { ImageAdjustDialog } from "./ImageAdjustDialog";

const INSPECT: InspectInfo = {
  path: "C:\\img\\pano.png",
  format: "PNG",
  width: 2048,
  height: 1024,
  aspect_ratio: 2,
  kind: "equirectangular",
  kind_label: "360° 全景图 (2:1)",
  confidence: 0.92,
  needs_user_choice: false,
  suggested_face_size: 1024,
  is_custom_sky: false,
  notes: [],
  reasons: [],
};

const IDLE: TaskState = IDLE_TASK;

function prepareStore(): void {
  useWorkspaceStore.setState({
    imagePath: "C:\\img\\pano.png",
    imageUrl: "data:image/png;base64,iVBORw0KGgo=",
    inspect: INSPECT,
    kind: "equirectangular",
    faceSize: 1024,
    adjusted: false,
    originalPath: "C:\\img\\pano.png",
    task: IDLE,
  });
}

/** 模拟滚动容器可测量的尺寸（jsdom 默认 clientWidth/Height 为 0）。 */
function stubViewport(width: number, height: number): HTMLElement {
  const image = screen.getByAltText("待调整的源图片");
  const container = image.parentElement?.parentElement;
  if (!container) throw new Error("找不到图片滚动容器");
  Object.defineProperty(container, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(container, "clientHeight", { configurable: true, value: height });
  return container;
}

describe("ImageAdjustDialog 原尺寸 / 适应窗口", () => {
  beforeEach(() => {
    prepareStore();
  });

  it("打开时按 100% 原尺寸显示并可切到适应窗口", async () => {
    const user = userEvent.setup();
    render(<ImageAdjustDialog open onOpenChange={vi.fn()} />);

    const image = screen.getByAltText("待调整的源图片");
    expect(image).toHaveStyle({ width: "2048px", height: "1024px" });
    expect(screen.getByText("缩放：100%")).toBeInTheDocument();

    stubViewport(1024, 400);
    await user.click(screen.getByRole("button", { name: "适应窗口" }));

    // 2048x1024 -> 1024x400 视口：min(0.5, 0.390625, 1) = 0.390625
    expect(image).toHaveStyle({ width: "800px", height: "400px" });
    expect(screen.getByText("缩放：39%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "100% 原尺寸" }));
    expect(image).toHaveStyle({ width: "2048px", height: "1024px" });
    expect(screen.getByText("缩放：100%")).toBeInTheDocument();
  });

  it("视口很小的时候适应窗口不会缩到 5% 以下", async () => {
    const user = userEvent.setup();
    render(<ImageAdjustDialog open onOpenChange={vi.fn()} />);

    stubViewport(64, 32);
    await user.click(screen.getByRole("button", { name: "适应窗口" }));

    const image = screen.getByAltText("待调整的源图片");
    // 2048 * 0.05 = 102.4
    expect(image).toHaveStyle({ width: "102.4px" });
    expect(screen.getByText("缩放：5%")).toBeInTheDocument();
  });

  it("小图适应窗口不会放大超过 100%", async () => {
    const user = userEvent.setup();
    useWorkspaceStore.setState({
      inspect: { ...INSPECT, width: 100, height: 50, aspect_ratio: 2 },
    });
    render(<ImageAdjustDialog open onOpenChange={vi.fn()} />);

    stubViewport(1000, 700);
    await user.click(screen.getByRole("button", { name: "适应窗口" }));

    const image = screen.getByAltText("待调整的源图片");
    expect(image).toHaveStyle({ width: "100px", height: "50px" });
    expect(screen.getByText("缩放：100%")).toBeInTheDocument();
  });
});
