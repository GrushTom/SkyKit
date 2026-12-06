# Task 02 — Tauri + React Bootstrap

## Prerequisite
Audit approved. Python Core extraction may proceed in parallel only if ownership and interfaces are clear.

## Objective
Create the minimal desktop shell and frontend foundation.

## Steps
1. Verify current Node, Rust, pnpm, Tauri CLI, and WebView2 prerequisites.
2. Create pnpm workspace only after checking existing repository tooling.
3. Initialize React + TypeScript + Vite.
4. Initialize Tauri 2.
5. Configure development and production build scripts.
6. Add a minimal app window and health/status screen.
7. Add strict TypeScript, lint, formatting, and build checks.
8. Configure Tauri capabilities with least privilege.

## Constraints
- Do not implement the full UI in this task.
- Do not add broad filesystem or shell permissions.
- Do not add Python business logic to Rust.

## Acceptance
- Development app starts reliably on Windows.
- Production frontend build succeeds.
- Tauri security configuration is documented.
- Clean startup/shutdown smoke test passes.

## Status (2026-12-07)

- [x] Prerequisites verified (Node 24.12, pnpm 10.28, rustc/cargo 1.100.1 MSVC, MSVC 14.44 + Windows SDK 10.0.26100, WebView2 158, tauri-cli 2.13).
- [x] pnpm workspace created (`package.json`, `pnpm-workspace.yaml`, `.npmrc`, lockfile); no existing tooling was replaced.
- [x] React 19 + TypeScript 5.9 + Vite 7 in `apps/desktop` with strict TS, ESLint `strictTypeChecked` + React hooks, Prettier, and build scripts.
- [x] Tauri 2 shell in `apps/desktop/src-tauri` with one read-only `health` command and a status screen; no Python business logic in Rust.
- [x] Dev/prod build scripts wired: `pnpm tauri dev`, `pnpm build`, `pnpm tauri build --no-bundle`.
- [x] Capabilities grant only `core:default`; CSP configured; `bundle.active=false` until Task 09.
- [x] Smoke: release exe `target/release/mcsky-desktop.exe` (3,414,016 B) launched, title “MC 天空材质包工具”, responsive, clean close; `pnpm tauri dev` window smoke passed; `pytest -q` 145 passed.
- [x] Report: `reports/refactor/task-02-report.md`; note: `.agents/notes/implemented/architecture/2026-12-07-tauri-bootstrap.md`; docs updated (`docs/ai/01-architecture.md`, `docs/ai/02-migration-plan.md`).
- [ ] Gate: desktop app can launch the Python backend and exchange requests — **Task 03** (Sidecar lifecycle/protocol bridge) is not implemented yet.

