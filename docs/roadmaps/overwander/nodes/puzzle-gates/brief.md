---
id: puzzle-gates
title: Rotating gates on the Fortree layout
status: active
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-29
risk: low
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/gates
owns:
  - src/overworld/dungeon/puzzles/gates.ts src/canvas/dungeon/painters/gates.ts test/overworld/dungeon/puzzles/gates*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Rotating gates on the Fortree layout

## Goal

Fortree Gym. Gates stand in open ground, not in gaps of one wall. Arms are 1 or 2 cells long in I, L and T shapes, and walls and other gates are placed so they block one arm's sweep, which decides the way a gate can turn. Searched over the walker's cell and every gate's turn with the theme's own cap.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [ ] L-shaped and 2-cell arms appear over the seeds; most rooms hold a gate whose turn one way is blocked by rock.
- [ ] The shortest way pushes at least 3 gates from depth 3.
- [ ] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 200 seeds per depth 0 to 7.
- [ ] Renders shown and approved by the maintainer.
- [ ] Typecheck and oxlint on touched files pass; the theme's tests pass.
