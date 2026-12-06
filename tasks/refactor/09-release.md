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

## Status (2026-12-07, 0.5.1)

**Status: implemented — 0.5.1 published to GitHub Releases after owner-reported fixes.**

- [x] 修复安装版 CSP（`img-src` 放行 `http://asset.localhost`，`connect-src` 加 `ipc:`），release 构建 CDP 实测
      图片/贴图加载成功且无 CSP 违规。
- [x] 生产构建隐藏「运行状态 / 组件库」开发页签，副标题/页脚/状态栏改为产品文案，版本徽章用 `__APP_VERSION__`。
- [x] 重打安装包：`mcSky Overlay Maker_0.5.1_x64-setup.exe` 20,009,819 B，SHA-256
      `907182811D5882E0F8065EBF6F454B889A3159E06E450DC1E5E36C96F089D440`（未签名）；静默安装 3,237 ms。
- [x] 安装版资源校验：exe 内含 `asset.localhost` CSP 字符串、不含开发页签文案；typecheck/lint/Vitest 37/`pnpm build` 全通过。
- [x] 发布：https://github.com/GrushTom/mcSkyOverlayMaker/releases/tag/v0.5.1 （安装包 + `release-notes-0.5.1.md`）。
- 未自动化：安装版内 UI 级导入验证（UIA 无法写入原生文件对话框文件名，改用同构建 CDP 验证资产加载）。
