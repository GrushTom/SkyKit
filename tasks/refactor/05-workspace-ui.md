# Task 05 — Workspace UI

## Prerequisite
Design system approved; bridge contract stable.

## Objective
Build the primary creative workspace and feature flows.

## Layout
- Top toolbar.
- Left import/source and image settings panel.
- Center sky preview canvas.
- Right sky, seam, pack, and export inspector.
- Bottom task/status area.

## Steps
1. Build responsive desktop workspace with resizable/collapsible panels.
2. Implement import and drag/drop using approved file APIs.
3. Implement image inspection and settings forms.
4. Implement task start/progress/cancel/error/success UI.
5. Implement export configuration and result reveal.
6. Persist theme and layout preferences.
7. Add empty, loading, invalid, processing, success, and error states.

## Constraints
- Do not fake production results with hardcoded data.
- Do not put backend algorithms in React.
- Keep preview as the main visual focus.
- Use accessible labels and keyboard behavior.

## Acceptance
- Main workflow is usable end-to-end against the real backend.
- State survives expected navigation and window resize.
- Errors are actionable.
- No UI action silently does nothing.

## Status (2026-12-07)

- [x] App shell with toolbar, resizable panels, preview area, status bar.
- [x] Import via native dialog and window-level drag-and-drop (png/jpg/jpeg/webp only).
- [x] Image inspection card (size, ratio, format, confidence) and image settings (kind, face size).
- [x] Sky settings, seam results, pack settings, and export panel wired to the real sidecar.
- [x] Task start/progress/cancel/error/success UI with live JSON-Lines events.
- [x] Export result reveal (path + Explorer action) and pack plan estimate.
- [x] Persisted theme, workspace settings, and panel layout.
- [x] Empty / loading / invalid / processing / success / error states on the main workflow.
- [x] End-to-end verification against the real backend: CDP script, 27/27 checks
      (`reports/refactor/task-05-report.md` §3.1).
- [ ] Owner review of Gate E (workspace usable without fake behavior) — pending.

Notes:
- Center preview is the converted 3:2 sky texture; interactive Three.js preview is Task 06.
- Feature parity items (CTS export, image adjust UI, 1.8.9 option UI) are Task 07; the backend
  endpoints already exist and are covered by Python tests.
