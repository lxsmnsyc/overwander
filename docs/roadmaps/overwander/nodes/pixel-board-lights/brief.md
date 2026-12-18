---
id: pixel-board-lights
title: Board sparkle and herald on the grid
status: done
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/canvas/overworld/scenery-pixel.test.ts
owns:
  - src/canvas/overworld/herald.ts
  - src/canvas/effects/sparkle.ts
  - test/canvas/overworld/scenery-pixel.test.ts
shared:
  - src/canvas/overworld/scenery.ts
  - src/canvas/overworld/chunk-view/index.ts
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
---

# Board sparkle and herald on the grid

## Goal

The shiny sparkle and the legendary arrival's herald, painted on small canvases and stamped on the board, are painted at the board's grid, cut to the look and stamped with `'pixels'`, so they match the sprites they sit on.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 7 ("beacons and heralds"). The plan's beacons are the raid sites in [beacon.ts](../../../../../src/canvas/overworld/beacon.ts), which `pixel-raid-sites` redraws; pixelating them here would be thrown away. This node takes the board's sparkle in their place.
- `paintSparkle` and `paintHerald` in [scenery.ts](../../../../../src/canvas/overworld/scenery.ts) (lines 760 to 880) paint into a canvas at `density` canvas pixels per sheet pixel and the board stamps it `'smooth'` ([chunk-view/index.ts](../../../../../src/canvas/overworld/chunk-view/index.ts) lines 3977 and 3993). Painters: [sparkle.ts](../../../../../src/canvas/effects/sparkle.ts) (also read by the battle's lit decor, so change drawing code only), [herald.ts](../../../../../src/canvas/overworld/herald.ts).
- Timing (decided 2026-11-23): the sparkle and herald animate on the sprite clock, at no fewer than 12 steps a second (every second tick of the 24fps `SPRITE_TICK`; see the `sprite-fps` skill), not every display frame. The board has no battle engine.
- Grid input: `getBoardGrid(ratio, origin)`; the board's pixel is `CELL * speciesSize * where.scale * magnify / SPRITE_STANDS`.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/overworld/scenery-pixel.test.ts` passes: the sparkle and herald canvases are one pixel per sheet pixel at the grid (`density` derived from the grid), hold only step alphas, and the quads are stamped `'pixels'`.
- [ ] The maintainer checks a shiny and an arriving legendary on `/demo/board`, laid back and flat.
- [ ] Speed, measured by hand: one frame with a sparkle and a herald on screen in `/demo/board`, 300 deltas before and after; p95 frame time stays under 16.7ms (60fps). Numbers go in `outcome.md`.
- [ ] Timing: the sparkle and herald change phase only on sprite-clock steps, at no fewer than 12 a second.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: a known pattern (bake smaller, quantize, nearest), two painters and the two stamp sites; `chunk-view/index.ts` is a shared hot file, touched in two lines.

## Notes for the worker

- Sparkle and herald are `density` canvases limited by `SPARKLE_LIMIT`: keep the cache key honest, since the key includes the size.
- Do not touch `beacon.ts`; the dependent node `pixel-raid-sites` owns it.
