---
id: dungeon-fights
title: Fights inside a dungeon run
status: done
spent: 1420000
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/fights && pnpm test:db test/db/dungeon-fights
exclusive: [db-container]
owns:
  - src/server/dungeon-fights.ts
  - src/overworld/dungeon/fights/**
  - src/data/overworld/dungeon.ts
  - test/overworld/dungeon/fights/**
  - test/db/dungeon-fights*
shared:
  - src/overworld/stop/index.ts
  - src/overworld/stop/battle.ts
provides: []
depends_on:
  - on: dungeon-runs
    kind: contract
    via: dungeon-run
  - on: dungeon-floors
    kind: contract
    via: dungeon-floor
---

# Fights inside a dungeon run

## Goal

The server half of a fight in a run: stage a foe's party from the kind's roster, start the battle with the run's locked party, settle the result (win, loss or flee), pay the fight's gold once per window, and end the run on a loss. Added so dungeon-runs stays about rows and dungeon-walking about the board.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Gold" and "Prizes"; [debate](../../../../debates/dungeon-gold/debate.md).
- Contracts: [dungeon-run](../../contracts/dungeon-run.md) (`startDungeonFight`, `settleDungeonFight`, `registerDungeonKind`, filled in here), [dungeon-floor](../../contracts/dungeon-floor.md) (a `FloorFoe` id and tier).
- The pattern to follow is a stop's fight: `enterStop`, `startStopBattle`, `claimStopReward` in [src/server/stops.ts](../../../../../src/server/stops.ts), the client builder `createTrainerBattle` in [src/overworld/stop/battle.ts](../../../../../src/overworld/stop/battle.ts), and the purse in [src/overworld/stop/gold.ts](../../../../../src/overworld/stop/gold.ts) (`stopGoldBand`, `rollStopGold`, `grantGold(uid, amount, reason)`). Frontier rentals: [rental.ts](../../../../../src/overworld/stop/rental.ts). Raids put several teams on one side: `fieldTeams` in [src/overworld/raid/battle.ts](../../../../../src/overworld/raid/battle.ts).
- Skills: `server-function-validation`, `server-function-order`, `server-reads`, `turn-durations` is not needed. Read [src/battle/CLAUDE.md](../../../../../src/battle/CLAUDE.md) before touching the builder.

## Steps

- [ ] The per-kind gold table (the bands of the dungeons.md "Gold" table) as constants in `src/data/overworld/dungeon.ts`, using the existing `GoldBand`s, with Luck Incense applied as every purse does today.
- [ ] `startDungeonFight`: checks the foe id is on the floor derived from the run's `seedKey`, is not already beaten this run, and calls the kind's `roster`. Fields the run's locked party, with HP and status read off the catch rows.
- [ ] `settleDungeonFight`: win marks the foe beaten and pays `rollStopGold` seeded by the pay key (dungeon, window, floor, room, player) once, through `dungeon_paid`; a loss fails the run but still pays what the won fights paid; a flee counts as a loss.
- [ ] `registerDungeonKind` registry and its `onFoeWon` and `onCleared` hooks. Doubles with `allies` use `fieldTeams`: the hook exists, the ally comes from dungeon-companion-trail.
- [ ] Client builder `createDungeonBattle` beside `createTrainerBattle`, taking `rules` (Frontier) and `allies`.
- [ ] A test kind registered in tests only (`test/dungeon/test-kind.ts`).

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/fights` covers the gold bands per tier and kind, the pay key, and the builder with and without allies.
- [ ] `pnpm test:db test/db/dungeon-fights` covers: a won fight pays once, a refought foe after a failed run pays nothing, a lost run keeps the earlier pay, a foe not on the floor refuses, a fight in another player's run refuses, the pay goes through `grantGold` with reason `dungeon-reward`.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: uncertainty low (the stop fight is the pattern), coupling medium (runs, floors and every kind), size medium (4 to 6 files). Blast radius touches `src/overworld/stop/` only by adding exports.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Do not edit `stopGoldBand`: the dungeon table maps a kind and a tier to an existing band.
- Loss is losing any fight: the run fails in the same transaction as the settle.
- The browser plays the fight; the server trusts the battle's recorded outcome the way `claimStopReward` does. Copy its checks (battle id, timeout, party match).
