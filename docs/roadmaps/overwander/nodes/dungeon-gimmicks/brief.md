---
id: dungeon-gimmicks
title: Victory Road rooms, boulders, ledges and rotating gates
status: done
spent: 1160393
priority: should
type: feature
story: league
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/boulders test/overworld/dungeon/puzzles/ledges test/overworld/dungeon/puzzles/gates
owns:
  - src/overworld/dungeon/grid-search.ts
  - src/overworld/dungeon/puzzles/boulders.ts
  - src/overworld/dungeon/puzzles/ledges.ts
  - src/overworld/dungeon/puzzles/gates.ts
  - src/canvas/dungeon/painters/boulders.ts
  - src/canvas/dungeon/painters/ledges.ts
  - src/canvas/dungeon/painters/gates.ts
  - test/overworld/dungeon/puzzles/boulders*
  - test/overworld/dungeon/puzzles/ledges*
  - test/overworld/dungeon/puzzles/gates*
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

# Victory Road rooms, boulders, ledges and rotating gates

## Goal

The three puzzle themes of Victory Road, one per floor: boulders (floor 1), ledges (floor 2) and rotating gates (floor 3), each registered through the `dungeon-puzzle` contract with a generator, a solver, a `step` and a painter. This node also holds the shared grid search that the lair rooms use for ice. It regroups the puzzle nodes by the dungeon that uses them (decided 2026-11-23): this node took boulders from the old ice and boulder node and rotating gates from the old gate and switch node, and ledges from the old block node.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (rows Boulders and Rotating gates, the difficulty bands, "nothing locks a player in"), "The League", batch 8. Used by [dungeon-victory-road](../dungeon-victory-road/brief.md) only.
- Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md) (`PuzzleTheme.Boulders`, `Gates` and `Ledges`). Call `expectPuzzleContract(spec)` for each theme. The ledge tile itself is `FloorTile.Ledge` from [dungeon-floor](../../contracts/dungeon-floor.md): a one-way door.
- Reference only: PR #141's ice and rough-ground floors (`git show dungeons:src/overworld/dungeon/tread.ts`).
- Barriers, switches and gates are drawn in code (the agreed exception to "no drawn stand-ins").
- Skills: `ts-style`, `app-logic` (painters are plain canvas functions), `plain-writing`.

## Steps

- [x] `grid-search.ts`: breadth-first search over (cell, theme state) with a state cap, returning the shortest path length or null.
- [x] Boulders: build by pulling boulders away from goals from the solved room (so the solution is known), a hole or switch goal, `solve`, `step` that pushes one boulder and refuses a push into a wall or another boulder, a painter.
- [x] Ledges: build a room whose ledge tiles are crossed one way (down), `solve` over directed edges, `step` that hops a ledge and refuses to climb back, a painter. A ledge is never the only way back to the doorway.
- [x] Rotating gates: build turnstile arms, `solve` over (cell, every gate's rotation), `step` that moves, a push rotates a gate a quarter turn, a painter.
- [x] Register the three themes (each theme file calls `registerPuzzle`) and list them in the Victory Road theme order in `src/data/overworld/dungeon-floors.ts` (owned by dungeon-floors: write `contracts/dungeon-puzzle.change-request.md` asking for the line if the table has no per-kind hook).

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/puzzles/boulders test/overworld/dungeon/puzzles/ledges test/overworld/dungeon/puzzles/gates` passes: all three specs pass `expectPuzzleContract`, 200 seeds per depth 0 to 7 stay in their band, replaying the solver's moves through `step` leaves the exit door open, and gate states stay under the search cap.
- [x] A boulder room can never be left unsolvable by a player's pushes without leaving and re-entering (a test that the reset rebuilds it).
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium-high (a reverse-generator for boulders and a state-space search over gate turns are new here), size medium (10 owned files across three themes and a helper, kept under the XL line by leaving ice to the lair rooms and keys and blocks to the hideout rooms).

## Notes for the worker

- A state cap in the search keeps a room's check fast: if the cap is hit, the layout is thrown away, not accepted.
- Nothing may need a field move on the main path.
- Do not edit the registry's contract. Add your files only: the registries load `puzzles/*.ts` and `painters/*.ts` by `import.meta.glob`, so no registration line is edited.
- This is a child of the [league](../league/brief.md) story: branch from and land on `feat/league`.
