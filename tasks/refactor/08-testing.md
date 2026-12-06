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
