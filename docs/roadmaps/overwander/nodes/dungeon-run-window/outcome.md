# Outcome: dungeon-run-window

## Built

- `src/model/dungeon-record.ts`: `isRunLive` is active and not idle. `canReopenRun` answers `'busy'` for a live run from any window, `'cleared'` only for a run cleared in the current window, and `'open'` otherwise. `isRunPastWindow` is removed.
- `src/server/dungeons.ts`: `readLastRun` returns the active run at the gate whatever its window, or else the last run of this window, so `openDungeonRun` and `readDungeonRun` see a run that outlived its window. The sweep (`endStaleRuns`) ends idle runs only. A run keeps its window's seed, stash markers and purse keys until it ends.
- The sweep keeps a window's `dungeon_paid` markers while the player still has an active run in that window, so a run older than a day cannot be paid twice.
- `test/dungeon/fake-runs.ts` follows the same rules.

## Deviations

- The contract's interface line still lists `isRunPastWindow`; the brief allowed removing it and nothing used it. The orchestrator may drop it from the contract.

## Gotchas

- Stale comments outside the owned paths: `readRunOnServer` in `src/auth/dungeon.ts` says "this window", and the `dungeon_runs_active` comment in `db/migrations/0013_dungeon_runs.sql` says the sweep ends a run from a turned window.
- dungeon-fights: key a fight's purse on `run.seedKey` or `run.ref.windowAt`, never on the current window.

## Verification

- `pnpm exec vitest run test/model/dungeon-record`: 23 pass (4 new).
- `pnpm test:db test/db/dungeon-runs`: 21 pass (4 new, 1 replaced: the sweep no longer ends a run for its window).
- 6 of the new cases fail with the old source.
- `pnpm typecheck`: exit 0. `rtk proxy pnpm exec oxlint src test`: exit 0.

## Size

- Estimated S, actual S: about 100 lines of source, 200 of tests.
- Risk: low. Unreachable from the UI until later nodes call it; reverts alone, no migration.
