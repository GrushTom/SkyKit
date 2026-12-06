# Task 06 — Three.js Preview Integration

## Prerequisite
Audit of old preview code completed; workspace canvas available.

## Objective
Integrate existing Three.js preview behavior into React without changing rendering semantics.

## Steps
1. Reuse existing preview implementation where possible.
2. Document texture layout, face order, UV mapping, coordinate system, and control behavior.
3. Wrap renderer lifecycle in a React component/ref.
4. Add resize observer and device-pixel-ratio handling.
5. Implement rotation, zoom, brightness, background, and seam overlays as supported by the existing feature set.
6. Dispose textures, materials, geometry, renderer, observers, and listeners.
7. Handle WebGL context loss and unsupported environments.
8. Compare against old preview with known fixtures.

## Constraints
- Do not change face orientation or UV mapping to make a visual mismatch appear fixed.
- Do not add React Three Fiber unless separately justified and approved.

## Acceptance
- Preview behavior matches the old implementation.
- No repeated renderer creation or obvious GPU resource leaks.
- Resize and unmount are clean.
- High-resolution textures are handled with documented limits.

## Status (2026-12-07)

- [x] 1. Reused the existing preview semantics (ported `assets/preview/preview.js` into a typed
      framework-agnostic renderer; face basis/UV/camera/controls unchanged).
- [x] 2. Texture layout, face order, UV mapping, coordinate system, and control behavior documented
      in `docs/ai/01-architecture.md`, `docs/ai/05-ui-guidelines.md`, and the Task 06 report.
- [x] 3. Renderer lifecycle wrapped in `SkyPreviewCanvas` (create on mount, update props, dispose on
      unmount).
- [x] 4. `ResizeObserver` + device-pixel-ratio handling (DPR capped at 2, canvas resized on
      container changes).
- [x] 5. Rotation, zoom (FOV 30-100), brightness (0.2-3), background modes, seam overlay, direction
      labels, and auto-rotation implemented.
- [x] 6. Disposal releases textures, materials, geometries, renderer, RAF, observers, and listeners;
      stale texture loads are guarded by a generation token.
- [x] 7. WebGL unsupported environments show a Chinese hint; context loss surfaces an error and
      stops rendering.
- [x] 8. Compared against legacy behavior using generated panoramas: 12/12 CDP preview e2e
      (face sampling, pixel changes, brightness, auto-rotate, reset, 2D cleanup). A golden-image
      pixel diff against the legacy canvas is deferred to Task 08.

Evidence: `reports/refactor/task-06-report.md`, screenshot
`reports/refactor/assets/task-06-preview-3d.png`, `pnpm -r typecheck`, `pnpm --filter
@mcsky/desktop lint`, `pnpm --filter @mcsky/desktop build`, `cargo check`, `pnpm tauri build
--no-bundle`, `python -m pytest -q` (145 passed).

Gate: visual and orientation regression checks pass structurally; owner review requested.
