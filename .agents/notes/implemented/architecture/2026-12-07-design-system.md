# Agent Note: Design system primitives on Tailwind 4 + Radix

Status: implemented

## Problem

Task 04 requires a reusable design foundation before product screens exist: semantic tokens,
accessible primitives, light/dark themes, and a reviewable showcase. The migrated frontend started
with a single hand-written stylesheet and no component layer. Options had to be chosen without
adding a second component library (AGENTS.md constraint) or decorative visual effects (task
constraint).

## Decision

The frontend now owns a small shadcn-style system built from three layers:

- `apps/desktop/src/styles.css` is the only styling source. It defines semantic CSS variables for
  `:root` (light) and `.dark`, mapped into Tailwind 4 via `@theme inline`, plus radius, typography,
  motion and shadow tokens. Components reference utilities such as `bg-card`, `text-muted-foreground`
  and `ring-ring`; they never hardcode colors or inject `<style>`.
- Behavior and accessibility come from Radix UI headless primitives (dialog, popover, tooltip,
  tabs, switch, checkbox, select, separator, progress, toast), orchestrated by
  `class-variance-authority` variants and `cn()` (clsx + tailwind-merge).
- Theme state is owned by `components/theme-provider.tsx` (`dark | light | system`, persisted under
  `localStorage["mcsky-theme"]`), with an `index.html` pre-paint script to avoid a light flash.
  `pages/showcase-page.tsx` is the review surface; `pages/status-page.tsx` proves the primitives
  work under real bridge data.

Verification is layered: typecheck, strict ESLint, production build, `cargo check`, Tauri release
build, release-exe smoke (backend connected, 9 methods, no orphan process), Chrome DevTools Protocol
screenshots for dark/light × status/showcase, keyboard tab cycling, and computed WCAG contrast
ratios (all body-text pairs ≥ 4.5:1; light success/warning/destructive were darkened to pass).

## Alternatives considered

- **Adopt a second component library (for example a ready-made shadcn port):** rejected-adjacent —
  it would duplicate the design authority that Task 04 is supposed to establish and violate the
  no-second-library constraint; a theme-only generator would still leave every primitive to write.
- **Keep the status page's bespoke markup and style product screens ad hoc:** fastest path, but it
  would scatter visual decisions across feature work and defeat Task 05's layout work.
- **React Three Fiber / CSS-in-JS:** out of scope; Three.js reuse is mandated and a runtime CSS
  layer would conflict with the single-token-source rule.
- **`react-resizable-panels` 4.x:** its API no longer exports the shadcn-compatible
  `PanelGroup / Panel / PanelResizeHandle` trio, so the dependency is pinned to `^2.1.7` instead of
  writing a bespoke splitter.

## Consequences

- Every later screen can be composed from tokens + primitives, so Task 05 focuses on workflow rather
  than styling. Themes and focus states are centralized.
- Cost: Tailwind 4 + Radix + cva add dependencies and a build-time layer; contributors must learn the
  token names. `react-resizable-panels` is pinned to a major version behind current and must be
  revisited when the upstream API stabilizes.
- Known capture limitation: the Win32 `PrintWindow` screenshot of the real Tauri window does not
  include the rightmost WebView2 composition strip (version badge/theme toggle), so visual evidence
  for that region comes from the CDP screenshots of the same build.
