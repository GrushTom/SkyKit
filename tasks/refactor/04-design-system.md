# Task 04 — Design System

## Prerequisite
Tauri + React shell builds.

## Objective
Create reusable, accessible design foundations before building feature screens.

## Steps
1. Define semantic color, spacing, radius, typography, elevation, and motion tokens.
2. Configure Tailwind and shadcn/ui to consume project tokens.
3. Implement Button, Input, Select, Checkbox, Switch, Tabs, Card, Dialog, Popover, Tooltip, Toast, Progress, Separator, and resizable panel primitives as needed.
4. Add dark and light themes.
5. Build a component showcase with normal, hover, focus, disabled, loading, and error states.
6. Verify keyboard navigation and contrast.

## Constraints
- Do not build all product screens here.
- Avoid decorative gradients and excessive glass effects.
- Do not introduce a second component library without approval.

## Acceptance
- Components use shared tokens.
- Themes switch without visual regressions.
- Focus and disabled states are clear.
- Component showcase is reviewable.

## Status (2026-12-07)

- [x] 1. Semantic color/spacing/radius/typography/elevation/motion tokens in `apps/desktop/src/styles.css`.
- [x] 2. Tailwind CSS 4 via `@tailwindcss/vite`; shadcn-style `components.json`; tokens consumed through utilities.
- [x] 3. 19 primitives in `apps/desktop/src/components/ui/` (button, input, textarea, label, badge, card, checkbox, switch, select, tabs, dialog, popover, tooltip, toast, progress, separator, skeleton, resizable, plus theme provider/toggle).
- [x] 4. Light/dark/system themes with `localStorage` persistence, pre-paint bootstrap, and reduction of motion.
- [x] 5. Showcase page (`pages/showcase-page.tsx`) with normal/hover/focus/disabled/loading/error states reviewed in both themes.
- [x] 6. Keyboard check (ArrowRight moves tab focus/selection) and WCAG contrast computation (all body-text pairs ≥ 4.5:1).

Evidence: `reports/refactor/task-04-report.md`, screenshots under `reports/refactor/assets/task-04-*.png`.
Commands: `pnpm --filter @mcsky/desktop typecheck`, `lint`, `build`; `cargo check`;
`pnpm tauri build --no-bundle`; release exe smoke; `pytest -q` (145 passed).

**Gate: pending owner review** — do not start Task 05 until approved.

