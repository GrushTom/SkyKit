# Agent Note: Workspace UI and non-blocking Tauri bridge

Status: implemented

## Problem

Task 05 required a usable workspace against the real Python sidecar: import and inspect an image,
configure conversion/pack settings, convert and build with live progress and cancellation, and
persist theme/layout preferences. The Task 03 shell exposed synchronous Tauri commands that called
into the sidecar. During end-to-end verification, conversion blocked the webview main thread: all
progress events arrived in one batch after completion, and `cancel_task` could not run until the
conversion had already finished (cancel returned `TASK_NOT_FOUND` or silently succeeded too late).
An earlier attempt to fix cancellation at the store layer (wrong `task_id`/`taskId` argument name)
did not address the real root cause.

## Decision

- **Potentially blocking Tauri commands are `async` and run on
  `tauri::async_runtime::spawn_blocking`** (`health`, `backend_start`, `backend_restart`,
  `backend_stop`, `backend_request`, `cancel_task`). Fast commands (`backend_status`) stay
  synchronous. This keeps the webview responsive while the sidecar renders, so progress streams
  live and `cancel_task` can execute mid-task.
- The React workspace owns no algorithms. It calls typed wrappers in `src/lib/backend.ts`, which is
  the only module allowed to talk to Tauri. Parameters are sent in the protocol's snake_case shape;
  results are mapped to camelCase view models in the feature layer.
- The UI generates `task_id` per run and passes it to `backend_request`; progress events are
  filtered by that id and only applied to the running task, monotonically.
- Local files are never sent through IPC. The sidecar writes outputs to `$APPLOCALDATA/work`; the UI
  requests a per-file `asset:` scope grant (`allow_asset_path`) and renders through `asset.localhost`.
  Theme and workspace settings persist in `localStorage` (`mcsky-workspace`); the store persists only
  user settings, never task results or large buffers.
- The workspace warms the sidecar on mount (`fetchHealth`) so the first import does not pay
  interpreter start-up cost and the status bar can report a connected backend early. The backend
  still starts lazily from a stopped state on first command.
- Three.js preview remains a placeholder in Task 05; converting the sky texture into a 3D scene is
  Task 06 so that the workspace could be verified end-to-end first.

## Alternatives considered

- **Keep synchronous commands and poll progress from the frontend.** Rejected: the webview thread is
  blocked, so no frontend code (including the cancel button handler) can run; polling cannot fix a
  blocked event loop.
- **Run the sidecar request on a raw `std::thread` and emit events from there.** Rejected: duplicates
  what `spawn_blocking` already provides and leaks thread lifecycle handling into each command.
- **Send image data (or Base64) to the frontend for preview.** Rejected by the project rules: large
  payloads through JSON are slow and memory-hungry; validated local paths plus `asset:` scope grants
  keep the protocol clean.
- **Put renderer state in Zustand.** Rejected: Three.js objects are not serializable and would leak
  across unmounts; the renderer stays inside the component/session and is disposed on unmount.
- **Build feature parity (CTS export, image adjust, 1.8.9 options) in Task 05.** Rejected: the task
  is the workspace shell; parity items are Task 07 so each change stays reviewable.

## Consequences

- Cancellation is now observable: the task ends with a structured CANCELLED error and the UI remains
  usable; verified by a CDP end-to-end run (27/27 checks) against the real sidecar.
- Progress events stream during long conversions. The cost is that every blocking command allocates a
  blocking task; this is negligible at the app's concurrency (one conversion at a time).
- The status bar now shows the sidecar as connected right after startup, which changes release smoke
  expectations: the sidecar is started by the workspace warm-up rather than by the first conversion.
- The workspace depends on `asset:` protocol scope being granted per imported file; forgetting
  `allow_asset_path` produces a broken image, so the store keeps that call adjacent to every import.
- The dev-only `globalThis.__mcskyWorkspace` handle is a test seam; it is compiled into dev builds
  only and must not be relied on by production code.
