---
id: ai-order-pace
title: Trainer AI orders one move at a time
status: done
priority: must
type: feature
outline: false
milestone: later
size: S
spike: false
gate: false
added: 2026-11-27
spent: 90721
verify: pnpm exec vitest run test/battle/ai
owns:
  - src/battle/ai/skill.ts
  - src/battle/ai/trainer.ts
  - test/battle/ai/skill.test.ts
  - test/battle/ai/pace.test.ts
shared:
  - test/battle/ai/__snapshots__/**
provides: []
depends_on: []
---

# Trainer AI orders one move at a time

## Goal

A trainer AI waits a moment after each order before it gives the next, the way a player has to tap one move at a time. Today `Trainer.command` in [trainer.ts](../../../../../src/battle/ai/trainer.ts) orders every free unit in the same tick, so a team of six can open with six casts at once while the player is still choosing their first. Decided by the maintainer on 2026-11-27: about 0.25 seconds between orders.

## Context

- `TrainerSkill` in [skill.ts](../../../../../src/battle/ai/skill.ts) holds `think` (how long a unit stands free before its first order), `reaction`, `horizon` and `misplay`. `TOP_SKILL` (players' allies, the Elite, champions, legends, raid bosses) has `think: 0`; `GYM_SKILL` 250; `BASIC_SKILL` 500. `think` is per unit and does not stop the trainer ordering several units in one tick.
- `command` picks the most valuable order among the waiting units, casts it, and loops until none is left. The new rule turns that loop into one order per pace: after a cast, the trainer gives no other order until the pace has passed.
- Every AI trainer goes through this class: foe trainers, raid bosses, raid and trail allies driven by the AI. A single-unit side barely notices, since a cast lasts longer than the pace.

## Steps

- [ ] Add `pace` to `TrainerSkill`: milliseconds after an order before the trainer may give another. 250 on every skill, `TOP_SKILL` included (a constant, `ORDER_PACE`, the skills read).
- [ ] `Trainer` keeps when it last ordered; `command` orders at most one unit per call while the pace has not passed, still the most valuable order first. `think` keeps counting per unit as today, so a slow trainer is slower by both.
- [ ] Doc comments on the skill and the class say what the pace is for.

## Acceptance

- [ ] `test/battle/ai/pace.test.ts`: a team of three free units with ready moves casts one at 0 ms, the second no earlier than 250 ms and the third no earlier than 500 ms; the first order is still the highest scoring; a lone unit is not delayed on its first order.
- [ ] `pnpm exec vitest run test/battle/ai` passes. Snapshots in `test/battle/ai/__snapshots__` that change only because orders now come 250 ms apart are updated, and the outcome says which ones and why.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

S: two small source files and one test file; blast radius medium (every AI battle's timing shifts slightly), uncertainty low.

## Notes for the worker

- Read [src/battle/CLAUDE.md](../../../../../src/battle/CLAUDE.md) and follow `ts-style`. Drive time with `battle.tick(ms)` from `test/battle/harness.ts`.
- Do not change `think`, `reaction`, `horizon` or `misplay` values: the pace is the only balance change here.
- Run `pnpm test` once at the end: battle simulations elsewhere (raids, the signature simulator's baselines) may read AI timing.
