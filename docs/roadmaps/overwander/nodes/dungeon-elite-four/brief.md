---
id: dungeon-elite-four
title: Elite Four tower
status: todo
priority: could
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
---

# Elite Four tower

## Goal

Each town's Champion lot opens that region's tower: four ladder floors, one Elite Four member each with trainers on the floor, then the Champion (or the legend seated there). It plays by the run rules: locked party, own medicine only, once per window, a failed climb restarting from floor 1. Badges, marks, Champion titles and standings move from the single fights to the tower. This is the first kind to ship, since a ladder needs no puzzles.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (the tower plays by the same run rules), the kinds table, "Prizes" and "Gold", batch 4.
- Replaces: the `EliteFour` and `Champion` landmarks (a lot of each in every town, chartered in [town.ts](../../../../../src/overworld/town.ts)). Their lots are part of the frozen fingerprint, so neither lot is removed. The Champion lot resolves to the tower through `registerDungeonEntrance`, and the `EliteFour` lot becomes a second door into the same tower until dungeon-victory-road re-points it. This is the maintainer's call to confirm (see Notes).
- What exists to reuse: staging and gates in [src/server/stops.ts](../../../../../src/server/stops.ts) (`stagedParty`, `enterStop` with `getEliteBadges` and `CHAMPION_HONORS`, `awardFor` with `ELITE_MEMBER_HONORS`, `CHAMPION_TITLES` and `LEGEND_HONORS`), rosters in [experts](../../../../../src/data/overworld/experts/index.ts) (`getEliteMemberRoster`), purses in [gold.ts](../../../../../src/overworld/stop/gold.ts), quest counters in [quest-record.ts](../../../../../src/model/quest-record.ts) (`Foe.EliteFour`, `Foe.Champion`: a tower win must bump the same ones), and the board's standing marks in [src/auth/landmark-standings.ts](../../../../../src/auth/landmark-standings.ts).
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md) (`ladderFloor`).
- Skills: `action-forms`, `server-function-validation`, `server-reads`, `world-generation` (nothing is placed, but you edit what a lot does), `data-yaml`, `ts-style`.

## Steps

- [ ] `registerDungeonKind(EliteFour, ...)` with the roster per floor (the member's own team as guard, ace trainers as room foes) and `registerDungeonEntrance` for the Champion lot.
- [ ] Gates: entering needs the region's whole badge case (as `enterStop` asks today), and the Champion needs the four marks, which the tower earns floor by floor now. A player already holding them climbs the same way (the marks are not re-paid).
- [ ] `onFoeWon` pays each member's mark; `onCleared` pays the Champion title (or the legend's mark), moves the quest counters, and pays the gold of the Gold table.
- [ ] A legend in the seat: same ladder, the legend as the last foe, paying `LEGEND_GOLD`.
- [ ] Retire the old paths: `stagedParty`, `enterStop` and `awardFor` stop serving `EliteFour` and `Champion` (keep existing stored `rocket_stops` rows readable), `interact.ts` opens the tower flow instead of the stop dialog, text changes in en, ja and es.
- [ ] Standings: a tower cleared this window marks its lot like a cleared raid.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/elite-four` covers the four-floor plan, each floor's roster, the legend seat, and the gold bands.
- [ ] `pnpm test:db test/db/dungeon-elite-four` covers: the badge gate, a lost fight failing the run and reopening at floor 1, each mark paid once, the title paid on the Champion's win, quest counters moved, a second clear in the window refused.
- [ ] `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts` passes untouched.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium-high (`stops.ts`, `chunk-snapshot.ts` and `interact.ts` are shared and large, quests and standings read what changes), coupling medium (4 deps), size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Do not remove or move any town lot: the frozen world pins them.
- Open question for the maintainer, with this default: the `EliteFour` lot is a second door into the tower until Victory Road takes it. If the maintainer prefers, it stays a single fight against the member until then.
- Do not edit `FRONTIER_*` code: it is dungeon-frontier's, which edits `stops.ts` after this node.
