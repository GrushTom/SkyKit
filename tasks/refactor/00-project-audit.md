# Task 00 — Read-only Project Audit

## Mode
READ ONLY. Do not modify source code, dependencies, project structure, or build configuration.

## Objective
Establish the verified baseline and map the existing implementation to the target architecture.

## Steps
1. Inspect repository tree and Git status.
2. Read README, contributor/agent instructions, docs, packaging scripts, and CI workflows.
3. Identify actual application entry points and startup lifecycle.
4. Inventory Python modules and all PySide6/Qt imports.
5. Trace UI actions to Core functions.
6. Inspect Three.js preview implementation and data flow.
7. Inventory image formats, detection rules, crop/resize behavior, resolutions, face mappings, properties, ZIP paths, and version-specific output.
8. Inspect tests, fixtures, and test coverage.
9. Run existing tests and build/smoke checks where safe.
10. Record dependency versions and packaging assumptions.
11. Mark every feature-matrix row verified/partial/missing/unknown with source/test evidence.

## Deliverables
- `reports/refactor/audit-report.md`
- `docs/ai/03-feature-matrix.md` updated with evidence
- Proposed source-to-target mapping
- Risk register ranked Critical/High/Medium/Low
- Recommended extraction order

## Acceptance
- No source files changed.
- Every major feature has evidence or is explicitly marked unknown.
- Test commands and exact outcomes are recorded.
- Critical compatibility risks are identified.
- The report distinguishes facts from assumptions.

## Stop condition
Stop after producing the report. Do not begin Phase 1 until the owner reviews and approves the audit.
