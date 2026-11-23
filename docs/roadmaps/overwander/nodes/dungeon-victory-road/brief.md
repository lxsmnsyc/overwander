---
id: dungeon-victory-road
title: Victory Road, the League gate's first run
status: todo
priority: should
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
    why: The tower node owns the League gate lot and the lock on the tower, which reads a stub until this node writes the road's clear; this node replaces the stub in the same files
  - on: dungeon-gimmicks
    kind: hard
    why: The Victory Road rooms, which are the boulder, ledge and rotating gate themes, one per floor
  - on: dungeon-gate-model
    kind: hard
    why: The League gate lot shows the model's locked and cleared states for the road and the tower; the model is code in that node, not a frozen contract
---

# Victory Road, the League gate's first run

## Goal

The first run behind the League gate (the `EliteFour` lot), in front of each region's League tower: three floors, one puzzle theme each (boulders on floor 1, ledges on floor 2, rotating gates on floor 3), ace trainers in the rooms and an ace on each staircase. Clearing it once opens that region's tower, and only that one, for good. There are no exceptions: a player who already holds a Champion title clears Victory Road too, because the maintainer wants the Champion and legend purses gatekept.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "The League", the kinds table, "Puzzles" (themes by kind), "Prizes" and "Gold" (ace-trainer gold once per window, 380k to 640k a run, and one rare item on the first clear; the tower's gate is its end), batch 9.
- The entrance: the `EliteFour` lot is the League gate. [dungeon-elite-four](../dungeon-elite-four/brief.md) registers its resolver and sends the player to the tower once the road is cleared; this node makes the gate open the road while it is not. No new cell and no draw.
- The road's clear record: this node owns it. A clear of the road's own key writes a `dungeon_clears` row (dungeon-runs' migration, the first-clear row per player and key), and `roadCleared(player, region)` in `src/server/dungeon-victory-road.ts` reads it, once per region and for good (it does not lapse with the window). The tower node's lock calls `roadCleared` through a one-line stub that this node replaces.
- The rare item and the items hordes leave are a maintainer decision carried by dungeon-standings. Until it answers, this node pays the item named by one constant in `dungeon-victory-road.ts`, defaulting to one Ability Patch (`Items.AbilityPatch`), a placeholder for the maintainer to confirm.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md), [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Skills: `action-forms`, `server-function-validation`, `data-yaml`, `ts-style`.

## Steps

- [ ] `registerDungeonKind(VictoryRoad, ...)` with 3 floors, themes boulders, ledges, gates in that order, ace trainers in the rooms and an ace on each staircase, per the Gold table.
- [ ] The League gate opens the road for a player whose region road is not cleared (the tower node's resolver hands over).
- [ ] `roadCleared(player, region)` and the clear write, replacing the tower node's stub. Only the region's own tower opens. There is no title check: a Champion without the clear is sent to the road.
- [ ] Room fights pay ace-trainer gold once per window. The first clear pays the rare item once.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/victory-road` covers three floors, the theme per floor, the rooms' fights and the stairs' guard bands.
- [ ] `pnpm test:db test/db/dungeon-victory-road` covers: the clear opens only the matching region's tower, it stays open after the window, a player holding the region's Champion title is sent to the road like anyone else, the item pays once, room gold pays once per window, a lost fight fails the run.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: coupling high (the tower, the rooms node, the gate model, runs), but the code is small: kind data, one gate rule and tests. Blast radius medium (it edits the tower's files).

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Settled by the maintainer, not open: no player is let past the road, whatever titles they hold.
- Do not move any town lot: the frozen world pins them.
