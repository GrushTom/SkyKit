# Task 09 Report — Windows Packaging and Release Candidate

- **Status:** implemented — release candidate built and validated; **publishing/tagging pending owner approval**.
- **Date:** 2026-12-07
- **Related:** `tasks/refactor/09-release.md`, `reports/refactor/release-notes-0.5.0.md`

## 1. Environment

| Item | Value |
| --- | --- |
| OS | Windows 10.0.26100 (x64) |
| Node / pnpm | 24.12.0 / 10.28.0 |
| Rust / Cargo | 1.100.1 (MSVC toolchain, VS BuildTools + Windows SDK 10.0.26100) |
| Python (build-time only) | 3.12.10 (`.venv`) |
| PyInstaller | 6.22.3 |
| Tauri CLI | 2.13.0 / tauri 2 |
| WebView2 Runtime | 158.0.4370.61 (system) |

## 2. Python sidecar packaging

- Added `python-backend/sidecar_entry.py` (defaults to the `serve` subcommand when spawned without arguments) and `python-backend/sky-backend.spec` (PyInstaller **onedir**).
- Build command:
  `.venv\Scripts\python.exe -m PyInstaller --noconfirm --distpath python-backend\dist --workpath python-backend\build python-backend\sky-backend.spec`
- Result: `python-backend/dist/sky-backend/` — `sky-backend.exe` 5,143,703 B, directory 63,486,767 B / 109 files.
- Direct protocol smoke: `sky-backend.exe` answered `health` over stdin/stdout with `ok:true`, `protocol_version:1`, 9 methods, `qt_required:false`.

## 3. Tauri bundling

- `apps/desktop/src-tauri/src/backend.rs`: production sidecar resolution now checks, in order:
  1. `MCSKY_BACKEND_EXE`;
  2. bundled resources: `<exe dir>/resources/backend/sky-backend.exe`, `<exe dir>/backend/sky-backend.exe`, `../Resources/backend/*`;
  3. development mode (repo `.venv` + `python-backend/src`).
- `tauri.conf.json`: `bundle.active = true`, `targets = ["nsis"]`, `resources = ["resources/backend/**/*"]`, publisher/copyright/category/description, NSIS `installMode: "currentUser"`, languages SimpChinese/English.
- Sidecar output is copied to `apps/desktop/src-tauri/resources/backend/` before bundling; build output is ignored by git.
- Installer: `apps/desktop/src-tauri/target/release/bundle/nsis/mcSky Overlay Maker_0.5.0_x64-setup.exe`
  - size **20,016,319 B (19.09 MiB)**
  - SHA-256 `C8F93DA229F6447104502F4064068E96C3BDC5B80D6EA1685BF215D1DB7A93A7`
  - unsigned (no code-signing certificate configured).

## 4. Clean-environment validation

Test machine has no local Python/Node on PATH for the launched app; the harness clears the child environment and sets `PATH=C:\Windows\System32;C:\Windows` only.

| Check | Result |
| --- | --- |
| Silent install (`/S`, per-user) | exit 0, 3,264 ms |
| Installed layout | `%LOCALAPPDATA%\mcSky Overlay Maker` — 111 files, 67,519,977 B; `mcsky-desktop.exe` (3,948,544 B), `resources/backend/sky-backend.exe`, `uninstall.exe` |
| Launch, clean env | window title「MC 天空材质包工具」; window ready **209 ms**; bundled sidecar started **1,657 ms**; sidecar path `…\resources\backend\sky-backend.exe` |
| Idle memory | app **26.8 MB** WS, sidecar **35.6 MB** WS (≈10 s after launch) |
| Close | no orphan `sky-backend.exe` |
| Unicode path + spaces | launched from `%TEMP%\…\天空 包 测试\mcSky 安装` — window 212 ms, sidecar 1,472 ms, no orphan |
| Missing bundled backend | renamed `resources/backend` → app stays alive (no crash), window/title intact, **0** sidecar processes |
| Reinstall / upgrade path | installer over existing install: exit 0, app + sidecar intact (same-version reinstall only) |
| Conversion via packaged sidecar | `convert_image` 2048×1024 → face 1024, `ok:true`, `sky.png` written; **peak WS 249.2 MB**, peak paged 1,023.2 MB |
| Uninstall (`uninstall.exe /S`) | exit 0; install directory and uninstaller removed |
| Writable data location | `%LOCALAPPDATA%\com.grushtom.mcskyoverlaymaker\{EBWebView,work}` created and writable |

Rust checks after the resolution change: `cargo test` **7 passed**, `cargo clippy --all-targets` clean.

## 5. Acceptance against the task file

- [x] Sidecar built with the selected packaging approach (PyInstaller onedir evaluated and used).
- [x] Tauri bundling + sidecar target names configured for Windows.
- [x] Resource paths and writable app-data locations verified.
- [x] Installer built.
- [~] Clean Windows environment install: simulated via stripped environment on this machine (no clean VM available);
      no Python/Node/Qt on PATH, bundled sidecar used. WebView2 runtime present by default on Win10/11.
- [x] Unicode paths/spaces, backend startup failure, reinstall, uninstall tested. Non-admin token and cross-version
      upgrade **not** exercised (see limitations).
- [x] Installer size, startup time, idle and conversion memory measured.
- [ ] Changelog/known-issues/release notes prepared (`reports/refactor/release-notes-0.5.0.md`) — publishing not done.

## 6. Known limitations / not validated

- **No clean physical VM**: this was an environment-simulated clean run; a true clean-machine pass remains for release sign-off.
- **Standard user not tested with a separate Windows account**; NSIS install mode is per-user (`currentUser`), which does
  not require elevation, but the install itself ran under the current (admin-capable) account.
- **Cross-version upgrade** not tested (only same-version reinstall); no previous Tauri installer artifact exists.
- **WebView2 missing** scenario not tested; Tauri's default WebView2 install mode would download the runtime (needs network).
- **Installer is unsigned** → SmartScreen/UAC warnings expected. Add code signing before public distribution.
- Backend-failure UI message could not be captured by PrintWindow (WebView2 composition); verified only at process level.
- No auto-updater and no MSI/portable variants in this task.
- `docs/` remains git-ignored; docs updates are local-only unless the owner changes `.gitignore`.

## 7. Files changed

- `python-backend/sidecar_entry.py`, `python-backend/sky-backend.spec` (new)
- `apps/desktop/src-tauri/src/backend.rs` (bundled sidecar resolution)
- `apps/desktop/src-tauri/tauri.conf.json` (bundling/resources/NSIS)
- `.gitignore` (sidecar build outputs)
- `README.md`, `docs/ai/02-migration-plan.md`, `docs/ai/03-feature-matrix.md` (release evidence)
- `reports/refactor/task-09-report.md`, `reports/refactor/release-notes-0.5.0.md`,
  `reports/refactor/assets/task-09-clean-env-launch.png`
- `.agents/notes/implemented/architecture/2026-12-07-packaged-sidecar-and-installer.md`
- `tasks/refactor/09-release.md` (status checklist)
- 0.5.1 additions: `apps/desktop/src-tauri/tauri.conf.json` (asset CSP), `apps/desktop/src/App.tsx`,
  `apps/desktop/src/features/workspace/components/StatusBar.tsx`, `apps/desktop/vite.config.ts`,
  `apps/desktop/src/vite-env.d.ts`, `apps/desktop/package.json`, `apps/desktop/src-tauri/Cargo.toml`,
  `reports/refactor/release-notes-0.5.1.md`,
  `.agents/notes/implemented/bug-fix/2026-12-07-release-csp-asset-images.md`

## 8. Recommended next steps (need owner approval)

1. Business decision: publish the unsigned RC internally, or obtain a code-signing certificate first.
2. Tag/publish release (requires explicit owner approval per task constraints).
3. Optional follow-ups: true clean-VM validation, standard-user install test, cross-version upgrade test,
   MSI or portable build, WebView2 offline bundle (`webviewInstallMode: offlineInstaller`).

## 9. 0.5.1 post-RC fixes (asset CSP + production UI)

Owner reported (2026-12-07, installed 0.5.0): imported image and generated face/sky textures were broken,
and the installed build still exposed dev pages ("运行状态 / 组件库") plus the migration tech-stack subtitle.

Root cause: production builds inject `app.security.csp`; on Windows `convertFileSrc` returns
`http://asset.localhost/...`, which the old `img-src 'self' asset: data:` did not allow. Dev builds inject no
CSP, so this only appeared in installed builds.

Fix (0.5.1):

- `apps/desktop/src-tauri/tauri.conf.json` CSP now:
  `default-src 'self'; img-src 'self' asset: http://asset.localhost data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ipc: http://ipc.localhost`.
- Verified in a release build via CDP (temporary `additionalBrowserArgs: --remote-debugging-port=9223`):
  `allow_asset_path` + `convertFileSrc` loads the source image (6144×4096), `convert_image` result
  `sky.png` (768×512) and `cubemap/east.png` (256×256) load, `cspViolations=[]`.
  The diagnostic field was then removed and the final installer rebuilt.
- Production UI: `showDevPages = import.meta.env.DEV` hides "运行状态 / 组件库" in release builds; subtitle,
  footer and status bar labels are product-facing; version comes from `__APP_VERSION__`.
- Version bumped to 0.5.1 in `apps/desktop/package.json`, `tauri.conf.json`, `apps/desktop/src-tauri/Cargo.toml`.

Final 0.5.1 installer:

- `mcSky Overlay Maker_0.5.1_x64-setup.exe`, 20,009,819 B, SHA-256
  `907182811D5882E0F8065EBF6F454B889A3159E06E450DC1E5E36C96F089D440` (unsigned).
- Silent install `/S` exit 0 in 3,237 ms; installed `mcsky-desktop.exe` 3,940,352 B; sidecar present.
- Installed exe contains the `asset.localhost` CSP string and does **not** contain the dev subtitle text,
  confirming the fix/UI cleanup shipped in the bundle.
- Verified: typecheck / lint / Vitest 37 / `pnpm build` all pass; headless preview of the production bundle
  shows no dev tabs, product footer, `v0.5.1` badge and status-bar "转换引擎".

Not validated in 0.5.1: end-to-end import inside the *installed* app was not automated (UIA could open the
native dialog but could not set the filename field; asset loading was proven in an identical release build via CDP).

## 10. Publish (0.5.1)

Uploaded to GitHub Releases: https://github.com/GrushTom/mcSkyOverlayMaker/releases/tag/v0.5.1
(installer asset + release notes `reports/refactor/release-notes-0.5.1.md`).

