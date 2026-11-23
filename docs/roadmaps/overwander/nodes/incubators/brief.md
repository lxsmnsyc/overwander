---
id: incubators
title: Incubators
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/eggs.test.ts && pnpm test:db test/db/incubators.test.ts
exclusive: [db-container]
owns:
  - db/migrations/0012_incubators.sql
  - src/server/eggs.ts
  - src/server/incubators.ts
  - src/auth/incubators.ts
  - test/db/incubators.test.ts
shared:
  - src/model/egg.ts
  - src/model/caught-record.ts
  - src/server/catch-fields.ts
  - test/overworld/eggs.test.ts
reserves: [migration 0012]
provides: []
depends_on: []
---

# Incubators

## Goal

More than one egg earns steps. A player has a fixed number of incubator slots (3). An egg put in a slot earns half of the steps the buddy walks, so the buddy's own egg keeps its full rate and its value. Rules, migration and server functions only: [incubators-ui](../incubators-ui/brief.md) draws it.

## Context

- Source: `docs/todo.md`, Player systems, Incubators (removed, see git history). The todo recommended fixed slots, half credit, raised by a key item or quest; the other model was a spendable Incubator plus an Infinite Incubator.
- Nothing is built at `deb76973a` (no `incubat` in `src` or `test`). Only the buddy's egg earns steps today: `recordSteps` ([src/server/eggs.ts](../../../../../src/server/eggs.ts) line 470) reads `profiles.buddy_id`, clamps with `creditableSteps` against the egg's `stepped_at`, applies the day's boost with `creditedEggSteps` ([src/model/egg.ts](../../../../../src/model/egg.ts) line 58), and counts `Metric.Steps` once at the end.
- `WalkReport.egg` is a single `EggWalk | null` ([eggs.ts](../../../../../src/server/eggs.ts) line 99 to 125); the client reads it through [src/auth/eggs.ts](../../../../../src/auth/eggs.ts) and [src/game/session/walk.ts](../../../../../src/game/session/walk.ts). This node adds the list; the UI node reads it.
- Migration style: [0007_boxes.sql](../../../../../db/migrations/0007_boxes.sql) adds `caught` columns and a trigger that clears them when a catch changes owner. Do the same.

## Steps

- [ ] Migration `0012_incubators.sql`: `caught.incubating boolean not null default false`, a partial index on owner where incubating, and a trigger clearing it on owner change.
- [ ] `src/model/egg.ts`: `INCUBATOR_SLOTS = 3`, `INCUBATOR_STEP_SHARE = 0.5` and a pure `incubatedSteps(paced)` (floor). The record field in `caught-record.ts`.
- [ ] `src/server/incubators.ts` and `src/auth/incubators.ts`: put an egg in a slot (own egg, still an egg, not locked, free slot, not already incubating) and take it out. Wrappers follow the fixed shape (`check`, `requireUid`; skills `server-function-validation`, `server-function-order`).
- [ ] `recordSteps`: after the buddy's credit, give each incubating egg `incubatedSteps` of the same paced steps, clamped by its own `stepped_at` and `stepsRemaining`, in the same transaction. The buddy's egg, if also incubating, counts once at full rate. `Metric.Steps` still counts once per walk. `WalkReport` gains `incubated: EggWalk[]`.
- [ ] Tests: model rules in `test/overworld/eggs.test.ts`; db cases for slot limit, refusals, half credit, buddy not doubled, hatch of an incubating egg, handover clearing the flag.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/eggs.test.ts` covers the half share, rounding and the day boost.
- [ ] `pnpm test:db test/db/incubators.test.ts` covers the cases above.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium (the step report, the `caught` table, a migration), coupling low, verifiability low (db tests), size medium.

## Notes for the worker

- Design questions for the maintainer, with the defaults this brief assumes: slot count (3), the share (half), and how slots grow later (a key item or quest; not in this node, the constant is the one place to change).
- Never touch port 54322. The clock is the server's.
- The `caught` row is public to readers: check `server-reads` before exposing `incubating`.
