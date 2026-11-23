---
id: pixel-raid-sites
title: Max Raid and Totem sites as pixel art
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
  - test/canvas/overworld/raid-sites-art.test.ts
shared:
  - src/canvas/overworld/chunk-view/index.ts
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
---

# Max Raid and Totem sites as pixel art

## Goal

The Max Raid den with its pillar of light, the Gigantamax and spent variants, and the Totem's trial site are redrawn as pixel art that matches the board's sprites and scenery. They are smooth 2D-canvas paintings today, a stopgap from PR #200 that was always meant to be redone.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 8; the maintainer's note that the art is a stopgap to redo.
- Today: [beacon.ts](../../../../../src/canvas/overworld/beacon.ts) paints each kind and half (ground, air) into a 224 by 768 canvas every frame (`paintRaidBeacon`) with gradients, polygons (`rock`) and strokes, and [chunk-view/index.ts](../../../../../src/canvas/overworld/chunk-view/index.ts) (`stampBeacon`, line 2930; the night lift, line 4149) stamps it `'smooth'`. The board's own landmark art is different: pixel sheets drawn on a grid by scripts ([scripts/art/landmarks/tera.ts](../../../../../scripts/art/landmarks/tera.ts)) and packed into an atlas.
- Two routes, a design choice for the maintainer (open question below): (a) pixel sheets for the rock rim, the stones and the hole, drawn by a script like `tera.ts`, with only the animated light (pillar, motes, spill, flicker) kept procedural; (b) all of it stays procedural, painted at the board's grid with hard-edged shapes, quantized and stamped `'pixels'`. This brief assumes (b) first and (a) for the static rocks if the maintainer wants hand-placed pixels.
- Constraints: two halves per site (ground under, air over), a squash that follows the board mode (`board-modes` skill), the lift at night, and `Spent` as a dark hole. Keep the picture's span (`SPAN_CELLS`) and the pillar's height so nothing moves on the board.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/overworld/raid-sites-art.test.ts` passes: every kind and part paints, at the board's grid size, with only step alphas and no gradient fill left in the painted halves (assert through a recording context and `quantizeImage`).
- [ ] The maintainer approves each of the four kinds on `/demo/board`, by day, at night, laid back and flat (this is why `gate: true`).
- [ ] Speed: a frame with two sites on screen, 300 deltas before and after, median within 5 percent, in `outcome.md`.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (an animated pillar as pixel art has no precedent in the repo), verifiability high (the result is a drawing judged by eye), size medium (one 500-line painter rewritten).

## Notes for the worker

- Confirm the route with the maintainer before drawing (see the open question), then draw.
- The ground half is walked over, so it must read as a floor; the air half stands over the row behind (`AuraPart` in [scenery.ts](../../../../../src/canvas/overworld/scenery.ts)).
- Keep `RaidBeacon`, `paintRaidBeacon`, `beaconCorners` and `drawRaidBeacon` as exports: `board-view.ts` and `BoardDemo.tsx` use them.
