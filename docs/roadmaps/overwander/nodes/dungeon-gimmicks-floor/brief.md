---
id: dungeon-gimmicks-floor
title: Cracked floor and dark floor rooms
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/cracked test/overworld/dungeon/puzzles/dark && pnpm test:db test/db/dungeon-drop
exclusive: [db-container]
owns:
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
---

# Cracked floor and dark floor rooms

## Goal

Cracked floor (a tile holds once; falling drops the player to the floor above, never out of the run) and dark floor (pitch black past 2 cells; Illuminate, Flash or the Explorer Kit sees 5). Both change something outside the room, so they are split from the other themes: the first adds a server function, the second reads the party and draws light. Used by lairs.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (Cracked floor, Dark floor), batch 8. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md), [dungeon-run](../../contracts/dungeon-run.md).
- The run contract has no way down a floor: add `dropDungeonRun(runId)` (floor minus one, never below 0, never ends the run, never un-beats a foe) to `src/server/dungeons.ts` and `src/auth/dungeon.ts`, and write `contracts/dungeon-run.change-request.md` for the orchestrator.
- Sight: Illuminate is an ability (`Abilities.Illuminate`), Flash a move (`Moves.Flash`, learnable check as `canUseFieldMove` does in [field-moves.ts](../../../../../src/overworld/field-moves.ts)), the Explorer Kit an item (`Items.ExplorerKit`). The party is locked, so the check reads the run's party.
- Lighting: [src/canvas/overworld/lighting.ts](../../../../../src/canvas/overworld/lighting.ts) and `daylight.ts` draw the board's light; the dark floor is a radius mask over the floor layer.
- Skills: `server-function-validation`, `server-function-order`, `app-logic`, `ts-style`.

## Steps

- [ ] Cracked: build with cracked tiles on the only direct route and a safe loop around, `step` that breaks a tile after one crossing and drops on a second, `solve` over the set of broken tiles, a painter.
- [ ] `dropDungeonRun` and its db test (floor above, stays in the run, lock kept, no pay twice).
- [ ] Dark: the sight radius function (2, or 5 with a source), the mask in the painter, `step` unchanged in rules, `build` placing stairs beyond line of sight.
- [ ] Register both and add them to the lair theme list in `src/data/overworld/dungeon-floors.ts`.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/puzzles/cracked test/overworld/dungeon/puzzles/dark` passes: both pass `expectPuzzleContract`, a cracked tile holds once, the radius is 2 and then 5 with each of the three sources.
- [ ] `pnpm test:db test/db/dungeon-drop` covers the drop staying inside the run and refusing another player's run.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: blast radius medium (a server function in a file runs owns), uncertainty low-medium, size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- A dark floor must stay solvable with radius 2: the solver runs with no light source.
