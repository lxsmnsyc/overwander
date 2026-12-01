---
id: puzzle-thin-ice
title: Thin ice in place of cracked floor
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
spent: 312000
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/cracked
owns:
  - src/overworld/dungeon/puzzles/cracked.ts src/canvas/dungeon/painters/cracked.ts test/overworld/dungeon/puzzles/cracked*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Thin ice in place of cracked floor

## Goal

Sootopolis Gym, replacing the Sky Pillar cracked floor (theme id 7 stays; its name becomes thin ice). The room is a dense path through its cells from the entrance (head) to the exit (tail), each visited once, every cell off it rock. Each tile breaks when stepped off; the exit opens only once every tile is broken, and stepping on a broken tile drops the walker a floor as falls do now. The path packs its cells side by side so wrong turns strand tiles; a path that comes out as a thin corridor is drawn again.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v6.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] The exit stays shut while any tile is whole; the drawn path opens it.
- [x] At least one wrong turn per room strands a tile (the room can then no longer be finished without falling).
- [x] Every reachable state can still finish or can fall (the fall is the way out, as in Sootopolis), and the theme passes `expectPuzzleContract` over 50 seeds per depth 0 to 7 (amended 2026-11-30).
- [x] Renders shown and approved by the maintainer.
- [x] Typecheck and oxlint on touched files pass; the theme's tests pass.
