---
id: fuzz-server-model
title: Model-based tests for the server's player state
status: todo
priority: could
type: chore
outline: false
milestone: later
size: L
spike: false
gate: false
added: 2026-11-04
verify: pnpm test:db test/db/server-model.test.ts
exclusive: [db-container]
owns:
  - test/db/server-model.test.ts
  - test/db/model/**
shared:
  - test/db/clients.ts
provides: []
depends_on:
  - on: fuzz-battle
    kind: hard
    why: Adds fast-check and the fuzz config
---

# Model-based tests for the server's player state

## Goal

A small in-memory model of one player's party locks, bag, claims, steps and owed meetings, driven by `fc.commands` against the real server functions on the dev database. After every command the stored rows equal the model, and a failure shrinks to the shortest sequence of actions.

## Context

- Source: a review of the fix history on 2026-11-04 (https://claude.ai/artifact/GUmpNqVEeEbxh8PKjHnNTk). Fixes it would have caught: `52512ece9` (a party stayed locked after its fight), `70912c6d7` (a claim marked when its payment failed), `eca6f3910` (steps counted on a walk that never committed), `5b0d2841d` (items lost after a raid), `946abdd6d` (owed meetings lost, cleaned up by migration 0004).
- `fast-check` is installed and `fuzz-battle` is done: see [vitest.fuzz.ts](../../../../../vitest.fuzz.ts) for `FUZZ_RUNS` and `FUZZ_SEED`. That config has no database and aliases `server-only`; this node needs the database setup, so it lives under `test/db/` and runs with `pnpm test:db` ([vitest.db.ts](../../../../../vitest.db.ts), `include: test/db/**/*.test.ts`). Honour the same two variables inside the test.
- Existing db-test helpers: [test/db/clients.ts](../../../../../test/db/clients.ts) (`actor`, `clearAll`, `caughtRow`, `sql`); an example of driving server functions directly: [battle-candy.test.ts](../../../../../test/db/battle-candy.test.ts).
- Functions to drive (call the server modules, not the `src/auth` wrappers, which need a token): `startRaid`, `finishBattle`, `clearRaid` ([src/server/raids/battle.ts](../../../../../src/server/raids/battle.ts)), `releaseBattleLocks` ([locks.ts](../../../../../src/server/locks.ts)), `grantItem`, `consumeItem`, `readBag` ([inventory.ts](../../../../../src/server/inventory.ts)), `claim` with a payment ([overworld/claims.ts](../../../../../src/server/overworld/claims.ts) line 97), `recordSteps` ([eggs.ts](../../../../../src/server/eggs.ts) line 470), and the encounter writers in [encounter-io.ts](../../../../../src/server/encounter-io.ts).

## Steps

- [ ] The model and a command base class: one player, with a bag (item to count), caught rows (locked or free), claim markers, a steps total with its stamp, and a list of owed meetings. `check` compares it with the stored rows after every command.
- [ ] First slice: bag grants and consumption, raid start and finish (locks set and released, items returned), and steps (credited against the clock clamp, counted once). Commit it passing.
- [ ] Second slice: claims (a refused payment leaves no marker and no payout) and owed meetings (kept until caught). Add `fc.commands` runs with a small default `numRuns`.
- [ ] Prove the model by reverting a fix locally (for example `70912c6d7`'s transaction) and watching the run fail and shrink; record that in the outcome, then restore it.

## Acceptance

- [ ] `pnpm test:db test/db/server-model.test.ts` passes, and `FUZZ_SEED` replays a given run.
- [ ] The same test fails on a temporary revert of one of the listed fixes (not committed).
- [ ] The default run finishes in under two minutes on this machine.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (`fc.commands` against a real database is new in this repo), size medium, context medium to high (five server modules). Two slices keep a session from losing track.

## Notes for the worker

- Dev database only (`pnpm db`, port 54324, through `TEST_DATABASE_URL`). Never port 54322. Never run beside `pnpm test:e2e`: the suite clears rows between cases.
- The clock is an argument to these functions: drive it from the model, never from `Date.now()`, so a seed replays.
- Use `clearAll` per run, and one actor per run.
