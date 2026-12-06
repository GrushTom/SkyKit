# Agent Note: Tauri-managed Python Sidecar bridge

Status: implemented

## Problem

The Tauri shell (Task 02) only exposed a static `health` command. The Python backend already spoke
JSON Lines v1 over stdin/stdout (Task 01/02), but the desktop app had no way to launch it, route
requests, receive progress events, cancel tasks, or guarantee that closing the window does not
leave orphan `python.exe` processes behind. Without a bridge, every later UI task would either
re-implement IPC or bypass the backend entirely.

## Decision

`apps/desktop/src-tauri/src/backend.rs` owns one managed sidecar process and exposes a small,
typed bridge to the frontend:

- **One long-lived sidecar per app.** `BackendManager::start()` spawns the backend once, performs a
  `health` handshake before reporting `ready`, and reuses that process for later requests.
- **Launch modes.** Development mode resolves the repository's `.venv\Scripts\python.exe` (or
  `python` on PATH), runs `python -u -m sky_backend serve`, and injects
  `PYTHONPATH=python-backend/src`. Production/executable mode is already modelled via
  `SidecarConfig::from_executable()` (reserved for Task 08/09); resolution can be overridden with
  `MCSKY_PROJECT_ROOT` / `MCSKY_BACKEND_EXE`.
- **Three background threads.** A stdout reader parses one JSON object per line: responses are
  routed to the pending request by `request_id`, `event` messages are forwarded to the
  `backend://event` Tauri channel, and non-JSON lines go to `backend://malformed` without breaking
  the stream. A stderr reader forwards each line to `backend://log`. The third is the request
  waiter's own `recv_timeout`.
- **Requests are correlated, never fire-and-forget.** `request()` generates
  `req-<pid>-<counter>`, registers an `mpsc::Sender` in the pending map before writing, and waits
  with a timeout. Timeouts remove the pending entry and return a structured Chinese error.
- **Cancellation goes through the protocol.** `cancel_task(task_id)` invokes the backend's
  `cancel_task` method; no process killing is used for task-level cancellation.
- **Shutdown is graceful first, forceful last.** `stop_inner()` sends the protocol `shutdown`
  request, waits up to `shutdown_timeout` polling `try_wait`, then kills the process as a last
  resort, joins both reader threads, and copies stderr/stdout draining so pipes do not block.
  `RunEvent::ExitRequested` / `RunEvent::Exit` call `stop_silent()`; `Drop` does the same.
- **Crash detection.** If stdout hits EOF while `stopping` is false, the manager flips the status to
  `crashed`, wakes all pending requests with an error, and lets the UI offer a restart
  (`backend_restart` = stop + start).
- **Status is shared state.** `BackendStatus` (state, pid, version, protocolVersion, methods,
  message) is stored in the manager and also emitted on `backend://status`, so the React status page
  and later workspace UI observe changes through one channel.

The Rust side deliberately contains no image-processing logic; it only supervises the process and
moves JSON. Frontend code talks to Tauri commands/events only (`src/lib/backend.ts`), never to
Python directly, and every subscription returns an unlisten function that React effects call on
cleanup.

## Alternatives considered

- **Short-lived process per request.** Simple, but loses the append-only protocol model, makes
  progress events and cancellation awkward, and would re-pay startup cost on every conversion. The
  target architecture explicitly asks for one managed long-lived sidecar.
- **Implement the bridge in the frontend (spawn via a shell plugin).** Grants the webview process
  control the backend would otherwise mediate; rejected due to the least-privilege rule in
  `AGENTS.md`.
- **Use Tauri's built-in `Command::new(...).spawn()` without a pending-map.** Would force the UI to
  parse raw stdout lines itself and duplicate protocol knowledge in TypeScript; rejected.
- **Frontend WebSocket/IPC server inside Python.** Adds a listening socket and a new trust surface;
  stdin/stdout JSON Lines is already specified and tested.

## Consequences

- Gains: the desktop app can start, query, stream progress from, cancel, and cleanly stop the
  backend; crash and malformed-line handling are localized and testable; no new dependencies.
- Costs: the manager owns mutable process state behind mutexes, so request/stop races need the
  pending-map cleanup and stopping flags to stay correct. The development launch path depends on a
  repository checkout (`.venv`, `python-backend/src`); production bundling of the sidecar remains a
  Task 08/09 concern. Windows only: console windows are hidden via `CREATE_NO_WINDOW`, and a debug
  `python.exe` child remains visible in Task Manager, which is expected.
- Known limitation: `stop()` inside the `Drop` implementation cannot run async cleanup; it uses the
  same blocking helper, bounded by `shutdown_timeout`.
