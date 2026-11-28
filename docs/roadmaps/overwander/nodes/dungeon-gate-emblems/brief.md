---
id: dungeon-gate-emblems
title: First gate emblems
status: done
spent: 327069
priority: should
type: feature
outline: false
milestone: later
size: S
spike: false
gate: true
added: 2026-11-23
verify: pnpm exec vitest run test/canvas/gate-emblems.test.ts
owns:
  - src/canvas/gate/**
  - test/canvas/gate-emblems.test.ts
shared: []
provides: []
depends_on:
  - on: dungeon-gate-model
    kind: hard
    why: Registers each emblem in the style registry and replaces the model's placeholder, which are code in the model node and not a frozen contract
---

# First gate emblems

## Goal

The emblems of the League gate and the legendary lair, each in its normal and grey (cleared) form, as outline icons drawn as the interface's icons are, registered with its style (the maintainer chose SVG icons over pixel art, and retired the Hall of Fame with the Champion lot, 2026-11-28). The mockup's emoji are stand-ins. The padlock for the locked state is drawn here too, replacing the model node's code-drawn placeholder (the maintainer found the placeholder symbols hard to read, 2026-11-28).

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the shared gate model). Mockup: [mockup.png](../dungeon-gate-model/mockup.png).
- Trim and caps per style: League gate gold points, legendary lair violet crystals. The emblem takes the trim colour.
- Icons are path data on a 24 unit square, stroked with `Path2D` at one weight, as `src/components/icons.tsx` draws them.

## Acceptance

- [x] `pnpm exec vitest run test/canvas/gate-emblems.test.ts` passes: each style has an emblem in both forms, from path data in the SVG path grammar, and both boards stroke it.
- [x] The maintainer approves the emblems on the gate in `/demo/board` (this is why `gate: true`).
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: a few icons and their painter; the look is judged by eye.

## Notes for the worker

- `VITE_SPRITE_ORIGIN= pnpm dev` shows local art; never edit `.env`. Stop the dev server after.
- Other dungeons' emblems are drawn in their own nodes.
