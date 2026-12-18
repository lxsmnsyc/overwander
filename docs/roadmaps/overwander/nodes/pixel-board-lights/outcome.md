# Outcome: pixel-board-lights

## Built

- `scenery.ts`: `paintSparkle` and `paintHerald` cut what they paint with `quantizeImage` (their contexts ask for `willReadFrequently`). New `stampGlint(batch, glint, middle, scale)` stamps a glint `'pixels'` at `scale` screen units per canvas pixel.
- `chunk-view/index.ts`, `announce` only: the board paints each glint at density 1 (one canvas pixel per sheet pixel, the grid's texel, since `scale` is the board's sheet-pixel size) and at `stepEffectTime(age)`, so it moves on the sprite clock (12 steps a second) and is not repainted or uploaded between steps (the cache key holds the stepped age). The stamp goes through `stampGlint`.
- The cache keys still hold the canvas size, which is now fixed per painter (`SPARKLE_FRAME * SPARKLE_SPAN` and `HERALD_FRAME * HERALD_SPAN`), so a window resize no longer repaints them.
- `sparkle.ts` and `herald.ts` are untouched: the painters already draw at any scale.

## Measured

- `/demo/board`, phone upright, Temperate Forest, two shinies and three legendaries with heralds on screen: 300 frames, median 16.70 ms, p95 17.20 ms, max 17.60 ms.
- `renders/board-after.png`: the board after a reload. A sparkle lasts about a second from when a shiny first shows, so no screenshot caught one mid-burst. The look matches the DOM sparkle in `pixel-auras/renders/sparkle-close.png`, which uses the same painter and cut.

## Checks

- `pnpm exec vitest run test/canvas/overworld/scenery-pixel.test.ts`: 3 pass (canvas size per sheet pixel, step alphas only, `'pixels'` stamp at the sprite scale).
- `pnpm typecheck` passes; `oxlint` on the touched files is clean.

## Open

- The maintainer checks a shiny and an arriving legendary on `/demo/board`, laid back and flat ("Another world" or a reload replays the bursts).
