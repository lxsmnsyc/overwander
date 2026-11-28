---
id: dungeon-victory-road
title: Victory Road, the tower's first floors
status: done
spent: 502291
priority: should
type: feature
story: league
outline: false
milestone: later
size: M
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
  - src/data/overworld/dungeon-floors.ts
provides: []
depends_on:
  - on: dungeon-elite-four
    kind: hard
    why: Victory Road is floors 1 to 3 of the tower kind that node registers, and this node replaces its startFloor answer in the same files
  - on: dungeon-gimmicks
    kind: hard
    why: The Victory Road rooms, which are the boulder, ledge and rotating gate themes, one per floor
---

# Victory Road, the League gate's first run

## Goal

Floors 1 to 3 of each region's League tower, and the landing above them. Three floors, one puzzle theme each (boulders on floor 1, ledges on floor 2, rotating gates on floor 3), ace trainers in the rooms and an ace on each staircase. They are part of the tower's one run. Reaching the landing records the road as cleared for that region, for good, and every later climb starts at the landing; a loss above it restarts there. A player's first climb starts at floor 1, with no exceptions: a player who already holds a Champion title starts at floor 1 too, because the maintainer gatekeeps the Champion purse.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "The League", the kinds table, "Puzzles" (themes by kind), "Prizes" and "Gold" (ace-trainer gold once per window, 380k to 640k a run; the tower's gate is its end), batch 9.
- The tower: [dungeon-elite-four](../dungeon-elite-four/brief.md) registers `DungeonKind.EliteFour` with eight floors, the League gate and `startFloor(player, region)`, which answers floor 4 until this node fills floors 1 to 3. No new cell and no draw.
- The road's clear record: this node owns it. Reaching the landing writes a `dungeon_clears` row under the road's own key (dungeon-runs' migration, the first-clear row per player and key), once per region and for good (it does not lapse with the window). `startFloor` reads it: floor 1 without it, the landing with it.
- Settled by the maintainer on 2026-11-27: Victory Road pays only what its trainers pay. No item on the first clear and no stashes on its floors; side branches end in trainers. Its reward is access to the Elite Four.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md), [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Skills: `action-forms`, `server-function-validation`, `data-yaml`, `ts-style`.

## Steps

- [ ] Fill floors 1 to 3 of the tower kind: themes boulders, ledges, gates in that order, ace trainers in the rooms and an ace on each staircase, per the Gold table.
- [ ] The landing between floor 3 and floor 4: reaching it writes the road's clear the first time.
- [ ] `startFloor(player, region)`: floor 1 without the clear, the landing with it, replacing the tower node's floor-4 answer. There is no title check.
- [ ] A loss on floors 1 to 3 fails the run and the next climb starts at floor 1; a loss above the landing restarts at the landing once the road is cleared.
- [ ] A player with the road cleared may still choose to start at floor 1; room fights pay ace-trainer gold once per window.

## Acceptance

- [ ] `VICTORY_ROAD_THEMES` in `src/data/overworld/dungeon-floors.ts` lists Boulders, Ledges and Gates for floors 1 to 3 (asked in the dungeon-puzzle change request), and each floor passes its entry as `FloorRequest.theme`.
- [ ] `pnpm exec vitest run test/overworld/dungeon/victory-road` covers floors 1 to 3, the theme per floor, the rooms' fights, the stairs' guard bands and the landing.
- [ ] `pnpm test:db test/db/dungeon-victory-road` covers: a first climb starts at floor 1 and runs through to floor 8 in one run, reaching the landing records the clear for that region only and it does not lapse with the window, later climbs start at the landing, a holder of the region's Champion title without the clear starts at floor 1, no item or stash pays, room gold pays once per window, a loss below and above the landing restarts at the right floor.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: kind data for three floors, the landing and one start rule, plus tests; the puzzles are dungeon-gimmicks' and the tower is dungeon-elite-four's.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Settled by the maintainer, not open: no player starts above floor 1 before reaching the landing, whatever titles they hold.
- This is a child of the [league](../league/brief.md) story: branch from and land on `feat/league`.
- Do not move any town lot: the frozen world pins them.
