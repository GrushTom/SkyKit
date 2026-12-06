# Phase 2 Report — Python JSON Lines Protocol (v1)

Status: **implemented and verified (Python side)**. Gate C is met for the Python contract; the
Rust/Tauri half of the sidecar (process manager, event forwarding, crash recovery) remains for
Task 03. Task 02 (Tauri bootstrap) is **blocked**: this machine has no Rust toolchain and no MSVC
C++ build tools (details at the end).

## 1. What was built

| Area | File | Notes |
| --- | --- | --- |
| Protocol spec & envelopes | `python-backend/src/sky_backend/protocol/spec.py` | `PROTOCOL_VERSION = 1`, request/response/event dataclasses, strict param validators (`get_str`, `get_int`, `get_bool`, `get_face_size`, `get_box`, `get_size`, `parse_sky`), protocol error codes |
| Method handlers | `python-backend/src/sky_backend/protocol/methods.py` | Nine methods mapped onto the existing `services/*` facades; `TaskContext` carries progress + cancel event |
| Server loop | `python-backend/src/sky_backend/protocol/server.py` | stdin reader, single-writer stdout lock, thread-pool for async methods, task registry, duplicate-ID rejection, cooperative cancellation, graceful shutdown |
| Package exports | `python-backend/src/sky_backend/protocol/__init__.py` | Public imports |
| CLI | `python-backend/src/sky_backend/cli.py` | New `serve` subcommand (`--max-workers`, `--log-level`); single-shot commands unchanged |
| Error model | `python-backend/src/sky_backend/errors.py` | Added protocol error codes and `TaskCancelled`; `BackendError` now preserves protocol codes instead of collapsing them to `INTERNAL_ERROR` |
| Cancellation plumbing | `services/convert.py`, `services/adjust.py`, `services/pack.py` | `except TaskCancelled: raise` before the generic handlers so cancellation is not converted into `CONVERSION_FAILED` |
| Protocol tests | `python-backend/tests/test_protocol.py` | 16 tests, one child process per test |
| Docs | `docs/ai/04-python-protocol.md`, `docs/ai/01-architecture.md`, `docs/ai/02-migration-plan.md`, `python-backend/README.md` | Contract, current state, phase status, usage |
| Decision record | `.agents/notes/implemented/architecture/2026-12-07-python-json-protocol.md` | Why a custom JSON Lines protocol and the rejected alternatives |

No algorithm was changed. `sky_backend.core/*`, `models/*`, `utils/*` are untouched by this phase;
the legacy PySide6 UI keeps working through the Phase 1 shims.

## 2. Contract summary

- Transport: UTF-8 JSON Lines on stdin/stdout; stdout protocol-only, logs on stderr; max line
  length 1 MiB.
- Envelopes: request `{protocol_version, type:"request", request_id, method, params, task_id?}`;
  event `{…, type:"event", task_id, event:"progress", data:{stage, progress, message}}`;
  response `{…, type:"response", request_id, task_id?, ok, result|error}`.
- Methods: `health`, `inspect_image`, `convert_image`, `adjust_image`, `plan_pack`, `build_pack`,
  `export_faces`, `cancel_task`, `shutdown`. Long-running ones are async and emit progress with
  stages `convert` / `pack` / `faces` / `adjust`.
- Validation is strict: unknown params are rejected, `face_size ∈ {256,512,1024,2048}`, `kind ∈
  {auto,equirectangular,cubemap,plain}`, `blend` from the nine OptiFine modes, crop boxes are
  four non-negative integers with `right>left`, `bottom>top`.
- Errors: protocol codes (`INVALID_REQUEST`, `UNSUPPORTED_PROTOCOL_VERSION`, `UNKNOWN_METHOD`,
  `DUPLICATE_REQUEST_ID`, `TASK_NOT_FOUND`, `CANCELLED`, `SHUTTING_DOWN`, `INVALID_ARGUMENT`) plus
  the existing business codes (`FILE_NOT_FOUND`, `INVALID_IMAGE`, …). Task-scoped failures carry
  the top-level `task_id`.
- Cancellation is cooperative at progress checkpoints; `shutdown` cancels all tasks, waits for
  workers, replies, and exits 0. Duplicate in-flight `request_id` is rejected, not coalesced.

## 3. Verification (commands and exact results)

```
.venv\Scripts\python.exe -m pytest -q
→ 145 passed in 21.69s          # 110 legacy GUI + 19 Phase-1 headless + 16 protocol

.venv\Scripts\python.exe -m pytest python-backend/tests/test_protocol.py -q
→ 16 passed in 9.47s

.venv\Scripts\python.exe -m compileall -q src python-backend\src
→ exit 0
```

Protocol smoke (`%TEMP%\proto_smoke.py`, child process `python -m sky_backend serve`):

```
HEALTH {"service":"sky_backend","version":"0.1.0","protocol_version":1,"qt_required":false,
        "methods":["health","inspect_image","convert_image","adjust_image","plan_pack",
                   "build_pack","export_faces","cancel_task","shutdown"]}
CONVERT_OK True error None
EVENT_COUNT 13 PROGRESS [2,5,10,10,20,31,42,52,63,75,78,88,100]
SKY_EXISTS True FACES ['bottom.png','east.png','north.png','south.png','top.png','west.png']
SKY_SIZE (768, 512)
UNKNOWN_METHOD UNKNOWN_METHOD
SHUTDOWN_OK True
EXIT 0 STDOUT_LINES 17 NON_JSON 0 STDERR_LINES 3
```

Test coverage in `test_protocol.py`: health; malformed JSON; non-object payload; unsupported
version; unknown method; invalid params (missing `output_dir`, `face_size=300`, unknown param);
inspect; convert progress + artifacts; duplicate `request_id`; cancel running task; cancel unknown
task; 1.8.9 ZIP-only build (legacy paths, `pack_format=1`); CTS face export order/names; graceful
shutdown; stdout purity; two concurrent tasks.

## 4. Behavior preserved

- Conversion algorithms, face order/orientation, OptiFine modern + 1.8.9 legacy layouts,
  properties content, ZIP-only semantics, CTS naming, crop/resize rules: untouched; the protocol
  delegates to the same service layer that the Phase-1 tests and 110 legacy tests cover.
- Legacy GUI still runs through the static-import shims (`src/core/__init__.py` etc.).

## 5. Known limitations / not yet done

- No crash/orphan recovery, heartbeat, or restart supervision (Task 03, Rust side).
- Cancellation granularity is the algorithm's progress checkpoint (per face / per file); a
  cancelled pack build may leave temp `.name_building` content only if the process is killed
  (normal cancellation cleans up).
- No backpressure or request-rate limits beyond `--max-workers` and the 1 MiB line cap.
- No golden-fixture image-diff regression suite yet (Phase 7 / Task 08).
- PyInstaller backend artifact and Sidecar packaging not produced in this phase.

## 6. Blocker for Task 02 (Tauri bootstrap)

Environment probe on 2026-12-06:

```
node v24.12.0, npm, pnpm 10.28.0, WebView2 Runtime 158.0.4370.61
rustc: not found      cargo: not found      cargo-tauri: not found
cl.exe / link.exe / rc.exe: not found       Windows SDK: not found      vswhere.exe: not found
```

Installing the Rust toolchain and Visual Studio Build Tools (Windows SDK + MSVC) is a multi-GB
system-level change. Per `AGENTS.md` rule 13 ("ask before high-risk changes") this needs explicit
owner approval. Proposed command outline (to run only after approval):

```powershell
winget install --id Rustlang.Rustup -e
rustup default stable-msvc
winget install --id Microsoft.VisualStudio.2022.BuildTools -e ^
  --override "--quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

After that, Task 02 can scaffold the pnpm workspace + `apps/desktop` (React/TS/Vite) + `src-tauri`,
then Task 03 wires the Rust sidecar manager to this protocol.

## 7. Recommended next step

1. Owner approves the toolchain installation above.
2. Then Task 02: pnpm workspace, React + TypeScript + Vite shell, Tauri 2 project, backend binary
   artifact plan; run `pnpm build` / `cargo check` / `tauri build` smoke.
3. Then Task 03: Rust `PythonSidecar` process manager, command layer for the nine methods,
   progress event forwarding, cancellation, crash/timeout handling, integration tests with the
   real backend and a fake backend.
