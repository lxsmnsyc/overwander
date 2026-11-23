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
- The 2D fallback of the same code (`paintPuff` on a context) is left as it is: the node that would have redone it was dropped on 2026-11-23.
- Timing (decided 2026-11-23): Effect animations step on the sprite clock, not every display frame, at no fewer than 12 steps a second (every second tick of the 24fps `SPRITE_TICK`; see the `sprite-fps` skill), so they line up with sprite frames. Battle effects take their time from the battle engine's tick, not from the display frame: the field already advances on `BattleEvents.Tick` in [field/index.ts](../../../../../src/canvas/battle/field/index.ts), and the engine steps at 60 ticks a second with lost time capped at 250ms by `MAX_FRAME` in [battle.ts](../../../../../src/battle/mechanics/battle.ts), so a dropped frame never puts an effect out of step. The clouds' turning and the halo's pulse read that stepped time.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/dynamax-look.test.ts test/canvas/field-sky.test.ts` passes, with a new case asserting the baked puff holds only step alphas (`quantizeImage`) and is stamped with `'pixels'`.
- [ ] The maintainer checks a Dynamaxed pokemon and a Gigantamax in `/demo/battle`, on the grid and with its clouds turning.
- [ ] Speed, measured by hand as in `pixel-lit-scene`: on the busiest demo scene (a Dynamaxed raid boss in `/demo/battle`) p95 frame time stays under 16.7ms (60fps) after the change.
- [ ] Timing: the glow and puffs advance on the battle tick in sprite-clock steps of at least 12 a second, not per display frame.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: one file and its bake, a known pattern once `quantizeImage` exists; everything low except a manual look check.

## Notes for the worker

- Bake at texel resolution, not at the old size: a puff baked big and stamped small on a nearest sampler aliases.
- If the Dynamax halo is a body-shaped wash (a sprite silhouette, already pixel art) leave it alone.
