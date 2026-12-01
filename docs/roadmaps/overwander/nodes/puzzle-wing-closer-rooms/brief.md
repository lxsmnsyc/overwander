---
id: puzzle-wing-closer-rooms
title: Wing rooms placed closer together
status: done
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-30
risk: low
spent: 173812
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/groundwork.test.ts test/overworld/dungeon/puzzles/pads.test.ts test/overworld/dungeon/puzzles/barriers.test.ts
owns:
  - src/overworld/dungeon/floor.ts src/overworld/dungeon/layout.ts
shared:
  - test/overworld/dungeon/floor-digests.test.ts
provides: []
depends_on:
  - on: puzzle-barriers-wing
    kind: hard
    why: Measures the barriers walk it shortens, and changes the room placement both wing themes build on
---

# Wing rooms placed closer together

## Goal

`drawWing` puts the entry and stairs rooms in the farthest partition leaves, so a floor-level puzzle's shortest way crosses the floor: about half the barrier walk is corridor (depth 3 sample: 198 moves). Place wing rooms so the rooms on the way sit near each other and corridors are a few cells, keeping the floor shapes. The walk should be mostly room and button decisions.

## Context

- Source: the maintainer's review of the barriers renders (2026-11-30). Outcomes of [puzzle-pads-wing](../puzzle-pads-wing/outcome.md) and [puzzle-barriers-wing](../puzzle-barriers-wing/outcome.md). Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v6.
- Changes pads and barriers floors (digests '4' and '6'); no other theme's digest may change.
- Before landing, run `RENDER_DEPTHS=0,3,6,7 pnpm puzzles:render` and show pads and barriers to the maintainer.

## Acceptance

- [x] Barriers' shortest way has at most a third of its moves in corridors (mean over 15 seeds per depth), down from about half.
- [x] Pads, barriers and clues still pass their own tests and `expectWingContract`.
- [x] Only digests '4', '6' and '11' change (clues, a later wing theme, is built by the same `drawWing`).
- [x] Renders shown and approved by the maintainer (2026-12-01).
- [x] Typecheck and oxlint on touched files pass.
