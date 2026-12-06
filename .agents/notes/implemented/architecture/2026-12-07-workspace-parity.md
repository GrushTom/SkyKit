# Agent Note: Workspace feature parity through existing backend services

Status: implemented

## Problem

Task 05/06 delivered the workspace shell, workbench and Three.js preview, but three legacy capabilities were still only reachable from the old PySide6 app: aspect-locked crop/stretch of the source image, CTS-named face export, and the project links in the header. Task 07 requires every user-visible workflow from the feature matrix to work in the new stack without changing any output contract, and it requires evidence per matrix row.

## Decision

Parity work is implemented as thin React/zustand flows over the existing Python services, not as new algorithms:

- Crop and stretch call the already-tested `adjust_image` protocol method (`mode=crop|stretch`, `allow_upscale` explicit). The dialog only computes selection geometry, mirroring `python-backend/src/sky_backend/core/image_adjust.py` (2:1 → 4N×2N, 3:2 → 3N×2N, min side 8). Adjusted images are written to `<work>/adjusted/<stem>_crop.png` or `_stretch.png` and re-imported through `inspect_image`; the original path is kept so “restore original” is a cheap re-inspect and the source file is never overwritten.
- CTS export reuses `export_faces` with `output_dir=<output>\cts` and the source stem, so ordering and naming stay owned by the Python side (`bottom,top,back,left,front,right`, `{stem}_{name}.png`).
- Header project links go through a Rust command with a hard-coded URL allowlist (`open_external_url`) instead of exposing shell/opener permissions or letting the webview open arbitrary URLs. The Tauri command shell is not enabled.
- Legacy 1.8.9 support needed no new UI: the MC version selector already drives `pack_layout_for()` in the backend, and the legacy path/pack_format is verified end-to-end instead of duplicated in React.
- Parity evidence uses two automations: a CDP harness that drives the real dev app through import → adjust → convert → CTS → legacy build → link check, and a golden-equality check that compares the UI conversion output byte-for-byte with a backend CLI conversion for the same input and settings.

## Alternatives considered

- Reimplement crop math in React and crop pixels on a canvas: rejected — would create a second source of truth for crop semantics and risk silent export drift.
- Mutate the imported image in place and keep a hidden backup: rejected — destroys the original file path contract and makes “restore original” stateful and fragile.
- Let the webview call `window.open` for the header links: rejected — arbitrary URL navigation from the UI; the allowlist command gives one reviewable place and keeps the capability surface tiny.
- Add a 1.8.9-specific UI flow: rejected — the backend already selects layout by `mc_version`; a second switch would risk divergence.
- Delay parity until a committed Playwright suite exists: rejected — Task 08 owns the framework; Task 07 needs verified behavior now, so the harness runs the real app and the report states the limitation.

## Consequences

- The React layer stays declarative and contract-free: all pixel work remains in the tested Python Core; parity cannot drift unless the backend changes.
- Adjusted images are copies under the app data work directory, so users can always restore the original; disk usage grows by at most one image per adjustment until the OS/app-data cleanup runs.
- The external link surface is four fixed URLs. Adding a link requires touching the Rust allowlist, which is intentional friction.
- Full parity evidence is reproducible only through the ad-hoc CDP/golden scripts recorded in the Task 07 report until Task 08 commits Playwright/Vitest; the matrix marks frontend/E2E row as `partial` with that reason.
- No output format, face order, properties key, ZIP entry, or legacy path changed; golden equality (6 faces + `sky.png` SHA-256) is the guard against regressions.
