---
id: dungeon-elite-four
title: League tower and the League lots
status: todo
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/elite-four && pnpm test:db test/db/dungeon-elite-four
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/elite-four.ts
  - src/data/overworld/dungeon-elite-four.ts
  - src/server/dungeon-elite-four.ts
  - test/overworld/dungeon/elite-four/**
  - test/db/dungeon-elite-four*
shared:
  - src/server/stops.ts
  - src/overworld/chunk-snapshot.ts
  - src/game/overworld/interact.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-walking
    kind: hard
    why: Needs the floor layer and its actions end to end
  - on: dungeon-board
    kind: hard
    why: The first kind a player can see; its acceptance is a played tower
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
  - on: dungeon-gate-model
    kind: hard
    why: The EliteFour lot is drawn as the League gate and the Champion lot as the Hall of Fame, two styles that the model's registry holds, with the locked state for the tower; the model is code in that node, not a frozen contract
---

# League tower and the League lots

## Goal

The single overworld fights against the Elite Four members and the Champion are removed, and each region's League takes their place. The `EliteFour` lot becomes the League gate: it needs the region's full badge case and leads to Victory Road first and to the tower once that region's road is cleared. The `Champion` lot becomes the Hall of Fame, showing who cleared that region's tower this window, with no fight. The tower is one run of five floors: floors 1 to 4 are one Elite Four member each with their trainers on the floor, and floor 5 is the Champion (or the legend seated there). It plays by the run rules: locked party, own medicine only, once per window, a loss restarting from tower floor 1 (not from Victory Road). This is the first kind to ship, since a ladder needs no puzzles.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "The League", the kinds table, "Prizes" and "Gold", batch 4.
- Both lots stay: they are chartered in [town.ts](../../../../../src/overworld/town.ts), and the generation fingerprint test pins every lot and its landmark id. Only what each lot does changes. Do not remove or move either.
- The road's lock: the tower owns the League gate resolver and the lock on the tower. The road's clear record belongs to [dungeon-victory-road](../dungeon-victory-road/brief.md), which depends on this node. Until it lands, the lock reads `roadCleared(player, region)` through a one-line stub in `src/server/dungeon-elite-four.ts` that returns false, with a comment naming the node that replaces it. The tower therefore stays shut to everyone until Victory Road lands: the maintainer gatekeeps the Champion and legend purses, so an open tower is never shipped. Victory Road's node swaps the stub for the real read in the same files.
- Pay: each member pays 50k to 110k plus their mark; the Champion pays 150k to 300k (a legend seat 250k to 500k) only at the top of a full climb. A player holding titles already is paid the same, and every mark is paid once as today.
- What exists to reuse: staging and gates in [src/server/stops.ts](../../../../../src/server/stops.ts) (`stagedParty`, `enterStop` with `getEliteBadges` and `CHAMPION_HONORS`, `awardFor` with `ELITE_MEMBER_HONORS`, `CHAMPION_TITLES` and `LEGEND_HONORS`), rosters in [experts](../../../../../src/data/overworld/experts/index.ts) (`getEliteMemberRoster`), purses in [gold.ts](../../../../../src/overworld/stop/gold.ts), quest counters in [quest-record.ts](../../../../../src/model/quest-record.ts) (`Foe.EliteFour`, `Foe.Champion`: a tower win must bump the same ones), and the board's standing marks in [src/auth/landmark-standings.ts](../../../../../src/auth/landmark-standings.ts).
- Art: the lots are drawn as the shared gate model ([dungeon-gate-model](../dungeon-gate-model/brief.md)): the League gate (gold points) with its locked state before the road is cleared, and the Hall of Fame (blue orbs). This node registers the two styles; the emblems come from [dungeon-gate-emblems](../dungeon-gate-emblems/brief.md).
- Contracts: [dungeon-run](../../contracts/dungeon-run.md) (the kind is `DungeonKind.EliteFour`, the tower; Victory Road is `VictoryRoad`), [dungeon-floor](../../contracts/dungeon-floor.md) (`ladderFloor`).
- Skills: `action-forms`, `server-function-validation`, `server-reads`, `world-generation` (nothing is placed, but you edit what a lot does), `data-yaml`, `ts-style`.

## Steps

- [ ] `registerDungeonKind(EliteFour, ...)` with five ladder floors: the member's own team as the guard of floors 1 to 4 and their ace trainers on the floor, then the Champion (or the legend seated) on floor 5.
- [ ] The League gate: `registerDungeonEntrance` for the `EliteFour` lot. Entering needs the region's whole badge case (as `enterStop` asks today). With the road cleared it opens the tower, otherwise it hands over to Victory Road. Its gate style is `LeagueGate`, locked until the road is cleared.
- [ ] The Hall of Fame: the `Champion` lot lists who cleared that region's tower this window (a read through `server-reads`) and starts no fight. Its gate style is `HallOfFame`.
- [ ] `onFoeWon` pays each member's mark; `onCleared` pays the Champion title (or the legend's mark), moves the `Foe.EliteFour` and `Foe.Champion` quest counters, and pays the gold of the Gold table. A loss at any floor fails the run and reopens at tower floor 1.
- [ ] A legend in the seat: same ladder, the legend as the last foe, paying `LEGEND_GOLD`.
- [ ] Retire the old paths: `stagedParty`, `enterStop` and `awardFor` stop serving `EliteFour` and `Champion` (keep existing stored `rocket_stops` rows readable), `interact.ts` opens the League flow instead of the stop dialog, text changes in en, ja and es.
- [ ] Standings: a tower cleared this window marks the League gate like a cleared raid, and the Hall of Fame reads the same clears.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/elite-four` covers the five-floor plan, each floor's roster, the legend seat, and the gold bands.
- [ ] `pnpm test:db test/db/dungeon-elite-four` covers: the badge gate, a lost fight failing the run and reopening at tower floor 1, each mark paid once, the title paid only at the top of a full climb, quest counters moved, a second clear in the window refused, the Hall of Fame listing only this window's clears, and no fight staged from either lot any more.
- [ ] `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts` passes untouched.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium-high (`stops.ts`, `chunk-snapshot.ts` and `interact.ts` are shared and large, quests and standings read what changes), coupling medium (5 deps), size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Do not remove or move any town lot: the frozen world pins them.
- Settled by the maintainer, not open: both single fights are removed, the tower waits behind Victory Road with no exception for existing title holders, and the Champion lot is the Hall of Fame.
- Do not edit `FRONTIER_*` code: it is dungeon-frontier's, which edits `stops.ts` after this node.
