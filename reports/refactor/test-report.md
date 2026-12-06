# Task 08 Report — Regression and Release-Candidate Testing

- **Status:** implemented — gate pending owner review.
- **Scope:** `tasks/refactor/08-testing.md`. Fill the automated verification gaps left by Tasks 05–07
  without weakening any existing test, without changing production behavior, and without touching
  the export/orientation contracts.
- **Commit:** `see git log — test(regression): add frontend unit, Rust integration and E2E suites`.

## 1. Environment

| Tool | Version / detail |
| --- | --- |
| OS | Windows `10.0.26100` |
| Python | `3.12.10` (`.venv/Scripts/python.exe`) |
| Python deps | Pillow `13.0.0`, numpy `2.5.5`, pytest `9.2.0` |
| Legacy GUI deps | PySide6 `6.12.0` (only used by the legacy `tests/` suite) |
| Node | `24.12.0` |
| pnpm | `10.28.0` |
| Rust / Cargo | `1.100.1` (`x86_64-pc-windows-msvc`) |
| Tauri CLI | `2.13.0` |
| WebView2 Runtime | `158.0.4370.61` |
| Browser for Playwright | system Microsoft Edge (`channel: "msedge"`), no downloaded browser |

## 2. What was added

### 2.1 Frontend unit tests (Vitest + Testing Library + jsdom)

- `apps/desktop/vitest.config.ts`, `apps/desktop/src/test/setup.ts` (jest-dom, `ResizeObserver`/
  `matchMedia` stubs, `localStorage.clear()`, Testing Library cleanup).
- `apps/desktop/package.json` scripts: `test`, `test:unit`, `test:watch`, `test:coverage`, `test:e2e`.
- Suites:
  - `src/lib/utils.test.ts` — class merging.
  - `src/lib/sky-preview-meta.test.ts` — face order, labels, orthonormal right-handed basis,
    six axis directions, default options (same contracts as the legacy preview).
  - `src/features/workspace/geometry.test.ts` — aspect per kind, target sizes, largest centered
    crop, normalized/locked boxes, drag anchors.
  - `src/features/workspace/store.test.ts` — import validation, snake_case convert params +
    `taskId`, crop box→`adjust_image` translation, cancel, monotonic progress guard.
  - `src/components/ui/primitives.test.tsx` — Button/Badge/Switch/Card contracts.

### 2.2 Browser E2E (Playwright, system Edge, headless)

- `apps/desktop/playwright.config.ts` + `e2e/`:
  - `smoke.spec.ts` — shell/workspace empty state, component gallery, status page in browser mode,
    theme persistence across reload (also asserts no console errors beyond favicon/WebGL noise).
  - `layout.spec.ts` — panel layout and visibility persistence through the Zustand store + reload.
  - `webgl.spec.ts` — real WebGL context creation, `webglcontextlost` handling
    (`preventDefault`, error callback, `webglOk=false`), idempotent `dispose()` removing the canvas.
- `apps/desktop/index.html` — inline SVG favicon so browser-mode smoke runs without a 404.

### 2.3 Rust / Tauri integration tests

- `src-tauri/src/lib.rs`: pure `is_allowed_external_url()` + 2 unit tests for the four-link
  allowlist and rejections (`javascript:`, `file:`, `../`, leading spaces, empty).
- `src-tauri/src/backend.rs`: fake backend `crash` method and a test that a hanging request fails
  and the manager state becomes `crashed` within 5 s.
- Existing fake/real backend tests retained (handshake + progress forwarding, structured error,
  malformed line resilience, real backend health).

### 2.4 Python release checks

- `python-backend/tests/test_release_checks.py`:
  - golden conversion hashes (`sky.png` + six faces, deterministic generated 512×256 panorama at
    256 px faces) — inline SHA-256 constants instead of binary fixtures, keeping the repository
    text-only and licensing-clean;
  - Unicode + spaces in input/output paths and pack name, built as a 1.8.9 zip-only pack
    (verifies `mcpatcher/sky/world0/sky1.*`, `source=./sky1.png`, `pack_format=1`, four fade
    times, forward-slash relative entries, no leftover files);
  - oversized image rejection via protocol-level `IMAGE_TOO_LARGE`;
  - maximum supported face size (2048 → 6144×4096) and seam sanity.

### 2.5 Repository hygiene

- `.gitignore`: `apps/desktop/test-results/`, `apps/desktop/playwright-report/`,
  `apps/desktop/coverage/`.
- `tsconfig.node.json` includes the new config files and `e2e/` so typecheck covers them.

## 3. Commands and results

| Command | Result |
| --- | --- |
| `.venv\Scripts\python.exe -m pytest -q` | **149 passed in 34.55 s** |
| `pnpm --filter @mcsky/desktop test:unit` | **37 passed (5 files)** |
| `pnpm --filter @mcsky/desktop test:coverage` | statements 48.91 %, branches 45.08 %, functions 52.23 % |
| `pnpm --filter @mcsky/desktop test:e2e` | **6 passed (22.9 s)**, Chromium/Edge headless |
| `pnpm --filter @mcsky/desktop typecheck` | passed (app + node config) |
| `pnpm --filter @mcsky/desktop lint` | passed (0 problems) |
| `pnpm --filter @mcsky/desktop build` | passed (three chunk > 500 kB warning only) |
| `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` | **7 passed** |
| `cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets` | passed (no warnings) |
| `pnpm --filter @mcsky/desktop tauri build --no-bundle` | passed, release exe `3,947,008 B` |
| release exe smoke | window title correct, exits cleanly, **no orphan `sky_backend` process** |
| release-mode IPC smoke (diagnostic CDP build) | `health` ok, `inspect_image` equirectangular 2048×1024, `convert_image` 768×512 seam 99.79, exit with no orphan |
| release exe smoke, shipping build (no CDP args) | pid 20636, sidecar pid 18848, window 1374×898, title correct, orphan 0 |

## 4. Task checklist mapping

| Required check | Evidence |
| --- | --- |
| Python pytest suite | 149 passed (legacy 110 + backend 39) |
| Frontend unit tests | 37 Vitest tests |
| TypeScript typecheck | `tsc --noEmit` + node config |
| Lint / production build | ESLint strict config / Vite build |
| Tauri integration tests | 7 Rust tests (fake + real backend, external-link allowlist) |
| Playwright smoke / E2E (where applicable) | 6 browser-mode tests incl. WebGL + layout persistence |
| Image and ZIP output regression | golden hashes, zip-only layout, CTS naming (pytest) |
| Unicode path and path-with-spaces coverage | `test_unicode_and_space_paths_produce_valid_pack` |
| Maximum supported image dimensions | 40000×16 rejection + 2048 face (6144×4096) |
| Backend crash, cancellation, shutdown | Rust crash test, protocol cancel/shutdown tests, smoke no-orphan check |
| WebGL context loss and cleanup | `e2e/webgl.spec.ts` |
| Dark/light themes and persisted layout | `e2e/smoke.spec.ts`, `e2e/layout.spec.ts` |

## 5. Deferred / not run

- **Desktop (Tauri `tauri-driver`) E2E** — deferred to Task 09 release validation; this task's
  E2E runs the same React app in a real Edge browser (browser mode), and the release build was
  smoke-tested manually.
- **Checked-in binary golden fixtures** — replaced by inline SHA-256 constants; the fixtures are
  generated deterministically in-test, so committing large PNGs would add noise without new
  information. A future "golden images" folder can be added if owners want pixel diffs.
- **Full component coverage** — unit tests target pure logic, stores and primitives; page-level
  behavior is covered by Playwright. Coverage is a baseline, not a target.
- **CI pipeline** — out of scope for this task.

## 6. Known issues

- Vite warns that the lazy `sky-preview` chunk (three.js) exceeds 500 kB; it is loaded on demand
  and is the only heavy chunk.
- Playwright reuses the local dev server on port 1420; CI would need `CI=1` to disable reuse.
- `test:e2e` depends on the system Edge channel being installed (WebView2 is available on all
  supported Windows versions).

## 7. Next task

Task 09 — release and clean-environment validation: bundle the Python sidecar, verify installer /
portable build on a clean machine, and record release acceptance evidence.
