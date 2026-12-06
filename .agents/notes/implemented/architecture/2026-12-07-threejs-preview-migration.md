# Agent Note: Migrate Three.js sky preview into the React workspace

Status: implemented

## Problem

The legacy preview lived in `assets/preview/` as an 864-line IIFE loaded by Qt WebEngine. The Tauri
workspace needs an interactive 3D sky preview that renders the converted six faces without changing
face order, basis vectors, UV mapping, camera orientation, or control semantics. The renderer must
also fit React's mount/unmount lifecycle, release GPU resources deterministically, and stay out of
the first screen bundle.

## Decision

Port `preview.js` to a framework-agnostic TypeScript renderer (`apps/desktop/src/lib/sky-preview.ts`)
with a React wrapper (`SkyPreviewCanvas`) that owns construction, property updates, and disposal.

- Meta definitions (face order, face labels, basis vectors, option/state types) live in
  `sky-preview-meta.ts`, which does not import `three`; the renderer module imports and re-exports
  them. The canvas dynamically imports the renderer module so Three.js is a lazy chunk.
- Rendering semantics are preserved exactly: camera at origin facing −Z at `yaw = 0`, drag =
  `yaw - dx*0.25 / pitch + dy*0.25`, wheel FOV 30–100 with the legacy step, double-click reset,
  `flipY = false`, sRGB output, clamped/linear textures without mipmaps, checker/black/gradient
  background classes, seam line inset 0.994, direction sprites at radius 0.86, auto-rotation around
  `+Z` using `autoRotateSpeed` degrees per second.
- Asynchronous texture loads carry a generation token so a stale image cannot replace a newer
  cubemap; repeat `setCubemap` calls are idempotent.
- `dispose()` cancels RAF/timers, disconnects `ResizeObserver`, removes pointer/wheel/dblclick and
  context-loss listeners, disposes textures/materials/geometries, disposes the renderer, forces
  context loss, and removes the canvas.
- `THREE.Timer` replaces `THREE.Clock` because `Clock` is deprecated in three 0.187.
- The preview panel keeps the 2D texture view as the non-converted default and switches to 3D once a
  cubemap exists; users can toggle views at any time.

## Alternatives considered

- **Keep the iframe + legacy HTML/JS preview.** Requires no port and would reuse verified code, but
  couples the React shell to a second runtime document, makes theming/state integration awkward, and
  keeps an untyped 864-line IIFE as a long-term dependency of the new app. Rejected because the port
  preserves behavior while producing typed, testable code.
- **Render with React Three Fiber.** Rejected per task constraints: the existing imperative renderer
  is small, and R3F would add a second three.js integration model without a proven benefit.
- **Draw the preview with a CSS 3D / canvas 2D approximation.** Rejected: cannot match perspective,
  seams, and labels of the in-game sky.

## Consequences

- The new app no longer depends on Qt WebEngine for the preview; Three.js is isolated in a lazy
  chunk (~543 kB / 136 kB gzip) that loads only when the 3D view mounts.
- Behavior parity is structural (same basis/UV/controls) and verified by a face-sampling e2e and
  rendered-pixel checks; there is no automated pixel-diff against the legacy canvas yet. Task 08
  should add golden-image comparison for representative panoramas.
- The legacy `assets/preview/*` files remain for the Qt application until it is retired.
- Dev automation relies on the renderer being exposed as `window.__mcskyPreviewRenderer` under
  `import.meta.env.DEV`; this handle is intentionally absent from production builds.
