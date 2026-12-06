# Task 08 — Regression and Release-Candidate Testing

## Objective
Prove compatibility, stability, and usability before packaging.

## Required checks
- Python pytest suite.
- Frontend unit tests.
- TypeScript typecheck.
- Lint and production build.
- Tauri integration tests.
- Playwright smoke/E2E tests where feasible.
- Image and ZIP regression checks.
- Unicode and whitespace-containing Windows paths.
- Maximum supported image dimensions.
- Backend crash, cancellation, and app shutdown.
- WebGL context loss and cleanup.
- Dark/light themes and persisted layout.

## Report
Create `reports/refactor/test-report.md` with exact commands, environment, pass/fail counts, skipped tests, known issues, and evidence.

## Acceptance
No critical/high severity issue remains unexplained. Any deferred test has an owner-approved reason and follow-up.

## Status (2026-12-07): implemented — gate pending owner review

- [x] Python pytest suite — 149 passed (legacy 110 + backend 39).
- [x] Frontend unit tests — 37 Vitest tests (geometry, store, sky-preview metadata, primitives).
- [x] TypeScript typecheck — app and node config.
- [x] Lint / production build — ESLint strict + Vite build.
- [x] Tauri integration tests — 7 Rust tests (fake/real backend, external-link allowlist, crash).
- [x] Playwright smoke/E2E — 6 browser-mode tests (shell, gallery, theme, layout, WebGL loss).
- [x] Image and ZIP output regression — golden hashes, zip-only, CTS naming, 1.8.9 layout.
- [x] Unicode/space paths — `test_release_checks.py`.
- [x] Maximum supported image dimensions — oversized rejection + 2048 face.
- [x] Backend crash/cancel/shutdown — Rust crash test, protocol cancel/shutdown tests, smoke.
- [x] WebGL context loss and cleanup — `e2e/webgl.spec.ts`.
- [x] Dark/light themes and persisted layout — `e2e/smoke.spec.ts`, `e2e/layout.spec.ts`.

Evidence: `reports/refactor/test-report.md`, `apps/desktop/e2e/`,
`python-backend/tests/test_release_checks.py`, `apps/desktop/src-tauri/src/backend.rs` tests.
