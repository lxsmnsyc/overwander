---
id: dungeon-run-window
title: A run outlives its window
status: done
spent: 300000
priority: should
type: fix
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-11-28
verify: pnpm exec vitest run test/model/dungeon-record && pnpm test:db test/db/dungeon-runs
exclusive: [db-container]
owns:
  - src/model/dungeon-record*.ts
  - src/server/dungeons.ts
  - test/model/dungeon-record*
  - test/db/dungeon-runs*
  - test/dungeon/fake-runs.ts
shared:
  - src/server/snapshot-windows.ts
provides: []
depends_on:
  - on: dungeon-runs
    kind: hard
    why: Changes the run rules dungeon-runs built
---

# A run outlives its window

## Goal

A run no longer ends when its 3-hour window turns over. It keeps the window it opened in until it is cleared, failed, left or idle past `RUN_IDLE_LIMIT`. Decided by the maintainer on 2026-11-28: ending a run at the turn punishes a player for starting late in a window.

## Context

- Contract: [dungeon-run](../../contracts/dungeon-run.md) v3 (this node's change, already written into the contract by the orchestrator).
- Today `isRunPastWindow` ends a run in `isRunLive`, `canReopenRun` and the sweep (`src/model/dungeon-record.ts`, `src/server/dungeons.ts`).

## Steps

- [ ] A run's window is fixed when it opens (`seedKey` already carries it). Its floors, stash markers and fight purses stay keyed by that window for the whole run.
- [ ] `isRunLive` and the sweep no longer end a run for its window. The sweep ends idle runs only. Remove `isRunPastWindow` if nothing else needs it.
- [ ] `canReopenRun`: an active run from an earlier window is still the player's run at that gate (`'busy'`, and `readDungeonRun` returns it). A cleared or failed run from an earlier window no longer blocks: the player opens a fresh run in the current window.
- [ ] Tests: a run opened before the turn keeps climbing, claims a stash and clears after it, with the old window's seed; the sweep ends it only once idle; after it clears, a new run opens in the new window; a run cleared in the current window still refuses a second open.

## Acceptance

- [ ] `pnpm exec vitest run test/model/dungeon-record` and `pnpm test:db test/db/dungeon-runs` pass with the new cases.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).
