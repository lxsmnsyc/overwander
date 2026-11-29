---
id: pixel-raid-sites
title: Max Raid and Totem sites as one-tile models
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: true
verify: pnpm exec vitest run test/canvas/overworld/raid-sites-art.test.ts
owns:
  - src/canvas/overworld/beacon.ts
  - src/canvas/three/raid-site-mesh.ts
  - test/canvas/overworld/raid-sites-art.test.ts
shared:
  - src/canvas/overworld/chunk-view/index.ts
  - src/canvas/three/board-scene.ts
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
  - on: dungeon-gate-model
    kind: hard
    why: The sites are built the way the gate model is (a one-tile model in the board's WebGL scene, flat-shaded like the cliffs, with a canvas fallback drawing the same shape); that way of building, its mesh helpers and the `board-scene.ts` hook are code in the model node, not a frozen contract, and the gate's look approval settles the approach before the sites copy it
---

# Max Raid and Totem sites as one-tile models

## Goal

The Max Raid den with its pillar of light, the Gigantamax and spent variants, and the Totem's trial site become one-tile models built the same way as the dungeon gate: the rock rim and stones as geometry in the board's WebGL scene, with the light pillar kept animated, and a canvas fallback that draws the same shape at its fixed angles. A raid is not a dungeon, so the den keeps its own shape and does not use the gate model. The maintainer called the current dens "out of place": flat painted art does not turn with the board's camera the way cliffs do, and that is the problem this solves.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 8; the maintainer's note that the art is a stopgap to redo (PR #200), and the 2026-11-23 decision to build it as models (see [dungeon-gate-model](../dungeon-gate-model/brief.md) for why a flat sprite on one tile cannot work).
- Today: [beacon.ts](../../../../../src/canvas/overworld/beacon.ts) paints each kind and half (ground, air) into a 224 by 768 canvas every frame (`paintRaidBeacon`) with gradients, polygons (`rock`) and strokes, and [chunk-view/index.ts](../../../../../src/canvas/overworld/chunk-view/index.ts) (`stampBeacon`; the night lift) stamps it `'smooth'`.
- The approach: read the gate model's outcome first. Build each site as geometry on one tile in [board-scene.ts](../../../../../src/canvas/three/board-scene.ts): a rock rim and stones (and the hole, dark for `Spent`) as flat-shaded meshes textured from the root sheet, the light pillar a camera-facing quad or ribbon animated on the sprite clock. The canvas fallback in `chunk-view/` draws the same parts at its fixed angles, as the gate's fallback does.
- Four kinds: the den, the Gigantamax den, the spent den (a dark hole) and the Totem's trial site. Keep the picture's span (`SPAN_CELLS`) and the pillar's height so nothing moves on the board, the lift at night, and the squash that follows the board mode (`board-modes` skill).
- Timing (decided 2026-11-23): the pillar's pulse, motes and flicker step on the sprite clock, at no fewer than 12 steps a second (every second tick of the 24fps `SPRITE_TICK`; see the `sprite-fps` skill), not every display frame. The board has no battle engine.

## Steps

- [ ] Read the gate model's outcome and mesh helpers, then model the four kinds as one-tile geometry with the pillar left animated.
- [ ] The canvas fallback: `beacon.ts` paints the same parts at the fixed angles, with hard edges, cut to the look with `quantizeImage` and stamped `'pixels'`; the old gradient painting is removed.
- [ ] A hook in `board-scene.ts` and `chunk-view/index.ts` to place a site by kind and half, replacing `stampBeacon`'s smooth stamp where WebGL is present.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/overworld/raid-sites-art.test.ts` passes: every kind builds its model parts, the fallback paints every kind and half at the board's grid size with only step alphas and no gradient fill left (assert through a recording context and `quantizeImage`), and the pillar's phase changes only on sprite-clock steps.
- [ ] The maintainer approves each of the four kinds on `/demo/board`, by day, at night, laid back and flat, at several camera angles (this is why `gate: true`).
- [ ] Speed, measured by hand: on `/demo/board` with two sites on screen (the busiest board scene for this node), 300 frame deltas after the change, p95 frame time under 16.7ms (60fps), with the before numbers beside it in `outcome.md`.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: verifiability high (the result is a model judged by eye), uncertainty medium (the gate model sets the pattern, an animated pillar on top of geometry has no precedent in the repo), size medium (a mesh file, a rewritten 500-line painter, two hooks).

## Notes for the worker

- The dev server reads the sprite host from the root `.env`, so run `VITE_SPRITE_ORIGIN= pnpm dev` to see local art. Never edit `.env`. Stop the dev server when the check is done.
- The ground half is walked over, so it must read as a floor; the air half stands over the row behind (`AuraPart` in [scenery.ts](../../../../../src/canvas/overworld/scenery.ts)).
- Keep `RaidBeacon`, `paintRaidBeacon`, `beaconCorners` and `drawRaidBeacon` as exports: `board-view.ts` and `BoardDemo.tsx` use them.
- `board-scene.ts` is also edited by the gate model: add your hook beside its, never reorder what it added.
