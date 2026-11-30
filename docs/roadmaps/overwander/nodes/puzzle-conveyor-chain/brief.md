---
id: puzzle-conveyor-chain
title: Conveyor and stop chains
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
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/conveyors
owns:
  - src/overworld/dungeon/puzzles/conveyors.ts src/canvas/dungeon/painters/conveyors.ts test/overworld/dungeon/puzzles/conveyors*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Conveyor and stop chains

## Goal

Rocket Hideout and Mossdeep. Single arrow tiles throw the walker in their direction until a wall, a stop tile or another arrow, which throws them again; spinners turn a quarter each landing and throw the same way. Built from a list (or a tree where needed) of throws from the entrance to the exit, with long chains; the walker cannot walk round them, since the room's open floor is the stops.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [ ] The shortest way rides at least 3 throws from depth 3, and no stretch of it is plain walking longer than 3 cells.
- [ ] Spinners in some rooms, and the walk through a spinner room changes a spinner's turn.
- [ ] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 200 seeds per depth 0 to 7.
- [ ] Renders shown and approved by the maintainer.
- [ ] Typecheck and oxlint on touched files pass; the theme's tests pass.
