---
id: dungeon-gimmicks
title: Ice and boulder rooms
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/ice test/overworld/dungeon/puzzles/boulders
owns:
  - src/overworld/dungeon/puzzles/ice.ts
  - src/overworld/dungeon/puzzles/boulders.ts
  - src/overworld/dungeon/puzzles/grid-search.ts
  - src/canvas/dungeon/painters/ice.ts
  - src/canvas/dungeon/painters/boulders.ts
  - test/overworld/dungeon/puzzles/ice*
  - test/overworld/dungeon/puzzles/boulders*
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

# Ice and boulder rooms

## Goal

The two sliding-and-pushing themes of the "Puzzles" table: ice rooms (rocks scattered, a search of where each slide stops, kept when the shortest solution is long enough) and boulder rooms (worked backwards from the solved room, so always solvable). Each is one theme registered through the `dungeon-puzzle` contract, with a generator, a solver, a `step` and a painter. This node also holds the shared grid search the other themes may use.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (rows Ice sliding and Boulders, the difficulty bands, "nothing locks a player in"), batch 8. Used by lairs (ice, boulders) and Victory Road (boulders).
- Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md). Call `expectPuzzleContract(spec)` for each theme.
- Reference only: PR #141's ice and rough-ground floors (`git show dungeons:src/overworld/dungeon/tread.ts`).
- Skills: `ts-style`, `app-logic` (painters are plain canvas functions), `plain-writing`.

## Steps

- [ ] `grid-search.ts`: breadth-first search over (cell, theme state) with a state cap, returning the shortest path length or null.
- [ ] Ice: build (rocks on a room, doorway to exit), `solve` through where each slide stops, a band per depth, `step` that slides until a rock or wall, a painter.
- [ ] Boulders: build by pulling boulders away from goals from the solved room (so the solution is known), a hole or switch goal, `solve`, `step` that pushes one boulder and refuses a push into a wall or another boulder, a painter.
- [ ] Register both (the theme file calls `registerPuzzle`) and list them in the theme table of the kinds that use them (`src/data/overworld/dungeon-floors.ts`, owned by dungeon-floors: write `contracts/dungeon-puzzle.change-request.md` asking for the line if the table has no per-kind hook).

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/puzzles/ice test/overworld/dungeon/puzzles/boulders` passes: both specs pass `expectPuzzleContract`, 200 seeds per depth 0 to 7 stay in their band, and replaying the solver's moves through `step` leaves the exit door open.
- [ ] A boulder room can never be left unsolvable by a player's pushes without leaving and re-entering (a test that the reset rebuilds it).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium-high (a reverse-generator for boulders and a bounded search are new here), size medium (4 theme files, a helper, tests).

## Notes for the worker

- A state cap in the search keeps a room's check fast: if the cap is hit, the layout is thrown away, not accepted.
- Nothing may need a field move on the main path.
- Do not edit the registry's contract. Add your files only: the registries load `puzzles/*.ts` and `painters/*.ts` by `import.meta.glob`, so no registration line is edited.
