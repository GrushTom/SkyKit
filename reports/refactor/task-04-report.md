# Task 04 Report — Design System

Status: **implemented — gate pending owner review**
Date: 2026-12-07
Scope: `apps/desktop/` frontend only (React + TypeScript + Tailwind). No Python, Rust, or export
behavior changes.

## 1. Goal

Create reusable, accessible design foundations before building feature screens (Task 05+): semantic
tokens, Tailwind/shadcn-style primitives, dark/light themes, a reviewable component showcase, and
keyboard/contrast verification.

## 2. What was added

### Design tokens (single source of truth)

`apps/desktop/src/styles.css` (Tailwind CSS 4, `@theme inline`):

- Semantic colors, dark values in `.dark`, light values in `:root`:
  `background, foreground, card, card-foreground, popover, popover-foreground, primary,
  primary-foreground, primary-hover, secondary, secondary-foreground, secondary-hover, muted,
  muted-foreground, accent, accent-foreground, destructive, destructive-foreground,
  destructive-hover, success, warning, border, border-strong, input, input-foreground, ring,
  overlay, shadow`.
- Radii `sm/md/lg/xl` from `--radius: 8px`; shadows `shadow-card`, `shadow-popover`.
- Typography: `Microsoft YaHei UI / Segoe UI / PingFang SC`, sizes 11/12/13/15/18/22 px,
  line-height 1.5.
- Motion: `--motion-fast: 120ms`, `--motion-base: 160ms`, `--ease-standard`; global
  `prefers-reduced-motion` reduction.
- Base layer: border color defaults, selection color, `:focus-visible` outline using `--ring`.

Light `success/warning/destructive` were darkened during verification (`#15803d`, `#b45309`,
`#b91c1c`) so status text passes 4.5:1 on white cards; the showcase swatches reflect the final
values.

### Theme system

- `components/theme-provider.tsx`: React context with `theme` (`dark | light | system`),
  `resolvedTheme`, `setTheme`, `toggleTheme`; persists to `localStorage("mcsky-theme")`; listens to
  `prefers-color-scheme` changes when in `system` mode; applies `.dark` + `color-scheme`.
- `components/theme-toggle.tsx`: icon-only header button with tooltip and `aria-label`.
- `index.html`: inline bootstrap script restores the stored theme before first paint (no flash).

### UI primitives (`apps/desktop/src/components/ui/`, 19 files)

| Component | Notes |
| --- | --- |
| `button.tsx` | cva variants `default/secondary/outline/ghost/destructive/link`, sizes `sm/md/lg/icon`, `loading` (spinner + `aria-busy`), `asChild` via Radix Slot |
| `input.tsx` | `invalid` → `aria-invalid` + destructive ring |
| `textarea.tsx` | same invalid semantics |
| `label.tsx` | pairs with controls via `htmlFor` |
| `badge.tsx` | `default/secondary/outline/success/warning/destructive` |
| `card.tsx` | Card + Header/Title/Description/Content/Footer |
| `checkbox.tsx` | Radix Checkbox incl. indeterminate |
| `switch.tsx` | Radix Switch, token-colored on/off tracks |
| `select.tsx` | Radix Select (popper, chevron, check indicator) |
| `tabs.tsx` | Radix Tabs (keyboard arrow navigation) |
| `dialog.tsx` | Radix Dialog + overlay, title/description/footer, close button |
| `popover.tsx` | Radix Popover |
| `tooltip.tsx` | Radix Tooltip + `Tooltip` convenience wrapper |
| `toast.tsx` | Radix Toast + viewport + close |
| `progress.tsx` | Radix Progress |
| `separator.tsx` | Radix Separator |
| `skeleton.tsx` | loading placeholder |
| `resizable.tsx` | `react-resizable-panels` v2 wrappers (group/panel/handle) |

Support code: `lib/utils.ts` (`cn` = clsx + tailwind-merge), `components.json` (shadcn-style
configuration for future `shadcn` CLI use).

### Pages and shell

- `pages/status-page.tsx`: Task 03 health/bridge view migrated to the new components (badges,
  cards, buttons, keyboard-reachable actions; browser-preview degradation preserved).
- `pages/showcase-page.tsx`: review surface for tokens, typography, buttons (all variants/sizes/
  loading/disabled/icon+tooltip), inputs (normal/search/invalid/textarea), select/checkbox/switch,
  tabs + badges + cards, dialog/popover/tooltip/toast, progress/skeleton/separator, resizable
  panels.
- `App.tsx`: header (brand, page tabs, version badge, theme toggle), scrollable main, status footer.
- `main.tsx`: wraps app in `ThemeProvider`.

### Dependencies (all permissive; no second component library)

Runtime: `tailwindcss` + `@tailwindcss/vite` 4.3.5 (MIT), `@radix-ui/react-*`
(slot/dialog/popover/tooltip/tabs/switch/checkbox/select/separator/progress/toast; MIT),
`class-variance-authority` (Apache-2.0), `clsx` (MIT), `tailwind-merge` (MIT),
`lucide-react` (ISC), `react-resizable-panels` (MIT, pinned to v2 for the shadcn-compatible API).
Dev: `@types/node`.

## 3. Verification

Commands (run from `apps/desktop` unless noted):

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `pnpm --filter @mcsky/desktop typecheck` | pass |
| ESLint | `pnpm --filter @mcsky/desktop lint` | pass (0 errors/warnings) |
| Frontend build | `pnpm --filter @mcsky/desktop build` | pass — 2333 modules, JS 456.19 kB (gzip 145.76 kB), CSS 30.22 kB (gzip 6.22 kB) |
| Rust check | `cargo check` | pass |
| Release build | `pnpm tauri build --no-bundle` | pass — `apps/desktop/src-tauri/target/release/mcsky-desktop.exe` 3,551,232 B |
| Python regression | `.venv\Scripts\python.exe -m pytest -q` (repo root) | 145 passed |
| Release smoke | launched exe, captured window, closed | title「MC 天空材质包工具」; status page shows app `0.2.0`, Tauri `2.13.0`, Python 后端「已连接」, protocol `1`, 9 methods, PID; no orphan `sky_backend` Python or `mcsky-desktop` process after close |

Visual evidence (stored under `reports/refactor/assets/`):

- `task-04-dark-status.png`, `task-04-light-status.png`
- `task-04-dark-showcase.png`, `task-04-light-showcase.png`
- `task-04-tauri-window.png` (real Tauri window; see limitation below)

Screenshots were taken from the running Vite app through the Chrome DevTools Protocol (headless
Chrome, 1440×900, device scale 1) so the captured pixels are the real DOM rendering, not a mock.
Theme switching was exercised by setting `localStorage` and reloading; the showcase tab was
activated through real pointer events.

Keyboard check: focusing the app tab list and pressing ArrowRight moved focus/selection from
「运行状态」to「组件库」(Radix Tabs automatic activation), confirmed via `document.activeElement`
and `aria-selected`.

Contrast check (WCAG 2.1, computed from token values):

| Pair | Dark | Light |
| --- | --- | --- |
| foreground / background | 17.45:1 | 17.06:1 |
| foreground / card | 16.14:1 | 17.85:1 |
| muted-foreground / background | 7.48:1 | 4.55:1 |
| muted-foreground / card | 6.92:1 | 4.76:1 |
| primary-foreground / primary | 15.12:1 | 17.06:1 |
| secondary-foreground / secondary | 12.30:1 | 16.30:1 |
| accent-foreground / accent | 12.08:1 | 14.48:1 |
| destructive text on card | 4.71:1 | 5.91:1 (after darkening) |
| success / warning on card | 7.79 / 8.26:1 | 5.02 / 5.02:1 (after darkening) |

All body-text pairs are ≥ 4.5:1.

## 4. Known limitations

- The real-Tauri-window screenshot uses Win32 `PrintWindow`, which does not capture the rightmost
  WebView2 composition strip: the header's version badge/theme toggle are absent from that PNG while
  the same DOM renders them in the CDP screenshots. This is a capture-tool limitation, not a layout
  regression; the release exe itself was interacted with (health, restart, stop buttons visible and
  clickable region intact).
- No automated screenshot/visual-regression suite yet (Playwright/Vitest are planned in Task 08).
- Primitives are not yet consumed by product pages; Task 05 will replace `status-page` with the
  workspace and validate the components under real density/overflow conditions.
- Toast is implemented as primitives; there is no global toast queue/hook yet (deliberately deferred
  until a feature needs it).
- `react-resizable-panels` is pinned to `^2.1.7` because v4 changed its API and no longer exports the
  shadcn-style `PanelGroup/PanelResizeHandle` trio.

## 5. Files changed

New: `apps/desktop/src/components/` (19 primitives + theme provider/toggle), `components.json`,
`apps/desktop/src/lib/utils.ts`, `apps/desktop/src/pages/{status-page,showcase-page}.tsx`,
`reports/refactor/assets/task-04-*.png`, this report.
Modified: `apps/desktop/src/styles.css`, `App.tsx`, `main.tsx`, `index.html`, `vite.config.ts`,
`apps/desktop/package.json` (version 0.2.0 + dependencies), `apps/desktop/src-tauri/Cargo.toml`
(version 0.2.0), `pnpm-lock.yaml`, README/docs updates.

## 6. Recommended next task

Task 05 — Workspace UI: replace the status page with the app shell (toolbar, resizable left/right
panels, preview canvas placeholder, status bar) and wire import / image settings / sky settings /
pack settings / export scaffolding to the Tauri bridge commands already available.
