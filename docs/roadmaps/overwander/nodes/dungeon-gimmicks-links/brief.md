---
id: dungeon-gimmicks-links
title: Warp pad, spinner and conveyor rooms
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/pads test/overworld/dungeon/puzzles/conveyors
owns:
  - src/overworld/dungeon/puzzles/pads.ts
  - src/overworld/dungeon/puzzles/conveyors.ts
  - src/canvas/dungeon/painters/pads.ts
  - src/canvas/dungeon/painters/conveyors.ts
  - test/overworld/dungeon/puzzles/pads*
  - test/overworld/dungeon/puzzles/conveyors*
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

# Warp pad, spinner and conveyor rooms

## Goal

The two themes that are one-way links between cells: warp pads (islands joined only by pads, a few leading back, the pad network is the puzzle) and conveyors with spinners (arrow lanes, some with no way off, searched as one-way links). Used by hideouts. Split from dungeon-gimmicks because the two groups share nothing: these are graph searches, not sliding.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (Warp pads, Conveyors and spinners), batch 8. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Spinner arrows are drawn in code: the one agreed exception to "no drawn stand-ins".
- Skills: `ts-style`, `app-logic`, `plain-writing`.

## Steps

- [ ] Pads: build islands and a pad table, `solve` as shortest path over cells plus pad links, `step` that moves one cell and teleports on a pad, a painter.
- [ ] Conveyors: build arrow lanes with trap lanes, `solve` over one-way links, `step` that carries the player along the lane until it ends, a painter (arrows in code).
- [ ] Register both and add them to the hideout theme list in `src/data/overworld/dungeon-floors.ts`.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/puzzles/pads test/overworld/dungeon/puzzles/conveyors` passes: both specs pass `expectPuzzleContract`, every room is solvable at depth 0 to 7, no lane traps the player without a way back to the doorway.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: uncertainty low-medium (the search helper from dungeon-gimmicks exists by then, or a plain BFS is enough), size medium (4 files and tests).

## Notes for the worker

- A trap lane must always let the player turn back through the doorway: the only trap is lost steps.
- Do not edit the contract. Add your files only: the registries load `puzzles/*.ts` and `painters/*.ts` by `import.meta.glob`, so no registration line is edited.
