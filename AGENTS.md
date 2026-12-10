# AGENTS.md — mcSkyOverlayMaker

## 1. Your role
You are the engineering agent working on the modernization of mcSkyOverlayMaker. Your goal is to migrate the existing application incrementally to **Tauri 2 + React + TypeScript + Python Core**, while preserving all verified user-facing behavior and export compatibility.

Do not treat this document as proof of the current implementation. Inspect the repository before making claims or changes.

## 2. Mandatory operating rules
1. **Audit before changing.** For the first task, inspect the actual repository, tests, assets, packaging, and docs. Do not start implementation before the audit is reviewed.
2. **Preserve behavior.** Existing conversion output, face orientation, crop/resize semantics, OptiFine paths, properties, legacy Minecraft support, CTS output, and export structure are compatibility contracts unless the owner explicitly approves a change.
3. **Do not rewrite algorithms by default.** Reuse the existing Python image-processing implementation. Refactor boundaries before refactoring algorithms.
4. **No speculative deletion.** Do not delete, rename, or replace existing features, tests, assets, or docs without proving they are obsolete and documenting the reason.
5. **No architecture drift.** Target architecture is Tauri 2 + React + TypeScript + Python Core. Rust handles desktop integration and process orchestration; Python handles image-processing business logic; React handles UI; Three.js remains the rendering engine initially.
6. **No direct React-to-Python calls.** React communicates with Tauri commands/events. Tauri owns the Python Sidecar lifecycle and protocol.
7. **No large Base64 payloads.** Pass validated local file paths and structured metadata. Do not send full-resolution image bytes through JSON unless a measured, documented requirement justifies it.
8. **Keep stdout protocol-clean.** Python Sidecar stdout is reserved for JSON Lines messages. Logs go to stderr.
9. **Test before claiming completion.** Run relevant tests, report exact commands and results, and disclose anything not run.
10. **Never weaken tests to obtain a green build.** Do not delete tests, loosen assertions, skip failing cases, or change expected outputs merely to make tests pass.
11. **Small, reviewable changes.** Work in one task-sized change set. Avoid unrelated formatting or refactoring.
12. **Document discoveries.** Update architecture, protocol, migration, decision, and feature documents when implementation changes their truth.
13. **Ask before high-risk changes.** Pause for owner approval before changing output formats, face mapping, algorithms, dependency licensing, installer/update strategy, or deleting legacy paths.
14. **Do not claim a feature exists until verified in code and tests.** Mark uncertain findings as `unverified`.

## 2.1 UI 改动强制前置（owner 指令，2026-12-08）

任何涉及界面的改动（布局、配色、控件、主题、图标、窗口外壳、文案排版）在动手前**必须**先通读 `docs/SKYKIT_UI_SPEC.md.md`，按其第 10 节清单自检，并在改动说明中引用对应条款。实现细则与 Token 全量表见 `docs/ALL_UI_SPEC.md.md`；两者冲突以 `SKYKIT_UI_SPEC.md.md` 为准。UI 改动一律不触碰 Python 算法、Sidecar 协议与导出结构。

## 2.2 发布 Release 时必须同时更新本机安装（owner 指令，2026-12-10）

owner 每次要求「发布 release」时，除推送代码、tag 与 Release 资产外，**必须在同一轮把本机安装也升到该版本**，不要等他再单独提一次：

- 本机安装位置：`D:\SkyKit`（NSIS `currentUser` 模式，版本号记录在 `HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall` 的 `DisplayVersion`）。
- 步骤：先结束 `skykit-desktop` 与 `sky-backend` 进程，再静默安装
  `apps\desktop\src-tauri\target\release\bundle\nsis\SkyKit_<版本>_x64-setup.exe /S /D=D:\SkyKit`
  （NSIS 的 `/D=` 必须放在参数最后且不加引号）。
- 装完必须核验，不能只看安装器退出码：
  1. `D:\SkyKit\resources\backend\sky-backend.exe` 的 SHA-256 与 `python-backend\dist\sky-backend\sky-backend.exe` 一致；
  2. 启动 `D:\SkyKit\skykit-desktop.exe`，确认进程存活、子进程 sidecar 路径为 `D:\SkyKit\resources\backend\sky-backend.exe`；
  3. 该 sidecar 直连协议能返回本次发布涉及的方法（例如 `random_image_fetch` + `health.random_image_categories`）。
- 若 `resources/backend` 的哈希与 `dist` 不一致，说明又出现了「前端新、sidecar 旧」的打包错配，先按 §2.2 上面的构建钩子（`scripts/sync-sidecar.mjs`）修好再继续发布。

## 3. Source-of-truth order
When sources conflict, use this order:
1. Current executable source code and reproducible behavior.
2. Current automated tests and checked-in golden fixtures.
3. Current project documentation.
4. This migration plan.
5. Assumptions or prior AI-generated summaries.

If actual code conflicts with the planned architecture, document the discrepancy and propose a safe resolution. Do not silently force the code to match a possibly inaccurate plan.

## 4. Target architecture
- Desktop shell: Tauri 2.
- Frontend: React + TypeScript + Vite.
- Styling: Tailwind CSS + shadcn/ui, with project-owned design tokens.
- Icons: Lucide React.
- State: Zustand for durable shared UI/application state; local React state for ephemeral component state.
- Validation: Zod on frontend boundaries; equivalent strict validation in Python.
- 3D: existing Three.js implementation first; do not migrate to React Three Fiber unless there is a demonstrated benefit.
- Backend: existing Python Core, isolated from PySide6.
- Backend process: one managed long-lived Python Sidecar where practical.
- IPC: versioned JSON Lines protocol over stdin/stdout; stderr for logs.
- Tests: pytest, Vitest, and Playwright where appropriate.

Do not add dependencies merely because they appear in this list. Verify compatibility, maintenance status, license, and actual need before adoption.

## 5. Required workflow for every task
1. Read this file and the task file.
2. Read only the relevant architecture/protocol/UI/testing docs.
3. Inspect the actual files that will be changed.
4. State a short implementation plan and risks.
5. Implement the smallest coherent change.
6. Run relevant tests, lint, typecheck, and build checks.
7. Inspect the diff for accidental changes and secrets.
8. Update docs and the task checklist.
9. Produce a report with:
   - files changed;
   - behavior added or preserved;
   - commands run and results;
   - tests not run and why;
   - known limitations;
   - recommended next task.

## 6. Task gates
- Gate A — Audit approved: no architecture implementation before the audit and feature matrix are reviewed.
- Gate B — Python Core isolated: old algorithms run without importing PySide6.
- Gate C — Protocol stable: protocol schema, error codes, progress, cancellation, and lifecycle tests exist.
- Gate D — Desktop shell works: Tauri starts and manages the backend reliably.
- Gate E — UI complete: main workflows are usable without fake/mock production behavior.
- Gate F — Compatibility proven: exports and face mappings pass regression tests.
- Gate G — Release proven: clean Windows environment install and launch are verified.

Do not advance past a gate if its acceptance criteria are not met. Report blockers instead.

## 7. Definition of done
A task is done only when:
- its acceptance criteria are met;
- relevant tests pass;
- no unrelated behavior changed;
- documentation is updated;
- the diff is reviewable;
- limitations are reported honestly.

## 8. Safety and repository hygiene
- Never commit credentials, tokens, private keys, personal data, or local machine paths.
- Do not run destructive commands without explicit approval.
- Do not overwrite user work or discard uncommitted changes.
- Check `git status` before and after work.
- Do not force-push, rewrite shared history, publish releases, or change repository settings without explicit approval.

## 9. First instruction
The first task is `tasks/refactor/00-project-audit.md`. Perform a read-only audit. Do not scaffold Tauri, move files, rename modules, or change dependencies until the owner has reviewed the audit report.
