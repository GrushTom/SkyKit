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
