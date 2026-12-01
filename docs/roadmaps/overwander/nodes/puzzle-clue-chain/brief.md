---
id: puzzle-clue-chain
title: Clue rooms after the Lost Cave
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
spent: 329206
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/clues
owns:
  - src/overworld/dungeon/puzzles/clues.ts src/canvas/dungeon/painters/clues.ts test/overworld/dungeon/puzzles/clues*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: puzzle-groundwork
    kind: hard
    why: Builds on its size ranges, floor-level layout, tree builders and render tool
---

# Clue rooms after the Lost Cave

## Goal

The Lost Cave and the Dotted Hole. A floor-level theme: a chain of rooms, each with up to four exits, and a sign in each room (a count of rocks read as a clock face: 3 east, 6 south, 9 west, 12 north) names the right exit. A wrong exit returns the walker to the first room; the exit opposite the right one leads to a stash room. A new PuzzleTheme value; used by lairs.

## Context

- Source: [dungeon-puzzles.md](../../../../strategy/dungeon-puzzles.md), "What was wrong with the first set", "Direction" and the mainline list. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) v5.
- Before any code lands, run `pnpm puzzles:render` on sample seeds at depths 0, 3 and 7 and show the PNGs to the maintainer; the node waits for their go on the layouts.
- Skills: `ts-style`, `world-generation`, `plain-writing`.

## Acceptance

- [x] Every room's rock count matches its right exit; the opposite exit leads to the room's own dead end (stash or fight). Every clue room has four exits, two of them back to the start (maintainer, 2026-12-01).
- [x] A wrong exit puts the walker back in the first room.
- [x] No reachable state is cut off from both doorways (from either doorway), and the theme passes `expectPuzzleContract` over 50 seeds per depth 0 to 7 (cut from 200 by the maintainer, 2026-11-30); a floor-level theme, so `expectWingContract`.
- [x] Renders shown and approved by the maintainer.
- [x] Typecheck and oxlint on touched files pass; the theme's tests pass.
