import { expect, gotoWorkspace, test } from "./fixtures";

/**
 * 真实浏览器 WebGL 检查：验证 3D 预览渲染器能创建上下文、响应上下文丢失，
 * 并在 dispose 后移除画布（避免 GPU 资源泄漏）。
 */
test("WebGL 上下文丢失会触发错误回调且 dispose 清理画布", async ({ page }) => {
  await gotoWorkspace(page);

  const result = await page.evaluate(async () => {
    const module = (await import("/src/lib/sky-preview.ts")) as {
      SkyPreviewRenderer: new (
        container: HTMLElement,
        options: Record<string, unknown>,
        callbacks: { onError?: (message: string) => void },
      ) => {
        canvasElement: HTMLCanvasElement;
        getState: () => { webglOk: boolean };
        dispose: () => void;
      };
    };

    const container = document.createElement("div");
    container.style.width = "320px";
    container.style.height = "200px";
    document.body.appendChild(container);

    const errors: string[] = [];
    const renderer = new module.SkyPreviewRenderer(
      container,
      {},
      {
        onError: (message: string) => {
          errors.push(message);
        },
      },
    );

    const canvas = renderer.canvasElement;
    const hasWebgl =
      canvas.getContext("webgl2") !== null || canvas.getContext("webgl") !== null;

    const lostEvent = new Event("webglcontextlost", { cancelable: true });
    canvas.dispatchEvent(lostEvent);
    const state = renderer.getState();

    renderer.dispose();
    renderer.dispose(); // 幂等：重复调用不应抛异常

    const canvasRemoved = container.querySelector("canvas") === null;
    container.remove();

    return {
      hasWebgl,
      stateWebglOk: state.webglOk,
      errors,
      canvasRemoved,
      preventDefaulted: lostEvent.defaultPrevented,
    };
  });

  expect(result.hasWebgl).toBe(true);
  expect(result.stateWebglOk).toBe(false);
  expect(result.errors.some((message) => message.includes("WebGL 上下文丢失"))).toBe(
    true,
  );
  expect(result.preventDefaulted).toBe(true);
  expect(result.canvasRemoved).toBe(true);
});
