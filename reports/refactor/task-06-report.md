# Task 06 Report — Three.js Sky Preview Migration

Status: implemented — gate pending owner review.
Date: 2026-12-07

## Goal

Move the sky preview from the legacy Qt/WebEngine implementation to the React workspace without
changing the rendering contract: face order, UV mapping, coordinate system, rotation, brightness,
background modes, seam overlay, direction labels, and pointer controls must match the legacy
`assets/preview/preview.js` behavior. React owns the component lifecycle; Three.js owns rendering.

## What was added

### Renderer (framework-agnostic)

- `apps/desktop/src/lib/sky-preview-meta.ts`
  - Face order / face names / background modes / option and state types / six-face basis vectors
    (`SKY_FACE_BASIS`, identical to `src/core/cubemap.py` and the legacy preview).
  - Kept free of `three` so non-preview code (and the first chunk) does not pull in the renderer.
- `apps/desktop/src/lib/sky-preview.ts`
  - `SkyPreviewRenderer`: owns `WebGLRenderer`, scene, camera, 6 textured faces, seam overlay,
    direction sprites, pointer/wheel handlers, resize handling, animation loop, texture lifecycle.
  - Public API: `setCubemap`, `setOptions`, `setView`, `resetView`, `setSkyRotation`,
    `debugSample`, `getState`, `dispose`.
  - Preserves legacy semantics: camera at origin looking down −Z (north) at `yaw = 0`; drag updates
    yaw/pitch; wheel adjusts FOV clamped to 30–100; double-click resets view; default options
    `brightness=1, background=checker, showSeams=false, showLabels=true, autoRotate=false,
    autoRotateSpeed=2, fov=80, skyRotation=0`.
  - Uses `THREE.Timer` (no deprecated `Clock`), `SRGBColorSpace`, `flipY = false`, clamped/linear
    textures without mipmaps, and `pixelRatio` capped at 2.
  - Loads face textures asynchronously with a generation token so a stale image can never overwrite
    a newer cubemap; `dispose()` removes the canvas, cancels RAF/timers, disconnects the
    `ResizeObserver`, removes listeners, disposes textures/materials/geometries/renderer, and forces
    context loss.

### React integration

- `apps/desktop/src/features/workspace/components/SkyPreviewCanvas.tsx`
  - Dynamically imports the renderer (keeps Three.js in its own chunk), creates it on mount,
    forwards `faces`/`options`, disposes on unmount, reports WebGL failures with a Chinese
    fallback message, and exposes the renderer as `window.__mcskyPreviewRenderer` in dev builds
    for automated sampling.
- `apps/desktop/src/features/workspace/components/PreviewPanel.tsx`
  - Two view modes: **3D 实时预览** (default once a conversion exists) and **2D 贴图** (3×2 sky
    texture + six face thumbnails, preserved from Task 05).
  - 3D controls: reset view, brightness slider (20–300 %), background select (checker/black/
    gradient), sky-rotation slider (0–360°), auto-rotate / show-seams / direction-labels switches.
- `apps/desktop/src/styles.css`: `.sky-bg-*`, `.sky-preview-canvas`, `.range-slider` utilities.

### Dependencies / versions

- `three@0.187.0` + `@types/three@0.187.0` (ISC / MIT).
- Version bumped to **0.4.0** in root `package.json`, `apps/desktop/package.json`,
  `apps/desktop/src-tauri/Cargo.toml`, `tauri.conf.json`, and the header badge
  (`v0.4.0 · Task 06`).

## Verification

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm -r typecheck` | pass |
| Lint | `pnpm --filter @mcsky/desktop lint` | pass |
| Production build | `pnpm --filter @mcsky/desktop build` | pass — `index` 503.58 kB (gzip 160.14), `sky-preview` 542.92 kB (gzip 136.13, dynamic chunk) |
| Rust check | `cargo check` (src-tauri) | pass |
| Tauri release build | `pnpm tauri build --no-bundle` | pass — `target/release/mcsky-desktop.exe` 3,941,888 B (2026-12-07 02:22) |
| Release smoke | start exe → wait 10–12 s → close | pass — window title 「MC 天空材质包工具」, sidecar spawned (pid child of app), graceful close, no orphan processes |
| Python tests | `python -m pytest -q` | 145 passed |
| Preview e2e (CDP, dev) | `%TEMP%\mcsky_task06_e2e.mjs` | **12/12 pass** |

### Preview e2e detail (dev build, WebView2 via CDP)

- Imported a generated 2048×1024 panorama, converted at 1024 face size → 3072×2048 sky.
- 3D canvas ready: `webglOk = true`, `canvas = 687×465`, `client = 519×351`,
  `cubemapReady = true`, `faceCount = 6`.
- `debugSample` face picks for north/east/south/west/top/bottom all matched the expected faces.
- Toggling seams / labels / background changed rendered pixels.
- Brightness 0.2 → 2.0 raised the sampled pixel sum from 192.19 to 322.40.
- Auto-rotate advanced the sky rotation 1.41° in 0.7 s.
- Reset restored `yaw = pitch = 0`, `fov = 80`.
- Switching back to 2D disposed the canvas and cleared `window.__mcskyPreviewRenderer`.
- Screenshot evidence: `reports/refactor/assets/task-06-preview-3d.png`.
- Crash handling spot-check: killing the sidecar produced state `crashed` with
  「Python 后端进程意外退出」; `backend_restart` returned to `ready` with a new PID.

## Known limitations

- No automated pixel-diff regression between the legacy Canvas preview and the new renderer;
  parity was checked structurally (face order / basis / UV / control behavior) and with a
  face-sampling e2e. A golden-image comparison is recommended in Task 08.
- `three` is a ~543 kB chunk (gzip 136 kB); it is lazy-loaded and only fetched when the 3D view
  mounts. Vite warns about the >500 kB chunk.
- Direction labels are Sprites (depth-test disabled), matching the legacy look; no per-label DOM.
- Preview requires WebGL; unsupported environments show a Chinese hint instead of a preview.
- The legacy `assets/preview/*` bundle is left untouched for the Qt application; it is no longer
  used by the Tauri app.
- Only one app instance should run per WebView2 user-data directory: launching the release exe while
  the dev instance was still running caused the release process to exit with `0xc0000409`
  (`panic = "abort"`). With the dev instance stopped, two consecutive release smoke runs passed.
  A single-instance guard is not implemented yet; consider adding `tauri-plugin-single-instance` in a
  later task.
- The Tauri window screenshot obtained via `PrintWindow` omits the WebView2-composited right edge of
  the header (version badge / theme toggle); this is a capture limitation, not a UI defect (verified
  via CDP screenshots in dev).

## Files changed

- Added: `apps/desktop/src/lib/sky-preview.ts`, `apps/desktop/src/lib/sky-preview-meta.ts`,
  `apps/desktop/src/features/workspace/components/SkyPreviewCanvas.tsx`.
- Changed: `apps/desktop/src/features/workspace/components/PreviewPanel.tsx`,
  `apps/desktop/src/styles.css`, `apps/desktop/src/App.tsx`, `apps/desktop/package.json`,
  `apps/desktop/src-tauri/Cargo.toml`, `apps/desktop/src-tauri/tauri.conf.json`, root `package.json`,
  `apps/desktop/src-tauri/Cargo.lock`, `pnpm-lock.yaml`, docs, task checklist, README.

## Recommended next task

Task 07 — feature parity and regression: CTS face export, image adjustment (crop/stretch), 1.8.9
layout option, remaining settings, and feature-matrix sign-off.
