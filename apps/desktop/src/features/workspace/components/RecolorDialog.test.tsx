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

  it("「还原原色」调用 store 动作，「取消」关闭对话框", async () => {
    const user = userEvent.setup();
    openDialog();
    const resetRecolor = vi.fn(() => Promise.resolve());
    useWorkspaceStore.setState({ resetRecolor });
    render(<RecolorDialog />);

    await user.click(screen.getByRole("button", { name: "还原原色" }));
    expect(resetRecolor).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(useWorkspaceStore.getState().recolor.open).toBe(false);
  });

  it("没有图层修改时点击「确定」直接应用换色，不弹确认", async () => {
    const user = userEvent.setup();
    openDialog();
    useWorkspaceStore.setState({ layers: [], appliedLayers: [], layerHistory: [] });
    const applyRecolor = vi.fn(() => Promise.resolve());
    useWorkspaceStore.setState({ applyRecolor });
    render(<RecolorDialog />);

    await user.click(screen.getByRole("button", { name: "确定" }));
    expect(applyRecolor).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("应用换色会重置画布")).toBeNull();
  });

  it("画布有图层修改时点击「确定」先提示会重置画布", async () => {
    const user = userEvent.setup();
    openDialog();
    useWorkspaceStore.setState({
      layers: [
        {
          id: "layer-1",
          kind: "image",
          name: "cloud.png",
          path: "C:\\img\\cloud.png",
          imageUrl: "asset://cloud",
          aspect: 1,
          visible: true,
          opacity: 1,
          blend: "normal",
          lon: 180,
          lat: 0,
          widthDeg: 60,
          rotation: 0,
          flipH: false,
          flipV: false,
          edge: {
            strokePx: 0,
            strokeColor: "#000000",
            erodePx: 0,
            blurPx: 0,
            decontaminate: true,
            darken: 0,
          },
        },
      ],
      appliedLayers: [],
      layerHistory: [],
    });
    const applyRecolor = vi.fn(() => Promise.resolve());
    useWorkspaceStore.setState({ applyRecolor });
    render(<RecolorDialog />);

    await user.click(screen.getByRole("button", { name: "确定" }));
    expect(applyRecolor).not.toHaveBeenCalled();
    expect(screen.getByText("应用换色会重置画布")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "确定并重置画布" }));
    expect(applyRecolor).toHaveBeenCalledTimes(1);
  });
});
