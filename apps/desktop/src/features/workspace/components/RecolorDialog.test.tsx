import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
import { RECOLOR_PRESETS } from "../types";

import { RecolorDialog } from "./RecolorDialog";

function openDialog(): void {
  useWorkspaceStore.setState((state) => ({
    recolor: {
      ...state.recolor,
      open: true,
      busy: false,
      color: RECOLOR_PRESETS[0]?.color ?? "#FF8A3C",
      mode: "auto",
      strength: 1,
      preview: {
        path: "C:\\work\\recolor\\recolor-pano-ff8a3c-auto.png",
        source: "C:\\img\\pano.png",
        color: "#FF8A3C",
        mode: "auto",
        width: 2048,
        height: 1024,
        bytes: 4096,
        changed: true,
      },
      previewUrl: "asset://C:\\work\\recolor\\recolor-pano-ff8a3c-auto.png",
      error: null,
      basePath: "C:\\img\\pano.png",
    },
  }));
}

describe("RecolorDialog", () => {
  beforeEach(() => {
    useWorkspaceStore.setState((state) => ({
      recolor: { ...state.recolor, open: false, busy: false, preview: null, previewUrl: null },
    }));
  });

  it("展示换色预览、模式与预设，并允许点选预设", async () => {
    const user = userEvent.setup();
    openDialog();
    render(<RecolorDialog />);

    expect(screen.getByAltText("换色后的天空")).toHaveAttribute(
      "src",
      "asset://C:\\work\\recolor\\recolor-pano-ff8a3c-auto.png",
    );
    expect(screen.getByRole("button", { name: "换色预设：黄昏" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "换色预设：极光" }));
    expect(useWorkspaceStore.getState().recolor.color).toBe("#7BE0C0");
  });

  it("换色失败时保留原图并显示原因", () => {
    useWorkspaceStore.setState((state) => ({
      recolor: {
        ...state.recolor,
        open: true,
        busy: false,
        preview: null,
        previewUrl: null,
        error: "换色失败：找不到图片",
        basePath: "C:\\img\\pano.png",
      },
    }));
    render(<RecolorDialog />);

    expect(screen.getAllByText("换色失败：找不到图片").length).toBeGreaterThan(0);
    expect(screen.queryByAltText("换色后的天空")).toBeNull();
  });

  it("「还原原色」调用 store 动作，「完成」关闭对话框", async () => {
    const user = userEvent.setup();
    openDialog();
    const resetRecolor = vi.fn(() => Promise.resolve());
    useWorkspaceStore.setState({ resetRecolor });
    render(<RecolorDialog />);

    await user.click(screen.getByRole("button", { name: "还原原色" }));
    expect(resetRecolor).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "完成" }));
    expect(useWorkspaceStore.getState().recolor.open).toBe(false);
  });
});
