---
id: puzzle-sliding-stones
title: Sliding stones
status: done
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-29
risk: low
spent: 403130
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/stones
owns:
  - src/overworld/dungeon/puzzles/stones.ts src/canvas/dungeon/painters/stones.ts test/overworld/dungeon/puzzles/stones*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Sliding stones

## Goal

Chargestone Cave and the Platinum Veilstone punching bags. A new theme: a pushed stone slides until it hits rock, another stone or a hole, which it fills; stones fill holes or sit on switches to open the way. Victory Road's first floor draws boulders or sliding stones by seed, and the Summit's pool takes it. A new PuzzleTheme value appended after Ledges.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] A test pins a push sliding a stone to the first blocker, and into a hole.
- [x] The shortest way slides at least 2 stones from depth 3.
- [x] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 50 seeds per depth 0 to 7 (cut from 200 by the maintainer, 2026-11-30).
- [x] Renders shown and approved by the maintainer.
- [x] Typecheck and oxlint on touched files pass; the theme's tests pass.
