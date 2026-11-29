---
id: dungeon-gimmicks-links
title: Hideout rooms, warp pads, conveyors and barrier switches
status: done
spent: 363506
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/pads test/overworld/dungeon/puzzles/conveyors test/overworld/dungeon/puzzles/barriers
owns:
  - src/overworld/dungeon/puzzles/pads.ts
  - src/overworld/dungeon/puzzles/conveyors.ts
  - src/canvas/dungeon/painters/pads.ts
  - src/overworld/dungeon/puzzles/barriers.ts
  - src/canvas/dungeon/painters/conveyors.ts
  - src/canvas/dungeon/painters/barriers.ts
  - test/overworld/dungeon/puzzles/pads*
  - test/overworld/dungeon/puzzles/conveyors*
  - test/overworld/dungeon/puzzles/barriers*
shared: []
provides: []
depends_on:
  - on: dungeon-floors
    kind: contract
    via: dungeon-puzzle
  - on: dungeon-board
    kind: hard
    why: Registers painters in the board's registry and is checked by walking the room on the board
---

# Hideout rooms, warp pads, conveyors and barrier switches

## Goal

The three hideout themes whose rooms are searched as links or toggles: warp pads (islands joined only by pads, a few leading back, the pad network is the puzzle), conveyors with spinners (arrow lanes, some with no way off, searched as one-way links) and barrier switches (two sets of barriers, one open at a time, searched over the switch's state). Used by hideouts only. Puzzle nodes are grouped by the dungeon that uses them (decided 2026-11-23); this is the hideout group's puzzle half, and [dungeon-gimmicks-blocks](../dungeon-gimmicks-blocks/brief.md) is its door half. The group would have been XL as one node, so it is two.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (Warp pads, Conveyors and spinners, Barrier switches), batch 8. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Barriers and switches are drawn in code as well, with spinner arrows: the one agreed exception to "no drawn stand-ins".
- Skills: `ts-style`, `app-logic`, `plain-writing`.

## Steps

- [x] Pads: build islands and a pad table, `solve` as shortest path over cells plus pad links, `step` that moves one cell and teleports on a pad, a painter.
- [x] Conveyors: build arrow lanes with trap lanes, `solve` over one-way links, `step` that carries the player along the lane until it ends, a painter (arrows in code).
- [x] Barriers: build two barrier sets and switch cells, `solve` over (cell, open set), `step` that flips the set on a switch, a painter.
- [x] Register all three and add them to the hideout theme list in `src/data/overworld/dungeon-floors.ts`.

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/puzzles/pads test/overworld/dungeon/puzzles/conveyors` passes: all three specs pass `expectPuzzleContract`, every room is solvable at depth 0 to 7, no lane traps the player without a way back to the doorway, states stay under the search cap, and a player standing in a barrier cell when the set flips is moved, never stuck.
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (state-space searches are new), size medium (9 owned paths, three themes). A plain breadth-first search is enough: this node does not depend on the shared grid search in dungeon-gimmicks.

## Notes for the worker

- A flip that would trap the player inside a barrier moves them to the last free doorway cell.
- A trap lane must always let the player turn back through the doorway: the only trap is lost steps.
- Do not edit the contract. Add your files only: the registries load `puzzles/*.ts` and `painters/*.ts` by `import.meta.glob`, so no registration line is edited.
