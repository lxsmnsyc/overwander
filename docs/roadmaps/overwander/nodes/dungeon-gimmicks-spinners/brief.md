---
id: dungeon-gimmicks-spinners
title: Spinner tiles in the conveyor rooms
status: done
spent: 173952
priority: could
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-11-29
risk: low
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/conveyors
owns:
  - src/overworld/dungeon/puzzles/conveyors.ts
  - src/canvas/dungeon/painters/conveyors.ts
  - test/overworld/dungeon/puzzles/conveyors*
shared:
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: dungeon-gimmicks-links
    kind: hard
    why: Adds spinners to the conveyor theme that node built
---

# Spinner tiles in the conveyor rooms

## Goal

The strategy's "Conveyors and spinners" row: [dungeon-gimmicks-links](../dungeon-gimmicks-links/brief.md) built the arrow lanes and left spinners out, since its steps named lanes only (found in review, 2026-11-29). A spinner is a tile that turns the walker a quarter turn each time it is stepped on and sends them on in the new direction, so the same spinner leads somewhere else on the next visit.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (Conveyors and spinners). Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- `conveyors.ts` searches the room over cells; with spinners the state is the cell plus each spinner's turn, carried in `state.extra`, so the search is over (cell, turns). `searchRegret` and the trap check in `grid-search.ts` already take any state.
- A new `FloorTile` value is appended after `Toggle = 17`; nothing shifts.

## Steps

- [x] A `Spinner` tile and its turn state; `step` turns the spinner and carries the walker on in its new direction, as a lane does, writing `arrival` so the facing and the trail partner follow.
- [x] Builds place 1 to 3 spinners on some conveyor rooms; the keep rules stay (band, theme needed, regret, no trapped state from either doorway), now over the turn state.
- [x] A painter mark for a spinner showing its current direction, repainted when it turns.

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/puzzles/conveyors` passes: 200 seeds per depth 0 to 7 keep every rule, some rooms hold spinners, and a hand-built room shows a spinner sending the walker two ways on two visits.
- [x] Typecheck and oxlint on the touched files pass (read the exit code).

## Sizing

S: one tile, a wider search state and a mark.
