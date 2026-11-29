---
id: dungeon-runs
title: Dungeon runs, table and server functions
status: done
spent: 756000
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/model/dungeon-record && pnpm test:db test/db/dungeon-runs
exclusive: [db-container]
owns:
  - db/migrations/0013_dungeon_runs.sql
  - src/model/dungeon-record*.ts
  - src/server/dungeons.ts
  - src/auth/dungeon.ts
  - test/model/dungeon-record*
  - test/db/dungeon-runs*
  - test/dungeon/fake-runs.ts
shared:
  - src/server/locks.ts
  - src/server/caught-reads.ts
  - src/server/snapshot-windows.ts
  - src/server/validate.ts
  - src/server/healing.ts
  - src/server/caught-io.ts
  - src/data/overworld/dungeon-floors.ts
  - src/overworld/dungeon/floor.ts
reserves: [migration 0013]
provides:
  - dungeon-run
depends_on: []
---

# Dungeon runs, table and server functions

## Goal

Everything a run decides, with no screen and no fights: the tables, the server functions that open, advance, fail, clear and leave a run, the party lock, the stash claim and the window sweep. The browser and the later nodes call it through the frozen `dungeon-run` contract.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (A run) and batch 1. Gold is settled in [the dungeon-gold debate](../../../../debates/dungeon-gold/debate.md).
- Contract: [dungeon-run](../../contracts/dungeon-run.md). This node writes it final before it freezes it.
- Nothing is built on `main`: no run table, no `dungeon` code (checked 2026-11-23). PR #141's `src/server/dungeons.ts` and `src/server/dungeon-lock.ts` are a reference for ideas only (`git show dungeons:src/server/dungeons.ts`).
- The lock: about 28 writers already refuse a catch through `isCatchLocked` in [src/server/locks.ts](../../../../../src/server/locks.ts). That lock expires after `BATTLE_TIMEOUT`, which a run outlasts. Add `caught.dungeon_run text` (null by default) and have `isCatchLocked` also answer true while it is set. Check that each reader of a catch row selects the column.
- How a window works for raids and stops: [src/server/raids/lobby.ts](../../../../../src/server/raids/lobby.ts), [src/server/stops.ts](../../../../../src/server/stops.ts) (`stopIdOf`), [src/server/snapshot-windows.ts](../../../../../src/server/snapshot-windows.ts).
- Skills: `server-reads`, `server-function-validation`, `server-function-order`, `world-generation` (the `generation` column rule), `ts-style`.

## Steps

- [ ] Migration `0013_dungeon_runs.sql` (no foreign keys, a `generation` column with no default on every table): `dungeon_runs` (id, player, key, kind, window_at, floor, status, party, partner, started_at, updated_at, generation), a partial unique index on (player, key) where status is active; `dungeon_paid` (player, pay_key, generation) for once-per-window pay and stash claims; `dungeon_clears` (player, key, generation, first_at) for first-clear prizes; `caught.dungeon_run`.
- [ ] `src/model/dungeon-record.ts`: `DungeonKind`, `DungeonRef`, `DungeonRunRecord` and normaliser, `dungeonKeyOf`, and the rules read off a record (can a run be reopened, is it idle).
- [ ] `src/server/dungeons.ts` and `src/auth/dungeon.ts`: open (locks the party in one transaction, refuses a locked or fainted-and-empty party, a cleared window, a second active run), read, advance, fail, clear, leave, claim stash. The stash and floor checks call a `floorOf(run)` seam that takes the generator from the dungeon-floor contract (a fixture until dungeon-floors lands).
- [ ] Sweep: end runs idle past `RUN_IDLE_LIMIT` and runs from earlier windows, releasing the lock; run it from the places the server already sweeps windows.
- [ ] The Endless Stair is keyed with `windowAt` 0 and is never swept by window, only by idle.
- [ ] Tests: model rules under `test/model/`, server under `test/db/`, and the in-memory fake under `test/dungeon/`.

## Acceptance

- [ ] `pnpm exec vitest run test/model/dungeon-record` covers the key format, reopen rules and idle rule.
- [ ] `pnpm test:db test/db/dungeon-runs` covers: open locks the party, a second open refuses, a locked catch refuses candy, Nurse Joy, items and evolution, fail then reopen from floor 0 in the same window, clear once per window, a stash claimed twice answers `taken`, another player's run refuses every call, the sweep releases the lock.
- [ ] Every write passes `check` for each argument and `requireUid`, every read `requireReader` plus `readOnly`.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium-high (a column on `caught` that 28 writers read through `isCatchLocked`, a migration), uncertainty low (raids and stops are the pattern). Size medium.

## Notes for the worker

- Never touch the `db` service on port 54322 or the root `.env`. `pnpm test:db` runs on the dev database and is exclusive.
- Do not stage fights or pay gold here: dungeon-fights does. Keep `startDungeonFight` and `settleDungeonFight` as typed stubs that throw, so the contract compiles.
- Do not touch the world: no landmark, no `world.draws`.
- The server's clock decides windows and idleness. Never trust a client time.
- Write the final contract fields into `contracts/dungeon-run.md` only through a change request if the draft is wrong (you do not own contracts in this roadmap).
