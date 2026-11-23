---
id: pixel-sky
title: Overworld sky and weather on the grid
status: todo
priority: could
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
- Grid input: `boardGrid(ratio, origin)`; read the mode from `boardView()` (the `board-modes` skill). The flat board draws weather against the glass, the laid-back board in the world.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/sky.test.ts test/canvas/sky-grid.test.ts` passes. The new test records the batch calls for rain, snow and an aurora and asserts: every drop quad is a whole number of texels wide and at least one, the curtain field is `bufferSize` big, stamps use `'pixels'`; the existing "costs about the same however large the window is" test still holds.
- [ ] The maintainer checks `/demo/weather` for rain, snow, storm, aurora and meteors in the laid-back and flat boards (`/demo/board` for the board itself).
- [ ] Speed: on `/demo/weather` with a storm, 300 frame deltas before and after, median within 5 percent, recorded in `outcome.md`.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: coupling low (one folder), blast radius medium (the board's weather, always on screen), verifiability medium (manual look and frame measure), size medium (about eight files in one folder).

## Notes for the worker

- Weather is the most-seen effect in the game: a drop that becomes one block must keep the fall's direction and speed (plan: shapes, timing and size stay).
- Do not touch the 2D `paintSky` beyond keeping it compiling.
