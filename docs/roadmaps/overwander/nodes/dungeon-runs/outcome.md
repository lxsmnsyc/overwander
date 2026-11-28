# Outcome: dungeon-runs

## Built

- `db/migrations/0013_dungeon_runs.sql`: `dungeon_runs` (id, player, key, kind, cell, window_at, floor, status, party jsonb, partner, beaten jsonb, started_at, updated_at, generation), with a partial unique index on (generation, player, key) where the status is active. `dungeon_paid` (generation, player, pay_key, window_at) holds the once-per-window markers. `dungeon_clears` (generation, player, key, first_at) holds first clears. `caught.dungeon_run text` holds the lock, with a partial index. No foreign keys, and no defaults on `generation`.
- `src/model/dungeon-record.ts`: `DungeonKind` (append-only), `DUNGEON_KINDS`, `DungeonRef`, `RunStatus`, `DungeonRunRecord` (adds `updatedAt`, `beaten`), `DungeonStashPrize`, `DungeonFightStart`, `DungeonPrize`, `DungeonFightResult`, `DUNGEON_WINDOW` (3 h UTC), `RUN_IDLE_LIMIT` (1 h), `RUN_PARTY_LIMIT` (6), `DungeonGate` (a ref without its window, what the browser sends), `getDungeonKey`, `readDungeonKey`, `getSharedWindow`, `getDungeonWindow` (the shared window; 0 for the Endless Stair), `getSeedKey`, `asDungeonRunRecord`, `isRunIdle`, `isRunPastWindow`, `isRunLive`, `canReopenRun`.
- `src/server/dungeons.ts` (takes uid and `now`): `openDungeonRun`, `readDungeonRun`, `advanceDungeonRun`, `failDungeonRun`, `clearDungeonRun`, `leaveDungeonRun`, `claimDungeonStash`, `markDungeonFoeBeaten`, `hasClearedDungeon`, `sweepDungeonRuns`, `sweepDungeonRunsSoon`, `registerDungeonFloors`, `getRunFloor`, and the stubs `startDungeonFight` and `settleDungeonFight`. The stubs refuse another player's run and then throw.
- `src/auth/dungeon.ts`: the contract's browser functions. Each inner `'use server'` body checks every argument, then calls `requireUid`, or `requireReader` for the read. `readRunOnServer` is registered with `readOnly`. The server's `Date.now()` is the clock.
- `src/server/validate.ts`: `DUNGEON_KIND`, `DUNGEON_GATE`, `DUNGEON_PARTY`, `DUNGEON_RENTED`.
- `src/server/locks.ts`: `isCatchLocked` also answers true while `dungeon_run` is set. New: `isCatchFighting` (the battle stamp alone) and `getCatchRun`.
- `src/server/snapshot-windows.ts`: `writeSnapshotWindow` starts `sweepDungeonRunsSoon` when it stores a new window. The sweep is not awaited, and its errors are logged.
- `src/server/healing.ts`: `useHealingItem` refuses only a catch in a live battle (`isCatchFighting`), so the player's own medicine heals a run's party. Decided in review round 1.
- `test/dungeon/fake-runs.ts`: `createFakeRuns(options)`, an in-memory stand-in for `src/auth/dungeon.ts` with the same rules, plus `markDungeonFoeBeaten`, `getLock` and `sweep`.
- Tests: `test/model/dungeon-record.test.ts`, `test/model/dungeon-record.fake.test.ts`, `test/db/dungeon-runs.test.ts`.

## Deviations

All are in `contracts/dungeon-run.change-request.md` (status open):

- The lock is `caught.dungeon_run`, not `locked_at`.
- The window is the server's UTC window. The browser keeps `DungeonRef` in its signatures, but only the gate (`kind`, `key`, `cell`) is sent.
- The inner `'use server'` bodies are in `src/auth/dungeon.ts`.
- An unknown run, or another player's run, throws `not-yours` from every call.
- The record gains `updatedAt` and `beaten`.
- The prize types are minimal placeholders.
- `registerDungeonFloors` and `markDungeonFoeBeaten` are added.
- A stale run is ended as `'left'`.

## Stubs left

- `startDungeonFight` and `settleDungeonFight` throw. dungeon-fights builds them.
- A kind with no `registerDungeonFloors` entry climbs plain floors with one guard each and no boss, so it can never be cleared.
- `openDungeonRun` checks the key's shape, generation, kind and cell. Nothing yet checks that an entrance stands there; dungeon-entrances should add that.
- No feature switch for dungeons: open uses `requireUid`, not `requireUidFor`.

## Gotchas

- dungeon-fights: `publishTeamSnapshot` refuses any `isCatchLocked` catch, so a run's own fight must let through catches whose `getCatchRun(caught)` is this run (use `isCatchFighting` there). Call `markDungeonFoeBeaten` on a win and `failDungeonRun` on a loss.
- Medicine heals a run's party; Nurse Joy, candy, items and evolution still refuse it.
- A walked-away party stays locked until the next sweep (at most every 5 minutes, when a spawn window is written) or the player's next open. Later nodes may want an explicit release, such as a leave on page unload.
- `advanceDungeonRun` empties `beaten`. Foe ids are `${floor}:${room}:${n}`, so they never repeat across floors anyway.
- Stash markers key on `${seedKey}:${stash.id}`, so a restarted run in the same window finds `'taken'`.
- The client's `isLockLive` and the `locked` box search read only `locked_at`. A catch held by a run does not show as locked in the box yet.
- A stash's `stash()` roll and its bag grant run in the claim marker's transaction, so the roll must not call the database on its own connection.
- `readDungeonRun` reports a stale active run as `'left'` without writing.
- `getDungeonKey` takes a `Generation`; pass `WORLD_GENERATION`.

## Verification

- `pnpm exec vitest run test/model/dungeon-record`: 2 files, 19 tests pass. They cover the key format, the window, the reopen rules, the idle rule and the fake.
- `pnpm test:db test/db/dungeon-runs`: 17 tests pass. Covered:
  - open locks the party in the server's window;
  - a second open answers `'busy'`, and the same party at another gate answers `'locked'`;
  - a party that is down, an egg or another player's is refused;
  - a forged key or a stray partner is refused;
  - a locked catch refuses candy, Nurse Joy, a mint and evolution, and each succeeds after leaving;
  - a run climbs only past the guard and clears only past the boss;
  - a failed run reopens from floor 0 in the same window;
  - a gate clears once per window and opens again in the next;
  - a stash pays once and answers `'taken'` after a restart, and of two racing claims one pays and one answers `'taken'`;
  - of two racing opens at a gate one runs and one answers `'busy'`, and an open that passed its window check is turned away by the unique index (the test waits until the insert is blocked);
  - a potion heals a run-locked catch, while Nurse Joy and a potion on a catch in a live battle are still refused;
  - another player gets `not-yours` from every call;
  - the sweep ends an idle run and a past-window run but not an Endless Stair climb, and frees the party;
  - a stale run is ended before its party opens another.
  
  A mutation check: with the `dungeon_run` check removed from `isCatchLocked`, 2 tests fail.
- Also run: `test/overworld/dungeon` and `test/server` (pass), and `pnpm test:db` for catch-writes, healed-snapshot and raid-rejoin (pass).
- `pnpm typecheck`: pass. `rtk proxy pnpm exec oxlint src test`: exit 0.

## Size

- Estimated L, actual L: about 1,000 lines of source and 900 of tests.
- Risk: medium. `isCatchLocked` gates about 28 writers, and the `caught` column comes with a migration. The new code is unreachable from the UI until later nodes call it.
