# Agent Note: Automated regression and release-candidate test infrastructure

Status: implemented

## Problem

Tasks 05–07 were verified with ad-hoc WebView2 CDP scripts and a one-off golden comparison, all of
which lived in `%TEMP%` and were deleted afterwards. The repository therefore had no repeatable
coverage for the new Tauri/React stack: no frontend unit tests, no committed browser E2E, no Rust
integration tests beyond the fake backend, and no automated checks for Unicode paths, oversized
images, maximum face size, legacy 1.8.9 ZIPs, backend crashes, WebGL context loss, theme switching
or layout persistence. `docs/ai/06-testing.md` required these checks but nothing enforced them.

## Decision

- **Vitest + Testing Library + jsdom for frontend unit tests.** Pure logic (geometry, store
  transitions, sky-preview metadata, class merging) and small UI primitives are tested directly;
  page-level behavior is left to Playwright. Coverage is reported as a baseline, not a gate.
- **Playwright against the system Edge channel (`channel: "msedge"`) in browser mode.** This avoids
  downloading a browser, validates real DOM/WebGL behavior (context loss, disposal, persistence),
  and keeps the suite fast. Desktop `tauri-driver` E2E stays deferred to release validation because
  it needs a packaged sidecar.
- **Rust integration tests stay at the process-manager boundary.** The manager is exercised with an
  embedded fake Python backend (handshake, progress, errors, malformed lines, crash, timeout) and
  one real-backend health test; the external-link allowlist is a pure function with unit tests.
  Crash detection is asserted through a hanging request plus a state transition to `crashed`.
- **Golden output uses inline SHA-256 hashes, not binary fixtures.** `test_release_checks.py`
  generates a deterministic panorama, converts it at 256 px faces and pins seven hashes. This keeps
  the repository text-only and licensing-clean while still failing on any pixel-level change.
- **Release checks target the risky edges:** Unicode/space paths and names through a 1.8.9 zip-only
  build, oversized-image rejection via the protocol error code, and the maximum 2048 face size.
- **Favicon and test artifacts:** an inline SVG favicon removes a spurious 404 in browser smoke
  tests, and `test-results/`, `playwright-report/`, `coverage/` are ignored.

## Alternatives considered

- **Keep CDP harnesses and commit them as E2E.** Rejected: they depend on a running `pnpm dev` with a
  WebView2 debug port and a dev-only global handle, so they are flaky and not portable; Playwright
  covers the same browser-mode contracts with a maintained runner.
- **Download a Playwright-bundled Chromium.** Rejected: an extra ~150 MB download and cache for no
  additional signal; WebView2/Edge is already a hard runtime dependency on Windows.
- **Commit golden PNG fixtures.** Rejected: large binaries in git, unclear provenance, and pixel
  diffs are already detectable through hashes; fixtures can be generated on demand.
- **Cover every React component with Vitest.** Rejected: page behavior depends on the Tauri bridge
  and is better covered end-to-end; unit tests focus on pure logic and reusable primitives.
- **Run `tauri-driver` desktop E2E now.** Rejected: the sidecar is not yet bundled (Task 09), so a
  desktop E2E would only re-test the dev path already covered by browser E2E and the release IPC
  smoke.

## Consequences

- A single `pnpm test:unit`, `test:e2e`, `cargo test` or `pytest` now gives repeatable evidence for
  every required regression area; the Task 08 report records exact commands and counts.
- The golden hashes are tied to Pillow 13.0.0 / zlib behavior. A dependency upgrade that changes
  PNG bytes will fail the test by design and must be accompanied by a documented hash refresh.
- Playwright reuses port 1420 and needs `CI=1` to avoid reusing a stale dev server; the suite also
  assumes Edge (always present with WebView2 on supported Windows versions).
- Release-mode IPC was additionally smoke-tested with a diagnostic build (CDP enabled via a
  temporary config override): `health`, `inspect_image` and `convert_image` succeeded in the
  compiled binary and no orphan sidecar remained. The shipped build keeps CDP disabled.
- The dev-only `__mcskyWorkspace` handle remains a test seam for CDP-style scripts; committed tests
  do not depend on it.
