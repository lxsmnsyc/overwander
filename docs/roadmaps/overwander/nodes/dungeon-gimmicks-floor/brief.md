---
id: dungeon-gimmicks-floor
title: Lair rooms, ice, cracked floor and dark floor
status: done
spent: 481082
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/ice test/overworld/dungeon/puzzles/cracked test/overworld/dungeon/puzzles/dark && pnpm test:db test/db/dungeon-drop
exclusive: [db-container]
owns:
  - src/overworld/dungeon/puzzles/ice.ts
  - src/canvas/dungeon/painters/ice.ts
  - test/overworld/dungeon/puzzles/ice*
  - src/overworld/dungeon/puzzles/cracked.ts
  - src/overworld/dungeon/puzzles/dark.ts
  - src/canvas/dungeon/painters/cracked.ts
  - src/canvas/dungeon/painters/dark.ts
  - test/overworld/dungeon/puzzles/cracked*
  - test/overworld/dungeon/puzzles/dark*
  - test/db/dungeon-drop*
shared:
  - src/server/dungeons.ts
  - src/auth/dungeon.ts
provides: []
depends_on:
  - on: dungeon-floors
    kind: contract
    via: dungeon-puzzle
  - on: dungeon-board
    kind: hard
    why: Registers painters in the board's registry and darkens the board's lighting
  - on: dungeon-gimmicks
    kind: hard
    why: Ice is searched with the shared `src/overworld/dungeon/grid-search.ts` helper (outside `puzzles/`, whose glob loads every file as a theme), which is code in that node and not a frozen contract
---

# Lair rooms, ice, cracked floor and dark floor

## Goal

The three themes of the legendary lairs (decided 2026-11-23: puzzle nodes are grouped by the dungeon that uses them). Ice rooms (rocks scattered, a search of where each slide stops, kept when the shortest solution is long enough), cracked floor (a tile holds once; falling drops the player to the floor below, never out of the run) and dark floor (pitch black past 2 cells; Illuminate, Flash or the Explorer Kit sees 5). Cracked and dark change something outside the room: the first adds a server function, the second reads the party and draws light. Used by lairs only.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (Cracked floor, Dark floor), batch 8. Ice is the "Ice sliding" row. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md), [dungeon-run](../../contracts/dungeon-run.md).
- The run contract has no way down a floor: add `dropDungeonRun(runId)` (floor minus one, never below 0, never ends the run, never un-beats a foe) to `src/server/dungeons.ts` and `src/auth/dungeon.ts`, and write `contracts/dungeon-run.change-request.md` for the orchestrator.
- Sight: Illuminate is an ability (`Abilities.Illuminate`), Flash a move (`Moves.Flash`, learnable check as `canUseFieldMove` does in [field-moves.ts](../../../../../src/overworld/field-moves.ts)), the Explorer Kit an item (`Items.ExplorerKit`). The party is locked, so the check reads the run's party.
- Lighting: [src/canvas/overworld/lighting.ts](../../../../../src/canvas/overworld/lighting.ts) and `daylight.ts` draw the board's light; the dark floor is a radius mask over the floor layer.
- Skills: `server-function-validation`, `server-function-order`, `app-logic`, `ts-style`.

## Steps

- [x] Ice: build (rocks on a room, doorway to exit), `solve` through where each slide stops using `grid-search.ts`, a band per depth, `step` that slides until a rock or wall, a painter.
- [x] Cracked: build with cracked tiles on the only direct route and a safe loop around, `step` that breaks a tile after one crossing and drops on a second, `solve` over the set of broken tiles, a painter.
- [x] `dropDungeonRun` and its db test (floor below, stays in the run, lock kept, no pay twice).
- [x] Dark: the sight radius function (2, or 5 with a source), the mask in the painter, `step` unchanged in rules, `build` placing stairs beyond line of sight.
- [x] Register the three and add them to the lair theme list in `src/data/overworld/dungeon-floors.ts`.

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/puzzles/ice test/overworld/dungeon/puzzles/cracked test/overworld/dungeon/puzzles/dark` passes: all three pass `expectPuzzleContract`, 200 seeds per depth 0 to 7 keep ice rooms in their band, a cracked tile holds once, the radius is 2 and then 5 with each of the three sources.
- [x] `pnpm test:db test/db/dungeon-drop` covers the drop staying inside the run and refusing another player's run.
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (a bounded search for ice, a lighting mask), blast radius medium (a server function in a file `dungeon-runs` owns), size medium (10 owned paths).

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- A dark floor must stay solvable with radius 2: the solver runs with no light source.
