---
id: pixel-battle-weather
title: Dynamax glow and battle puffs on the grid
status: todo
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/canvas/dynamax-look.test.ts test/canvas/field-sky.test.ts
owns:
  - src/canvas/battle/field/dynamax.ts
  - test/canvas/dynamax-look.test.ts
shared:
  - src/canvas/bakery.ts
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
---

# Dynamax glow and battle puffs on the grid

## Goal

What the lit shader does not reach in the battle's weather and field: the Dynamax and Gigantamax glow and storm-cloud puffs, which are radial gradients baked once into the bakery sheet and stamped `smooth`. They are re-baked as flat bands cut to the look and stamped `pixels`, on the battle grid.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 4. Most of it is already done by `pixel-lit-scene`: rain, snow, sand and fog are lit quads ([field-weather.ts](../../../../../src/canvas/battle/field-weather.ts)), and the terrain and side rings are flat-colour quads ([floor.ts](../../../../../src/canvas/battle/field/floor.ts), `arenaBand`) that already have hard edges. The plan's "screens" have no drawing under `src/canvas` at all.
- Left: `bakePuff` and `stampPuff` in [dynamax.ts](../../../../../src/canvas/battle/field/dynamax.ts) (the bake is `paintPuff` with a radial gradient, stamped with `'smooth'` at line 213), and the halo rings.
- Kept as gradients on purpose: the sunny glow and the sand haze in [weather.ts](../../../../../src/canvas/battle/weather.ts) (`batchHaze`) tint the whole picture (plan, "Decided").
- The 2D fallback of the same code (`paintPuff` on a context) is `pixel-canvas-moves`' business.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/dynamax-look.test.ts test/canvas/field-sky.test.ts` passes, with a new case asserting the baked puff holds only step alphas (`quantizeImage`) and is stamped with `'pixels'`.
- [ ] The maintainer checks a Dynamaxed pokemon and a Gigantamax in `/demo/battle`, on the grid and with its clouds turning.
- [ ] Speed: one busy frame (a Dynamaxed raid boss) measured before and after as in `pixel-lit-scene`; the median must not rise by more than 5 percent.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: one file and its bake, a known pattern once `quantizeImage` exists; everything low except a manual look check.

## Notes for the worker

- Bake at texel resolution, not at the old size: a puff baked big and stamped small on a nearest sampler aliases.
- If the Dynamax halo is a body-shaped wash (a sprite silhouette, already pixel art) leave it alone.
