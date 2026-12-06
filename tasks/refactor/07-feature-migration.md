# Task 07 — Feature Parity Migration

## Prerequisite
Workspace, bridge, Python services, and preview are integrated.

## Objective
Complete every verified feature-matrix item.

## Steps
1. Work through feature matrix by workflow, not by random component.
2. Implement each missing frontend interaction against existing backend services.
3. Preserve defaults, validation, output paths, and error behavior.
4. Add automated tests for every migrated workflow.
5. Compare generated files with baseline fixtures.
6. Update feature matrix with evidence.

## Constraints
- No silent feature removal.
- No changed output contract without owner approval.
- Unknown legacy behavior must be investigated before implementation.

## Acceptance
- Every feature row is verified or explicitly approved as deferred.
- Critical export and orientation tests pass.
- No mock data remains in production workflows.

## Status (2026-12-07)

- [x] Step 1 — feature matrix walked by workflow (import → adjust → convert → preview → pack → export).
- [x] Step 2 — missing interactions implemented against backend services: image adjust dialog, CTS export, header links; 1.8.9 verified through existing version selector.
- [x] Step 3 — defaults/validation/output paths preserved (no backend changes; golden hash equality).
- [x] Step 4 — automated verification: CDP end-to-end 14/14; UI-vs-CLI golden 7/7 files identical. (Committed Playwright/Vitest deferred to Task 08 with reason recorded.)
- [x] Step 5 — files compared with backend CLI baseline (SHA-256).
- [x] Step 6 — matrix updated with Task 07 evidence.
- Gate E: workspace covers all legacy workflows without mocks.
- Gate F: partially proven (golden equality); full fixture suite / desktop E2E pending Task 08.
- Report: `reports/refactor/task-07-report.md`; note: `.agents/notes/implemented/architecture/2026-12-07-workspace-parity.md`.
