---
id: pixel-sky
title: Overworld sky and weather on the grid
status: done
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/canvas/sky.test.ts test/canvas/sky-grid.test.ts
owns:
  - src/canvas/sky/**
  - test/canvas/sky.test.ts
  - test/canvas/sky-grid.test.ts
shared: []
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
---

# Overworld sky and weather on the grid

## Goal

Rain drops, snow flakes and meteors on the board are drawn as whole texels of the board's grid (a drop is at least one texel wide), and the aurora curtain, bows and mirage are painted at grid resolution, cut to the look and stamped with `'pixels'`, in both board modes.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 6. Live path is `batchSky`, `batchWash` and `batchLights` in [sky/index.ts](../../../../../src/canvas/sky/index.ts), through the board's quad batch. `paintSky` is the 2D path used only when the batch is absent ([chunk-view/index.ts](../../../../../src/canvas/overworld/chunk-view/index.ts) line 4124).
- Drops: `put` in `batchFall` stamps a baked round drop with `'smooth'` or draws a `batch.line` ([drops.ts](../../../../../src/canvas/sky/drops.ts) holds the world-drop projection and the minimum width `Math.max(0.4, ...)`). Curtains, sheens and showers are baked fields stretched over the screen with `'smooth'` ([curtain.ts](../../../../../src/canvas/sky/curtain.ts), [sheen.ts](../../../../../src/canvas/sky/sheen.ts), [shower.ts](../../../../../src/canvas/sky/shower.ts)).
- Kept as gradients (plan, "Decided"): the wash, lightning flash and the cave's lamplit dark ([wash.ts](../../../../../src/canvas/sky/wash.ts), [flash.ts](../../../../../src/canvas/sky/flash.ts), [lamp.ts](../../../../../src/canvas/sky/lamp.ts)).
- Timing (decided 2026-11-23): the sky has no battle engine, so its animation steps on the sprite clock too, at no fewer than 12 steps a second (every second tick of the 24fps `SPRITE_TICK`; see the `sprite-fps` skill). Drops, flakes and meteors move by the steps, not every display frame, with the fall's direction and overall speed kept.
- Grid input: `getBoardGrid(ratio, origin)`; read the mode from `boardView()` (the `board-modes` skill). The flat board draws weather against the glass, the laid-back board in the world.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/sky.test.ts test/canvas/sky-grid.test.ts` passes. The new test records the batch calls for rain, snow and an aurora and asserts: every drop quad is a whole number of texels wide and at least one, the curtain field is `bufferSize` big, stamps use `'pixels'`; the existing "costs about the same however large the window is" test still holds.
- [ ] The maintainer checks `/demo/weather` for rain, snow, storm, aurora and meteors in the laid-back and flat boards (`/demo/board` for the board itself).
- [ ] Speed, measured by hand: on `/demo/weather` with a storm (the busiest demo scene), 300 frame deltas after the change, p95 frame time under 16.7ms (60fps), with the before numbers beside it, recorded in `outcome.md`.
- [ ] Timing: the sky's animation phase changes only on sprite-clock steps, at no fewer than 12 a second (a test steps the clock and reads the drop positions).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: coupling low (one folder), blast radius medium (the board's weather, always on screen), verifiability medium (manual look and frame measure), size medium (about eight files in one folder).

## Notes for the worker

- Weather is the most-seen effect in the game: a drop that becomes one block must keep the fall's direction and speed (plan: shapes, timing and size stay).
- Do not touch the 2D `paintSky` beyond keeping it compiling.
