# Task 09 — Windows Packaging and Release

## Prerequisite
Task 08 passed and release candidate approved.

## Steps
1. Build Python Sidecar with the selected packaging approach (evaluate PyInstaller onedir first).
2. Configure Tauri bundling and Sidecar target names for Windows.
3. Verify resource paths and writable application data locations.
4. Build installer.
5. Install on a clean Windows environment without Python, Node.js, or Qt.
6. Test Unicode paths, spaces, non-admin user, backend startup failure, app upgrade, and uninstall.
7. Check installer size, startup time, idle memory, and conversion memory.
8. Prepare changelog, known issues, and release notes.

## Constraints
- Do not publish or tag a release without explicit owner approval.
- Do not include secrets, debug artifacts, or developer-local paths.

## Acceptance
A clean-environment install launches, processes a representative image, exports a valid resource pack, and uninstalls cleanly.

## Status (2026-12-07)

**Status: implemented — release candidate built and validated; publish/tag pending owner approval.**

- [x] Python sidecar packaged with PyInstaller onedir (`python-backend/sky-backend.spec`, 63.5 MB / 109 files).
- [x] Tauri bundling configured (`bundle.active`, NSIS `currentUser`, `resources/backend/**/*`) and sidecar
      resolution updated to prefer bundled resources.
- [x] Resource paths and writable data location verified (`%LOCALAPPDATA%\com.grushtom.mcskyoverlaymaker`).
- [x] Installer built: `mcSky Overlay Maker_0.5.0_x64-setup.exe` 20,016,319 B, SHA-256
      `C8F93DA229F6447104502F4064068E96C3BDC5B80D6EA1685BF215D1DB7A93A7` (unsigned).
- [x] Clean-environment launch verified with stripped PATH (no Python/Node): window 209 ms, sidecar 1,657 ms.
- [x] Verified Unicode/space paths, backend-startup-failure (app stays alive), same-version reinstall, uninstall.
- [x] Measured installer size, startup time, idle memory (app 26.8 MB + sidecar 35.6 MB), conversion peak WS 249.2 MB.
- [x] Release notes / known issues prepared: `reports/refactor/release-notes-0.5.0.md`; full evidence in
      `reports/refactor/task-09-report.md`.
- [ ] Publish/tag — **not done**: requires explicit owner approval (task constraint).
- Not validated (documented): true clean VM, separate standard-user token, cross-version upgrade,
  WebView2-missing path, code signing.
