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
