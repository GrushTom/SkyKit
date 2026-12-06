# Task 01 — Isolate Python Core

## Prerequisite
Task 00 reviewed and approved.

## Objective
Make the existing image-processing logic callable without importing or launching PySide6.

## Steps
1. Use the approved source-to-target mapping.
2. Move or wrap modules in small increments; preserve imports where possible during transition.
3. Separate pure algorithms from UI adapters, dialogs, signals, and Qt data types.
4. Add a service layer around existing Core functions.
5. Preserve image processing semantics and output structure.
6. Add a Python entry point suitable for Sidecar execution, but do not yet integrate Tauri.
7. Add tests proving backend startup and core operations without Qt installed/importable.

## Constraints
- No algorithm rewrite.
- No face-order changes.
- No output path or properties changes.
- No broad formatting unrelated to extraction.
- Do not remove legacy UI yet.

## Acceptance
- Backend modules can import and run without PySide6.
- Existing tests pass.
- New headless tests cover the extracted service boundaries.
- A documented CLI smoke test performs a representative conversion/export.
- A migration report lists moved modules and compatibility shims.

## Status (2026-12-07)

- [x] Core moved to `python-backend/src/sky_backend/{core,models,utils}` (algorithms unchanged, relative imports only).
- [x] Static compatibility shims kept in `src/{core,models,utils}/__init__.py`; legacy UI and tests still run.
- [x] `sky_backend/services/*` path-based facades + `python -m sky_backend` single-shot CLI.
- [x] Headless tests: `test_services.py`, `test_cli.py`, `test_no_qt.py`; full suite `pytest -q` → 129 passed.
- [x] GUI smoke through shims: window `MC 天空材质包工具 v1.4.0`, exit code 0.
- [x] Migration report: `reports/refactor/phase-1-report.md`; architecture note: `.agents/notes/implemented/architecture/2026-12-07-python-core-extraction.md`.
- [ ] Gate B accepted by owner (pending).
