---
id: puzzle-currents
title: Seafloor currents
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
spent: 797148
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/currents
owns:
  - src/overworld/dungeon/puzzles/currents.ts src/canvas/dungeon/painters/currents.ts test/overworld/dungeon/puzzles/currents*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Seafloor currents

## Goal

Seafloor Cavern. A new lair theme: long water currents carry the walker along a forced path with stops in between; from each stop the walker chooses the next current, and the right stops lead to the exit. Built from a tree of stops whose edges are currents. Reuses the conveyor carry from conveyors.ts where it can, drawn as water.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] The shortest way rides at least 3 currents from depth 3, and it is the one shortest way; the room is the conveyor puzzle drawn as water, with sandbars as the only footing (maintainer, 2026-12-01).
- [x] Currents are drawn as water, not as arrow plates.
- [x] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 50 seeds per depth 0 to 7 (cut from 200 by the maintainer, 2026-11-30).
- [x] Renders shown; the maintainer rejected islands and basins and asked for the conveyor model, built as asked (2026-12-01).
- [x] Typecheck and oxlint on touched files pass; the theme's tests pass.
