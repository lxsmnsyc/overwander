---
id: puzzle-barriers-wing
title: Barrier switches that seal corridors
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
spent: 479643
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/barriers
owns:
  - src/overworld/dungeon/puzzles/barriers.ts src/canvas/dungeon/painters/barriers.ts test/overworld/dungeon/puzzles/barriers*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Barrier switches that seal corridors

## Goal

New Mauville and Mauville Gym. Barriers stand in corridors and doorways, so the walker cannot walk round them: the A and B sets seal the ways between rooms of a floor-level wing, and switches in the rooms swap them. The order of switches pressed is the way through. Built from a tree whose edges each need one set open.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] New Mauville buttons (amended 2026-11-30 by the maintainer): a red button opens red barriers, shuts blue and enables the blue buttons; blue is the mirror; no toggling. The order of rooms visited is the puzzle, with at least one tempting wrong press per floor from depth 3. (Replaces "removing any one barrier makes the shortest way shorter", which same-colour corridors in a row rule out.)
- [x] The shortest way changes the open set at least twice from depth 3.
- [x] No reachable state is cut off from the exit, every room, stash and foe cell is reachable, and the theme passes the contract tests over 50 seeds per depth 0 to 7.
- [x] Renders shown and approved by the maintainer (2026-11-30).
- [x] Typecheck and oxlint on touched files pass; the theme's tests pass.
