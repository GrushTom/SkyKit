# Task 03 — Python Sidecar Bridge

## Prerequisite
Task 01 and Task 02 interfaces are understood.

## Objective
Connect Tauri to a managed Python Sidecar using the versioned protocol.

## Steps
1. Finalize protocol schema and error codes.
2. Implement process start, readiness, stdin writer, stdout reader, stderr log reader.
3. Correlate request IDs and task IDs.
4. Forward progress events to React.
5. Implement cancellation and graceful shutdown.
6. Detect crash, timeout, malformed output, and unexpected process exit.
7. Add development source mode and production executable mode.
8. Add integration tests using a fake backend and the real backend.

## Acceptance
- Health request succeeds.
- A long-running test task streams progress.
- Errors are structured and do not corrupt the stream.
- Cancellation is observable and leaves outputs in a defined state.
- Shutdown does not orphan child processes.
- stdout contains protocol messages only.

## Status (2026-12-07): implemented — awaiting Gate D review

- [x] 1. Finalize protocol schema and error codes (Python side, Task 01/02)
- [x] 2. Rust process start + stdout/stdin reader threads
- [x] 3. Request/task ID correlation (`request_id` routing, pending map, timeout)
- [x] 4. Progress and event forwarding (`backend://event`, `backend://status`)
- [x] 5. Cancellation and graceful shutdown (`cancel_task`, protocol `shutdown` + kill fallback)
- [x] 6. Crash, timeout, malformed-output, unexpected-exit detection (`backend://malformed`, `crashed`)
- [x] 7. Development source mode; production executable mode modelled (`MCSKY_BACKEND_EXE`)
- [x] 8. Integration tests with a fake backend and the real backend (`cargo test --lib`: 4 passed)

Verification: `pnpm -r typecheck`, `pnpm -r lint`, `pnpm build`, `cargo test --lib`,
`pnpm tauri build --no-bundle` (exe 3,479,552 B), release-exe start/close smoke (no orphan Python
processes), `pytest -q` 145 passed. Full report: `reports/refactor/task-03-report.md`.

Known limitations: no automated UI-level cancellation/health assertions yet (Playwright arrives in
Task 08); sidecar packaging into the installer is Task 08/09.
