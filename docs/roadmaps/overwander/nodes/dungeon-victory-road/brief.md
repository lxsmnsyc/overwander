---
id: dungeon-victory-road
title: Victory Road
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/victory-road && pnpm test:db test/db/dungeon-victory-road
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/victory-road.ts
  - src/data/overworld/dungeon-victory-road.ts
  - src/server/dungeon-victory-road.ts
  - test/overworld/dungeon/victory-road/**
  - test/db/dungeon-victory-road*
shared:
  - src/overworld/dungeon/kinds/elite-four.ts
  - src/server/dungeon-elite-four.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-elite-four
    kind: hard
    why: Re-points the EliteFour lot that the tower made a second door, and adds the gate to the tower's entry
  - on: dungeon-gimmicks
    kind: hard
    why: Boulder floors
  - on: dungeon-gimmicks-gates
    kind: hard
    why: Rotating gate floors
  - on: dungeon-gimmicks-blocks
    kind: hard
    why: Ledge floors
---

# Victory Road

## Goal

A road in front of each Elite Four tower: three to five floors, one puzzle theme each (boulders, ledges, rotating gates), strong trainers in the rooms and an ace trainer on the stairs. Clearing it opens its own tower, and only that one, for good. It is new, so it takes the town's `EliteFour` lot as its entrance.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), kinds table, "Puzzles" (themes by kind), "Prizes" and "Gold" (Victory Road row: gold and one rare item on the first clear, nothing at the end), batch 9.
- The entrance: the `EliteFour` lot dungeon-elite-four left as a second door. This node makes it the Victory Road door only, so no new cell and no draw is needed.
- The gate: `dungeon_clears` (dungeon-runs' migration) holds the first-clear row per player and key. The tower's entry asks for it. Players who already hold the region's Champion title are let in without clearing (see Notes).
- The rare item and hordes' items are a maintainer decision carried by dungeon-standings. Until it answers, this node pays the item named by one constant in `dungeon-victory-road.ts`, with the default given below.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md), [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Skills: `action-forms`, `server-function-validation`, `data-yaml`, `ts-style`.

## Steps

- [ ] `registerDungeonKind(VictoryRoad, ...)` with 3 to 5 floors, themes rotated boulders, ledges, gates, trainers per the Gold table.
- [ ] Re-point the `EliteFour` lot from the tower to the road.
- [ ] The tower's gate: `dungeon-elite-four` reads `dungeon_clears` for this region's road. Only the region's own tower opens.
- [ ] First clear pays gold and the rare item once; later clears pay nothing at the end (the road is a gate).

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/victory-road` covers floor counts, theme per floor, the rooms' fights and the stairs' guard bands.
- [ ] `pnpm test:db test/db/dungeon-victory-road` covers: the gate opens only the matching tower, it stays open after the window, a grandfathered Champion enters, the item pays once, a lost fight fails the run.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: coupling high (the tower, three gimmick nodes, runs), but the code is small: kind data, one gate rule and tests. Blast radius medium (it edits the tower's files).

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Default for the maintainer's open question: grandfather any player who holds the region's Champion title, so nobody who already beat the league is locked out.
- Default for the rare item: one Ability Patch (`Items.AbilityPatch`), a placeholder constant for the maintainer to confirm.
