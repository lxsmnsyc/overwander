---
id: battle-hp-formula
title: The new health formula
status: todo
priority: should
type: feature
outline: false
milestone: later
size: L
risk: high
spike: false
gate: false
added: 2026-12-20
verify: pnpm exec vitest run test/model/health.test.ts test/battle/mechanics.test.ts
owns:
  - src/data/constants/stats.ts
  - src/model/health.ts
  - test/model/health.test.ts
shared:
  - src/model/caught-record.ts
  - src/server/caught-io.ts
  - src/battle/moves/fixed-damage.ts
  - src/data/items/medicine.ts
  - src/data/items/berries.ts
  - docs/mechanics/battles.md
provides: []
depends_on:
  - on: battle-pace
    kind: hard
    why: Builds the formula and the fixed-amount rulings the maintainer picks at that gate
---

# The new health formula

## Goal

Ship the health formula the maintainer picked in `docs/balance/pace.md`, so fights last long enough for setup, statuses and buffs to matter. Stored catches move to the new maximum without a backfill, and every fixed health amount follows the rulings in `pace.md`.

## Context

- Decision and numbers: `docs/balance/pace.md` and the [battle-pace](../battle-pace/brief.md) outcome. Read both first.
- `getHealthStat` in [src/data/constants/stats.ts](../../../../../src/data/constants/stats.ts) feeds `getMaxHealth` and `getStats` in [src/model/health.ts](../../../../../src/model/health.ts), which both the battle and every stored catch read.
- Stored catches keep `health` and `max_health` (the `caught` table, `db/migrations/0001_baseline.sql` line 366 and 402; `hurt` is generated from the two). `rescaleHealth` in `health.ts` already moves health to a new maximum by share (evolution, bottle caps, fusion and others call it).
- No backfill of player data (maintainer rule): rescale on read. Where a record's stored `max_health` differs from the derived maximum, read its health as `rescaleHealth(health, stored, derived)`, and let the next write store both. Find the read path in `src/model/caught-record.ts` and `src/server/caught-io.ts`.

## Steps

- [ ] The new `getHealthStat`, Shedinja still 1.
- [ ] Rescale on read for stored catches, as above. A catch at full health stays at full; a fainted one stays fainted.
- [ ] Apply the fixed-amount rulings from `pace.md` (fixed-damage moves, fixed-value medicine and berries, anything else it lists). Item descriptions that state a number change in en, ja and es (`registry-descriptions` skill).
- [ ] Update `docs/mechanics/battles.md` where it states health numbers.
- [ ] Rerun `test/sim/pace.sim.ts` and record the shipped numbers in the outcome.

## Acceptance

- [ ] `pnpm exec vitest run test/model/health.test.ts test/battle/mechanics.test.ts` passes, with tests for the formula, the rescale on read (full, partial, fainted) and each fixed-amount ruling.
- [ ] The pace sim shows no fight reaching the 5-minute ceiling.
- [ ] Fast check passes: `pnpm typecheck && pnpm exec oxlint src test`.

## Sizing

L: a small formula change with a wide reach (stored catches, items, fixed-damage moves, tests that assert health numbers).

## Notes for the worker

- Many tests assert exact health numbers. Update them to the new formula; do not loosen them.
- Never touch the production database or run anything against port 54322.
