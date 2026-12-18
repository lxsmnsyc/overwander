# Outcome: pixel-battle-weather

## Built

- `dynamax.ts`: the storm-cloud puff is baked per size in texels (`dynamax:puff:<texels>`, 2 to 64), one baked pixel per texel of the effect grid. `paintPuffPixels` writes the three lobes into an RGBA buffer and `quantizeImage` cuts its alpha before it lands on the bakery sheet. A puff is stamped with `'pixels'` sampling, its corner snapped to a texel edge and its width a whole number of texels, so a puff never aliases under the nearest sampler. `paintPuff` and the bake share one `LOBES` table.
- `draw.ts`: `SlotBatch.pixel` carries the grid's texel in drawing units (the field passes `frontPixel`). On the batch path the giant look reads `stepEffectTime(clock)`, so the glow's pulse and the clouds' turn step 12 times a second. The 2D path keeps the smooth clock and `paintPuff`.
- Left alone on purpose: the halo rings and the red wash are the sprite's own silhouette stamped with `'pixels'`, already pixel art (brief note). The sunny glow and sand haze stay gradients (plan, "Decided").

## Measured

- `/demo/move?giant=dynamax`, Flamethrower cast every 1.5 s, 300 frames: median 16.70 ms, p95 17.50 ms.
- `renders/dynamax-clouds.png`: the clouds over a Dynamaxed caster.

## Checks

- `pnpm exec vitest run test/canvas/dynamax-look.test.ts test/canvas/field-sky.test.ts`: 20 pass, 4 of them new (the bake holds step alphas only, texel counts clamp, puffs are stamped `'pixels'` on texel edges, two instants inside one sprite-clock step draw the same frame).
- `pnpm typecheck` passes. `oxlint` on the touched files: no errors.

## Open

- The maintainer checks a Dynamax and a Gigantamax in the demo.
