---
id: pixel-grid
title: Pixel grid, look and quantizer
status: done
priority: should
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
verify: pnpm exec vitest run test/canvas/pixel-grid.test.ts test/canvas/pixel-look.test.ts
owns:
  - src/canvas/pixel-grid.ts
  - src/canvas/pixel-look.ts
  - test/canvas/pixel-grid.test.ts
  - test/canvas/pixel-look.test.ts
shared: []
provides:
  - pixel-grid
depends_on: []
---

# Pixel grid, look and quantizer

## Goal

The one helper every pixel-effects node reads: the size and origin of an effect texel (one sprite pixel) for the battle field and for the board at any zoom, the look a texel is cut to (alpha steps, 4x4 dither, colour ramp), and `quantizeImage`, which applies that look to a painted buffer. The interface is the frozen contract [pixel-grid](../../contracts/pixel-grid.md); this node writes it as code and tests, and nothing else.

## Context

- Source: [pixel-effects.md](../../../../strategy/pixel-effects.md), "Decided" and batch 0.
- Battle: one pokemon's sprite pixel in drawing units is `scaleOf(slot)` in [draw.ts](../../../../../src/canvas/battle/field/draw.ts) (`slot.radius / SPRITE_SCALE_DIVISOR` times the species size). The field's transform is `stage` in [field/index.ts](../../../../../src/canvas/battle/field/index.ts). Species sizes differ, so the reference is a size-1 species at the front slot.
- Board: a sprite pixel is `CELL * speciesSize * where.scale * magnify / SPRITE_STANDS` ([chunk-view/index.ts](../../../../../src/canvas/overworld/chunk-view/index.ts) around line 3813, [metrics.ts](../../../../../src/canvas/overworld/metrics.ts)). Read the board's mode from `boardView()`, never assume it (the `board-modes` skill). Reference: the middle row.
- Timing (decided 2026-11-23, for every `pixel-*` node): the grid is geometry and holds no clock. Effects drawn on it step on the sprite clock at no fewer than 12 steps a second, and battle effects take their time from the battle engine's tick (see `pixel-lit-scene`). Nothing here changes for that.
- The look values are a proposal (four alpha steps, Bayer 4x4, ramp of one lighter and one darker). `pixel-lit-scene` tunes them.

## Acceptance

- [ ] `pnpm exec vitest run test/canvas/pixel-grid.test.ts test/canvas/pixel-look.test.ts` passes. It covers size and origin at three stage scales and ratios 1 and 2, the laid-back and flat boards, a zero pixel answering `IDENTITY_GRID`, `snapToGrid` and `bufferSize` round trips, `stepAlpha` returning only step levels and monotonic, 16 distinct dither thresholds, and `quantizeImage` idempotent.
- [ ] Nothing in the two files imports Solid, a component or the clock (lint enforces the first).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: everything low. Two new pure files and two test files, under 300 lines, no shared code touched.

## Notes for the worker

- Follow the `app-logic` and `ts-style` skills. Do not add a clock, a tick or a frame counter to either file: the lint rule and the acceptance above keep them pure. Do not wire the helper into any painter: each later node does that.
- If the contract is wrong, write `contracts/pixel-grid.change-request.md`; do not edit the contract.
- Where the board has no mode set yet (tests), `getBoardGrid` reads `boardView()` after `setBoardScreen`, as the `board-modes` skill says.
