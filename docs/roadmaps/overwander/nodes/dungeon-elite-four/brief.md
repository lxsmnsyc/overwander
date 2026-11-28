---
id: dungeon-elite-four
title: League tower, ladder floors and the League lots
status: done
spent: 615674
priority: should
type: feature
story: league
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
  - src/server/dungeons.ts
  - test/dungeon/fake-runs.ts
  - src/overworld/dungeon/entrances.ts
  - src/overworld/dungeon/kinds/**
  - src/overworld/town.ts
  - test/overworld/generation-fingerprint.test.ts
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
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
    why: The EliteFour lot is drawn as the League gate, a style the model's registry holds, with the locked state for the tower; the model is code in that node, not a frozen contract
---

# League tower and the League lots

## Goal

The single overworld fights against the Elite Four members and the Champion are removed, and each region's League tower takes their place: one building and one run of eight floors. This node builds the tower kind and its upper half. The `EliteFour` lot becomes the League gate, the tower's door, which needs the region's full badge case. Floors 4 to 7 are one Elite Four member each with their trainers on the floor, and floor 8 is the Champion. Floors 1 to 3 are Victory Road, built by [dungeon-victory-road](../dungeon-victory-road/brief.md) on top of this node, with a landing between floor 3 and floor 4. The `Champion` lot leaves the towns, and the Hall of Fame, who cleared that region's tower this window, is a list in the League gate's entrance window. The run rules hold for all eight floors: locked party, own medicine only, once per window.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "The League", the kinds table, "Prizes" and "Gold", batch 4.
- Both lots stay: they are chartered in [town.ts](../../../../../src/overworld/town.ts), and the generation fingerprint test pins every lot and its landmark id. Only what each lot does changes. Do not remove or move either.
- Where a climb starts: this node registers the tower as one kind of eight floors and asks `startFloor(player, region)` where a run begins. Until dungeon-victory-road fills floors 1 to 3 and the landing, it answers floor 4 so the ladder can be built and tested alone. That is safe because this node lands on the story branch `feat/league`, never on `main` alone: the story ships with Victory Road in it.
- Pay: each member pays 50k to 110k plus their mark; the Champion pays 150k to 300k only at the top of a full climb. Legends no longer sit in the Champion's seat: they move to the Summit ([dungeon-summit](../dungeon-summit/brief.md)), decided 2026-11-27. A player holding titles already is paid the same, and every mark is paid once as today.
- What exists to reuse: staging and gates in [src/server/stops.ts](../../../../../src/server/stops.ts) (`stagedParty`, `enterStop` with `getEliteBadges` and `CHAMPION_HONORS`, `awardFor` with `ELITE_MEMBER_HONORS`, `CHAMPION_TITLES` and `LEGEND_HONORS`), rosters in [experts](../../../../../src/data/overworld/experts/index.ts) (`getEliteMemberRoster`), purses in [gold.ts](../../../../../src/overworld/stop/gold.ts), quest counters in [quest-record.ts](../../../../../src/model/quest-record.ts) (`Foe.EliteFour`, `Foe.Champion`: a tower win must bump the same ones), and the board's standing marks in [src/auth/landmark-standings.ts](../../../../../src/auth/landmark-standings.ts).
- Art: the lots are drawn as the shared gate model ([dungeon-gate-model](../dungeon-gate-model/brief.md)): the League gate (gold points, crown emblem), locked while the region's badge case is not complete. This node registers the `LeagueGate` style with `createIconEmblem('league')`; the emblems come from [dungeon-gate-emblems](../dungeon-gate-emblems/brief.md).
- Contracts: [dungeon-run](../../contracts/dungeon-run.md) (the kind is `DungeonKind.EliteFour`, the whole tower including Victory Road; `VictoryRoad` stays reserved and unused), [dungeon-floor](../../contracts/dungeon-floor.md) (`ladderFloor`).
- Skills: `action-forms`, `server-function-validation`, `server-reads`, `world-generation` (nothing is placed, but you edit what a lot does), `data-yaml`, `ts-style`.

## Steps

- [ ] `registerDungeonKind(EliteFour, ...)` with eight floors: floors 1 to 3 left to dungeon-victory-road (a placeholder entry that this node never starts on), the landing, ladder floors 4 to 7 with the member's own team as the guard and their ace trainers on the floor, and the Champion on floor 8.
- [ ] `startFloor(player, region)`: floor 4 until dungeon-victory-road replaces it (see Context).
- [ ] The League gate: `registerDungeonEntrance` for the `EliteFour` lot. Entering needs the region's whole badge case (as `enterStop` asks today). Its gate style is `LeagueGate`, locked while the badge case is not complete.
- [ ] The Champion lot leaves the towns: drop `Landmark.Champion` from `CHARTER` and `TOWN_LANDMARKS` in `src/overworld/town.ts` (the enum member stays, so stored rows stay readable), and update the generation fingerprint test's expected values as an intended change.
- [ ] The Hall of Fame: the League gate's entrance window lists who cleared that region's tower this window (a read through `server-reads`).
- [ ] `onFoeWon` pays each member's mark; `onCleared` pays the Champion title, moves the `Foe.EliteFour` and `Foe.Champion` quest counters, and pays the gold of the Gold table. A loss on floors 4 to 8 fails the run, and the next climb starts where `startFloor` says.
- [ ] Retire the old paths: `stagedParty`, `enterStop` and `awardFor` stop serving `EliteFour` and `Champion` (keep existing stored `rocket_stops` rows readable), `interact.ts` opens the League flow instead of the stop dialog, text changes in en, ja and es.
- [ ] Standings: a tower cleared this window marks the League gate like a cleared raid, and the entrance window's Hall of Fame reads the same clears.
- [ ] The server checks the gate (from dungeon-entrances' review): `openDungeonRun` throws `invalid` when `findDungeonEntrance(world, gate)` is null, and `test/dungeon/fake-runs.ts` follows. This is the first kind node to register a resolver; if another kind lands first, it takes this step.
- [ ] Register the League's resolver from its kind file in `src/overworld/dungeon/kinds/` (dungeon-run v5): registries seal on the first chunk read, so a resolver never registers from a lazily imported module. If no kind has built the shared loader yet, build it here (see the dungeon-lairs brief's step).

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/elite-four` covers the eight-floor plan with floors 4 to 8 filled, each ladder floor's roster, and the gold bands.
- [ ] `pnpm test:db test/db/dungeon-elite-four` covers: the badge gate, a lost fight failing the run, each mark paid once, the title paid only at the top of a full climb, quest counters moved, a second clear in the window refused, the Hall of Fame listing only this window's clears (a clear counts in its run's own window, `run.ref.windowAt`, per dungeon-run v3), and no fight staged from the `EliteFour` lot or a stored `Champion` stop any more.
- [ ] `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts` passes untouched.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium-high (`stops.ts`, `chunk-snapshot.ts` and `interact.ts` are shared and large, quests and standings read what changes), coupling medium (5 deps), size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Do not remove or move any town lot: the frozen world pins them.
- Settled by the maintainer, not open: both single fights are removed, Victory Road is the tower's first floors with no exception for existing title holders, and the Champion lot leaves the towns, with the Hall of Fame as a list in the League gate's entrance window (2026-11-28).
- This is a child of the [league](../league/brief.md) story: branch from and land on `feat/league`.
- Do not edit `FRONTIER_*` code: it is dungeon-frontier's, which edits `stops.ts` after this node.
