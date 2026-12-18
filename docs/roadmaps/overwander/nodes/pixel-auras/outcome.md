# Outcome: pixel-auras

## Built

- `AnimatedSprite.tsx`: `AuraCanvas` and `SparkleCanvas` paint one canvas pixel per sheet pixel (`AURA_RESOLUTION = 3` is gone), cut the result with `quantizeImage` and are shown with `image-rendering: pixelated`, so their texels are the sprite's own pixels at any integer CSS scale. Their contexts ask for `willReadFrequently`, since each paint reads the canvas back.
- `aura-frame.ts` (new, beside the component): `getAuraCanvasSize`, `takeAuraStep` and `cutToLook`. A canvas repaints only when the sprite clock steps (12 a second) or its size changes, and the painters get the stepped time. The painters in `src/canvas/effects/` are untouched, numbers and all (`decor.ts` reads them).
- `effect-clock.ts` moved from `src/canvas/battle/` to `src/canvas/`, since the DOM sprite steps on it too. Its test moved to `test/canvas/effect-clock.test.ts`.
- The test is `test/components/animated-sprite-aura.test.ts` (no JSX, so `.ts`). It tests the frame logic, not the mounted component, which needs loaded sheets and a 2D context.

## Measured

- `/demo/aura`, 300 frames with every aura and both sparkles running: median 16.70 ms, p95 17.50 ms. The canvases are 9 times smaller than before and repaint 12 times a second, not on every display frame.
- `renders/aura-demo.jpg` (both panels, both scales) and `renders/sparkle-close.png` (the sparkle mid-burst).

## Checks

- `pnpm exec vitest run test/components/animated-sprite-aura.test.ts test/canvas/effect-clock.test.ts test/canvas/dynamax-look.test.ts`: 21 pass.
- `pnpm typecheck` passes. `oxlint` on the touched files: the three warnings in `AnimatedSprite.tsx` were there before.

## Open

- The maintainer checks both auras on the light and dark panels at both scales.
