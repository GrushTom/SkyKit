# Task 07 report — feature migration (parity)

Status: implemented — gate pending owner review (Gate E/F in progress; F relies on the golden checks below, full fixture suite still scheduled for Task 08).

## 1. Goal

Migrate the remaining user-visible capabilities of the legacy PySide6 app into the Tauri/React workspace without changing any conversion or export contract, and record matrix evidence.

## 2. Changes

### Image adjustment (crop / stretch / restore)

- `apps/desktop/src/features/workspace/geometry.ts` (new): aspect helpers (`aspectForKind`, `targetSizeFor`), largest-centered crop, box normalization with aspect lock, drag-to-create geometry. Mirrors backend `core/image_adjust.py` semantics (2:1 → 4N×2N, 3:2 → 3N×2N, min side 8, no implicit upscale).
- `apps/desktop/src/features/workspace/components/ImageAdjustDialog.tsx` (new): modal editor showing the image at its natural pixel size in a scrollable viewport, with a locked-aspect selection box (drag empty area to create, drag inside to move, corner handles to resize), plus “max centered box”, “crop by ratio”, “stretch whole image”, “restore original”, “apply selection”.
- `store.ts`: new actions `applyCrop`, `applyStretch`, `restoreOriginal` and state `originalPath` / `adjusted`; outputs go to `<work>/adjusted/<stem>_crop.png` / `_stretch.png`, never overwriting the source; `importPath` accepts an `adjusted` flag so the original path is remembered.
- `ActionBar.tsx`: “调整图片” button (disabled without an image or while a task runs).

### CTS face export

- `store.ts::exportCtsFaces`: calls backend `export_faces` with `output_dir=<output>\cts` and `source_stem` from the (original) image file name.
- `RightInspector.tsx` export tab: “CTS 六面图” block with the expected file pattern, an export button, and a per-face file list with “locate” (reveal in Explorer).

### Header project links

- `App.tsx`: four header icon buttons (GitHub / QQ group / Blog / Bilibili) with tooltips and aria labels; rendered only in the Tauri runtime.
- `backend.ts::openExternalUrl` → Rust `open_external_url` command with a hard-coded allowlist of those four URLs (rejects anything else), opened through the OS default browser.

### Legacy 1.8.9 visibility

- The MC version selector already lists `1.8.9`; the backend writes `assets/minecraft/mcpatcher/sky/world0/sky1.png|sky1.properties` with `pack_format=1`. Verified end-to-end through the new UI (see evidence).

## 3. Verification

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `pnpm --filter @mcsky/desktop typecheck` | pass |
| ESLint | `pnpm --filter @mcsky/desktop lint` | pass |
| Frontend build | `pnpm --filter @mcsky/desktop build` | pass (index 516.65 kB / gzip 164.43 kB; three chunk 542.92 kB lazy) |
| Rust check | `cargo check` (src-tauri) | pass |
| Python regression | `.venv\Scripts\python.exe -m pytest -q` | **145 passed** |
| CDP end-to-end | `node %TEMP%\mcsky_task07_e2e.mjs` (dev app + CDP 9225) | **14/14 passed** |
| Golden output equality | `%TEMP%\mcsky_task07_golden.py` | **7/7 files byte-identical** |
| Release build | `pnpm tauri build --no-bundle` | pass |
| Release smoke | launch app, wait, close | sidecar spawned; window alive; no orphan Python |

### CDP end-to-end checks (14)

import panorama (2048×1024, kind equirectangular) → open adjust dialog → aspect-locked crop to 1024×512 (adjusted, `_crop.png`) → restore original (2048×1024) → stretch to 4096×2048 → convert to 3×2 sky (3072×2048) → CTS export returns faces in `bottom,top,back,left,front,right` order named `pano_<face>.png`, each 1024×1024 → 1.8.9 build writes `mcpatcher/sky/world0/sky1.*`, `pack_format=1`, `source=./sky1.png` → four header link buttons present → converted `sky.png` exists → no console errors.

### Golden equality

The UI conversion (`<work>/convert`) was compared with a fresh backend CLI conversion (`python -m sky_backend convert -i pano.png -o cli_convert --kind equirectangular --face-size 1024`): `sky.png` and all six `cubemap/*.png` had identical SHA-256 hashes. This proves the React/Tauri path does not alter the output contract.

### Screenshots

- `reports/refactor/assets/task-07-adjust-dialog.png` — adjustment dialog with locked-ratio selection.
- `reports/refactor/assets/task-07-workspace.png` — workspace after CTS/legacy export (header links, adjust button, status bar).

## 4. Limitations

- The CDP end-to-end script is an ad-hoc verification harness in `%TEMP%`, not yet a committed Playwright suite (Task 08). Drag gestures inside the dialog are exercised through the same geometry functions but not through synthetic pointer events.
- The header link buttons only prove the allowlist command exists; opening the OS browser is not asserted (would steal focus).
- `is_custom_sky` remains a computed-but-unused detection flag; exposed behavior is unchanged (users still choose “普通图片 3×2 六等分” for a pre-built sky texture).
- No change to any output format, face mapping, properties key, or ZIP layout.

## 5. Files changed

New: `src/features/workspace/geometry.ts`, `src/features/workspace/components/ImageAdjustDialog.tsx`, this report, screenshot assets, agent note.

Modified: `store.ts`, `types.ts`, `ActionBar.tsx`, `RightInspector.tsx`, `App.tsx`, `lib/backend.ts`, `src-tauri/src/lib.rs`, `package.json` / `Cargo.toml` / `tauri.conf.json` (0.5.0), `README.md`, `docs/ai/01-architecture.md`, `docs/ai/02-migration-plan.md`, `docs/ai/03-feature-matrix.md`, `docs/ai/05-ui-guidelines.md`, `tasks/refactor/07-feature-migration.md`.

## 6. Recommended next task

Task 08 — testing: commit Playwright desktop E2E, Vitest unit tests for store/geometry, golden fixtures, and protocol/lifecycle coverage.
