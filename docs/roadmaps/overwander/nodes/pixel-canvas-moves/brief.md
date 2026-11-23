---
id: pixel-canvas-moves
title: Canvas 2D moves and cues on the grid
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/canvas/field-pixel-buffer.test.ts test/canvas/battle-visual.test.ts
owns:
  - src/canvas/battle/field/pixel-buffer.ts
  - test/canvas/field-pixel-buffer.test.ts
shared:
  - src/canvas/battle/field/index.ts
depends_on:
  - on: pixel-grid
    kind: contract
    via: pixel-grid
  - on: pixel-lit-scene
    kind: behavior
    via: pixel-grid
---

# Canvas 2D moves and cues on the grid

## Goal

The painted (Canvas 2D) pictures of the battle go through an offscreen buffer at grid size, are cut to the look with `quantizeImage`, and are scaled up with smoothing off. One buffer wraps the loop in `field/index.ts` that calls `cast.visual.draw(context, ...)`, which carries landings, waits, cues and the frenzy warning together. This replaces the plan's separate batch 3 (see Notes).

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), batches 2 and 3. The plan names `BattleCanvas`, which since the move of drawing out of components is [battle-canvas.tsx](../../../../../src/components/battle/battle-canvas.tsx) (markup only) and [src/canvas/battle/field/index.ts](../../../../../src/canvas/battle/field/index.ts).
- Already mostly built by `pixel-lit-scene`: with a WebGL scene, a visual that has `drawLit` is built in the scene and skipped by the 2D loop (index.ts lines 960 to 985). Every landing shape and every move wait has a lit version, and so do the cues. The 2D loop therefore runs only where the browser gives no WebGL context, plus the visuals that are painted on purpose, such as `frenzyWarning` ([frenzy.ts](../../../../../src/canvas/battle/cues/frenzy.ts) line 87, painted so it holds on snow and sand).
- The painters (about 30,600 lines in `moves/effect/`) stay. Lines under one texel are widened to one in the buffer's context, not in each painter.
- There is no effect atlas any more (`public/sprites/` has none), so the plan's "atlas marks" has nothing to do.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/field-pixel-buffer.test.ts test/canvas/battle-visual.test.ts` passes. The new test draws into the buffer helper with a recording context and asserts: the buffer is `bufferSize(grid, ...)`, smoothing is off on the blit, a 0.3-texel line reaches the buffer at one texel, and the output holds only step alphas.
- [ ] With WebGL disabled in the browser, `/demo/move` shows a landing, a wait and a cue on the grid (checked by the maintainer; nothing in CI can run it).
- [ ] Speed: with WebGL disabled, 300 frame deltas on `/demo/move` before and after for the same busy move, median within 5 percent, numbers in `outcome.md`. Measured as in `pixel-lit-scene`'s acceptance; the buffer is smaller than the screen, so it should be faster.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: uncertainty medium (an offscreen buffer under a moving field transform is new here), blast radius medium (the hot `field/index.ts`, one loop), verifiability medium (manual, with WebGL off). Size is small.

## Notes for the worker

- `pixel-battle-cues` is folded into this node: cues are `casting` entries drawn by the same loop. Do not build a second buffer for them; if a cue painter breaks on the grid, fix it here and say so in the log.
- Recommend to the maintainer in the outcome whether the node was worth it: it only changes a path no player with WebGL sees.
- Read the `move-visuals` skill. `quantizeImage` runs per frame on a buffer of roughly 150 by 90 texels at a grid size of 4: confirm its cost with the frame measure.
