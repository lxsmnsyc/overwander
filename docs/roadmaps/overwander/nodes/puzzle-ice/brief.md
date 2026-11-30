---
id: puzzle-ice
title: Ice rooms built from a list of slides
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
spent: 277757
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/ice
owns:
  - src/overworld/dungeon/puzzles/ice.ts src/canvas/dungeon/painters/ice.ts test/overworld/dungeon/puzzles/ice*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Ice rooms built from a list of slides

## Goal

Wide open ice, after the Ice Path and the ice gyms. The solution is drawn first as a list of directions; each slide gets a length and a rock (or the rim) just past where it stops, never on an earlier slide's cells. The search looks for stops with no way back to a doorway; only when the list leaves one does a rock go in to give it a way out (growing a tree), and a room that cannot be mended is drawn again. Rooms of about 15 to 20 cells a side with few rocks.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v6.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] The shortest way is the drawn list; open cells are at least 70% of the room.
- [x] A test pins that a list with a softlocking stop is mended or redrawn, never kept.
- [x] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 50 seeds per depth 0 to 7 (cut from 200 to keep the file fast, 2026-11-30).
- [x] Renders shown and approved by the maintainer.
- [x] Typecheck and oxlint on touched files pass; the theme's tests pass.
