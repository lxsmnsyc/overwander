---
id: pixel-auras
title: Aura and sparkle canvases on the sprite's pixels
status: done
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/components/animated-sprite-aura.test.ts
owns:
  - src/components/sprites/AnimatedSprite.tsx
  - src/canvas/effects/auras.ts
  - src/components/sprites/aura-frame.ts
  - test/components/animated-sprite-aura.test.ts
shared: []
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
---

# Aura and sparkle canvases on the sprite's pixels

## Goal

The shadow and purified auras and the shiny sparkle that `AnimatedSprite` paints on a small canvas of its own (box squares, the catch sheet, `/demo/aura`) are painted at one canvas pixel per sheet pixel, cut with `quantizeImage`, and shown with `image-rendering: pixelated`, so their texels are the sprite's own pixels.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batch 5. The plan files `src/canvas/effects/` under the overworld's grid, but auras are not drawn on the board. They are drawn in three places: the battle (lit, covered by `pixel-lit-scene` through [decor.ts](../../../../../src/canvas/battle/decor.ts)), the DOM sprite ([AnimatedSprite.tsx](../../../../../src/components/sprites/AnimatedSprite.tsx), `AuraCanvas` and the sparkle canvas, painted at `AURA_RESOLUTION = 3` and smoothed) and the 2D fallback. Only the DOM sprite is left here. The board's sparkle is `pixel-board-lights`.
- The DOM sprite is drawn at an integer CSS scale (the demo uses 4 and 2) with `image-rendering: pixelated` (line 155), so no grid helper is needed: a texel is one sheet pixel by construction. The contract's `quantizeImage` and look are what this node uses.
- Timing (decided 2026-11-23): the aura and sparkle canvases animate on the sprite clock, at no fewer than 12 steps a second (every second tick of the 24fps `SPRITE_TICK`; see the `sprite-fps` skill), so they line up with the sprite's own frames. There is no battle engine behind a DOM sprite, so the sprite clock is the only clock.
- Painters: [auras.ts](../../../../../src/canvas/effects/auras.ts), [sparkle.ts](../../../../../src/canvas/effects/sparkle.ts). Their gradients (`glow`) need flat steps only where `quantizeImage` leaves a visible ramp.

## Acceptance

- [ ] `pnpm exec vitest run test/components/animated-sprite-aura.test.tsx` passes: the aura canvas is sized one pixel per sheet pixel of its reach, and the pixels it holds after a frame are step alphas only (a component test: call `flush()` after a write).
- [ ] The maintainer checks both auras on a light and a dark panel in `/demo/aura` at both scales (the page exists for that comparison).
- [ ] Speed, measured by hand: the aura canvas is smaller (3x each way) so it should be faster. On `/demo/aura`, the busiest demo scene, record 300 frame deltas before and after; p95 frame time stays under 16.7ms (60fps). Numbers go in `outcome.md`.
- [ ] Timing: a component test shows the aura repaints only when the sprite clock steps, at no fewer than 12 a second.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: two files and a test, one known pattern (Solid component with a canvas, see the `effect-props` skill); manual look check.

## Notes for the worker

- Components read `src/canvas` painters, never the other way: keep the quantizing call in the component's tick and the painters pure (`app-logic` skill).
- Shared with the battle: `auras.ts` constants are read by `decor.ts`. Change only drawing code, not the numbers.
