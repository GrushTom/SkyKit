# Task 05 Report — Workspace UI

Status: **implemented — gate pending owner review**
Date: 2026-12-07
Scope: `apps/desktop/` (React + Tauri shell) and the Tauri command surface. Python Core,
algorithms, face mapping, export layout, and properties output are unchanged.

## 1. Goal

Deliver a usable workspace against the real Python backend: import and inspect an image, configure
conversion and pack settings, convert and build a resource pack with live progress and cancellation,
and keep theme/layout preferences. The Three.js preview is explicitly deferred to Task 06; the
workspace shows the converted 3:2 sky texture and the six faces in the meantime.

## 2. What changed

### 2.1 Rust / Tauri

- `apps/desktop/src-tauri/src/backend.rs`: requests can now carry a UI-generated `task_id`
  (`request_with_task` / `request_on`), so progress events and `cancel_task` are associated before the
  response returns.
- `apps/desktop/src-tauri/src/lib.rs`:
  - new commands: `prepare_work_dir` (returns `$APPLOCALDATA/work`), `allow_asset_path` (grants the
    `asset:` scope for exactly one selected local file), `reveal_path` (Explorer "select" on Windows);
  - `backend_request` gained an optional `task_id`;
  - **all potentially blocking commands are now `async` and run on
    `tauri::async_runtime::spawn_blocking`** (`health`, `backend_start`, `backend_restart`,
    `backend_stop`, `backend_request`, `cancel_task`). This fixes a real defect: synchronous
    commands blocked the webview/main thread for the whole conversion, so progress events were only
    delivered in a batch after completion and `cancel_task` could not execute at all until the
    conversion had finished.
- `apps/desktop/src-tauri/tauri.conf.json`: version 0.3.0, window 1360×860 (min 1024×680),
  `assetProtocol` enabled with scope `$APPLOCALDATA/**`, CSP keeps `img-src 'self' asset: data:`.
- `apps/desktop/src-tauri/capabilities/default.json`: adds `dialog:default` (native pickers only).
- `tauri-plugin-dialog` dependency added; `tauri` now enables the `protocol-asset` feature.

### 2.2 Frontend

- `src/lib/backend.ts`: typed command wrappers (`requestResult`, `cancelTask`, `allowAssetPath`,
  `prepareWorkDir`, `revealPath`, `pickImageFile`, `pickDirectory`, `toAssetUrl`, `onFileDrop`) plus
  the four event subscriptions. This is the only place that talks to Tauri.
- `src/features/workspace/types.ts`: mirrored protocol/contract types and constants (image kinds,
  face sizes, 15 MC versions with pack formats, blend modes, defaults, task/plan/build shapes,
  helpers such as `createTaskId`, `formatBytes`, `packFormatFor`).
- `src/features/workspace/store.ts`: zustand store with persisted user settings; actions
  `initialize`, `importPath`, `importFromDialog`, `clearImage`, `convertImage`, `planPack`,
  `buildPack`, `cancelTask`, `pickOutputDir`, `reveal`, setters, `applyProgress` (only for the
  running task, monotonic).
- `src/features/workspace/components/`: `ActionBar`, `LeftPanel` (import + image settings),
  `PreviewPanel` (empty/source/converted states, seam badge, six face thumbnails, notes),
  `RightInspector` (tabs: 天空 / 接缝 / 资源包 / 导出), `StatusBar` (sidecar state, PID, task
  stage/progress, latest output path).
- `src/features/workspace/WorkspacePage.tsx`: resizeable three-panel layout, drag-and-drop
  subscription, task-progress/status subscriptions, status bar.
- `src/App.tsx`: three tabs — 工作台 (default), 运行状态, 组件库; header badge `v0.3.0 · Task 05`.
- `src/main.tsx`: dev-only `globalThis.__mcskyWorkspace` handle used by the CDP end-to-end script.
- `src/styles.css`: `.preview-checker` utility for the transparent seam area.
- Version bumped to 0.3.0 (`package.json`, `Cargo.toml`, `tauri.conf.json`, root `package.json`).

### 2.3 Data flow (unchanged constraints)

React → Tauri command/event only. No image bytes cross IPC: the frontend passes local paths, the
backend writes outputs into `$APPLOCALDATA/work`, and the UI renders files through the `asset:`
protocol after a per-file scope grant. Python stdout remains JSON Lines only.

## 3. Verification

| Check | Command | Result |
| --- | --- | --- |
| Frontend typecheck | `pnpm --filter @mcsky/desktop typecheck` | pass |
| Frontend lint | `pnpm --filter @mcsky/desktop lint` | pass |
| Frontend build | `pnpm --filter @mcsky/desktop build` | pass (JS 497.31 kB / gzip 158.51 kB, CSS 36.08 kB) |
| Rust check | `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` | pass |
| Rust tests | `cargo test --lib` (in `src-tauri`) | 4 passed |
| Python tests | `python -m pytest -q` | **145 passed** |
| Release build | `pnpm tauri build --no-bundle` | pass — `mcsky-desktop.exe` 3,817,472 B (2026-12-07 01:55) |
| End-to-end (CDP) | `node %TEMP%\mcsky_task05_e2e.mjs` | **27/27 passed** |

### 3.1 End-to-end checks (real Tauri window + real sidecar)

Driven through the WebView2 DevTools Protocol against `pnpm tauri dev`:

1. workspace initialized, work dir created under `$APPLOCALDATA/work`;
2. 2048×1024 panorama imported, detected as `equirectangular`, kind auto-selected, preview asset URL
   served via `http://asset.localhost/...`;
3. conversion produced a 3072×2048 sky texture, 6 face previews, seam score 99.60;
4. `plan_pack` reported pack_format 15, layout `.../optifine/sky/world0`, zip-only, 10 entries;
5. build produced `MySkyPack.zip` (718,294 B) and removed the intermediate pack directory;
6. panel toggles work; layout is persisted to `localStorage` (`{"left":30,"center":45,"right":25}`);
7. theme toggle applies the light theme;
8. cancellation: while converting, `cancel_task` ends the task with
   `error: 转换失败：任务已取消：convert-...`, and a following conversion still succeeds;
9. screenshots captured for review: `reports/refactor/assets/task-05-workspace-converted.png`,
   `task-05-workspace-built.png`, `task-05-workspace-final.png`.

Release smoke (after `pnpm tauri build --no-bundle`): `apps/desktop/src-tauri/target/release/mcsky-desktop.exe`
starts, window title “MC 天空材质包工具”, the sidecar is spawned on startup
(`.venv/Scripts/python.exe -u -m sky_backend serve`, two PID levels because of the venv launcher),
and closing the window terminates the app within 4 s with no orphan `sky_backend` Python process.

Note: the window is warmed up at startup, so the status bar shows “已连接” before the first import.
Release screenshots through `PrintWindow` capture only part of the WebView2 surface (known
composition limitation); the CDP screenshots below are the primary visual evidence.

## 4. Known limitations

- The center area is a converted-texture preview; the interactive Three.js sky is Task 06.
- Native file/folder dialogs cannot be exercised by the CDP script (they are OS dialogs); they were
  manually smoke-tested, and the store paths they call (`assertPath` → `importPath`, output dir
  selection) share the same code path as the scripted flows.
- Feature parity for CTS export, image adjustment (crop/stretch UI), and legacy 1.8.9 export
  options in the new UI is deferred to Task 07; the backend already supports them.
- No Playwright/Vitest suites yet (Task 08).
- The release build is `--no-bundle`; installer/updater is Task 09.

## 5. Files touched

- `apps/desktop/src-tauri/src/lib.rs`, `src/backend.rs`, `Cargo.toml`, `tauri.conf.json`,
  `capabilities/default.json`, `apps/desktop/package.json`, root `package.json`,
  `apps/desktop/src/App.tsx`, `src/main.tsx`, `src/styles.css`, `src/lib/backend.ts`,
  `src/features/workspace/**` (new), `README.md`, `docs/ai/*`, `tasks/refactor/05-workspace-ui.md`,
  `.agents/notes/implemented/architecture/2026-12-07-workspace-ui.md`.

## 6. Recommended next task

Task 06 — migrate the Three.js sky preview into the new workspace (reuse the existing
`assets/preview` renderer logic, keep face order/orientation/rotation/brightness/background/seam
visualization and resource lifecycle), then Task 07 for full feature parity.
