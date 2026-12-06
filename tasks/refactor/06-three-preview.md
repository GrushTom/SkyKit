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
