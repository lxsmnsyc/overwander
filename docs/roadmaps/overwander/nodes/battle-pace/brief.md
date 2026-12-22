---
id: battle-pace
title: Measure battle pace and pick the health formula
status: active
priority: should
type: spike
outline: false
milestone: later
size: M
risk: low
spike: true
gate: true
added: 2026-12-20
spent: 156802
verify: pnpm exec vitest run --config vitest.sim.ts test/sim/pace.sim.ts
exclusive: [simulation]
owns:
  - test/sim/pace.sim.ts
  - docs/balance/pace.md
  - nodes/battle-pace/**
shared:
  - test/sim/ai-sim.ts
provides: []
depends_on:
  - on: ai-order-pace
    kind: hard
    why: Fight pace is measured with the trainer giving one order per pace
  - on: ai-switch
    kind: hard
    why: Fight pace is measured with units switching out of bad spots
---

# Measure battle pace and pick the health formula

## Goal

Measure how long fights last today and how a changed health stat would stretch them, then put the choice of formula to the maintainer. The output is `docs/balance/pace.md`: today's numbers, three to five candidate health formulas measured the same way, and a recommendation. Nothing under `src/` ships from this node.

## Context

- Evidence, at `60d7e7f94` (3v3, expert-style builds from `test/sim/ai-sim.ts`, 40 to 60 battles each): a fight lasts about 16 s at level 50 and at level 100. The median hit takes 19% of the target's maximum health, the 75th percentile 57%, 13% of hits knock out from full, and the first faint lands at 2.1 s, which is the first cast to land (a base cast is about 1.73 s, `docs/engine/time-and-phases.md`). Level, ability count and item count barely move these numbers: the damage-to-health ratio is the mainline's, the real-time pace is not.
- The probe that measured this (damage per hit as a share of `checkStat(Stats.HP, 0)` on `UnitDamage`, first faint on `UnitFaints`) is a starting point for `pace.sim.ts`. It was not committed.
- Decided by the maintainer on 2026-12-20: the lever is the **health stat**, not a damage divisor, so attack and defense stay as they are. The ceiling is **5 minutes**: no fight may reach it (`TIME_LIMIT` in `test/sim/ai-sim.ts` is 5 minutes and counts as a stalemate).
- The formula is `getHealthStat` in [src/data/constants/stats.ts](../../../../../src/data/constants/stats.ts) (line 197, with a `TODO make the pokemon's tankier?`). Try candidates in the sim only (a module mock or a knob the sim sets), never by editing the shipped formula.
- Shedinja keeps 1 health under every candidate.

## Steps

- [ ] `test/sim/pace.sim.ts` (run under `vitest.sim.ts`): for a formula, report fight length (median, p95, timeouts), damage per hit as a share of maximum health (quartiles, p90), the one-shot rate, the first faint, and the share of damage dealt by residuals (statuses, weather, hazards) versus moves. 3v3 singles and 2v2 doubles, levels 50 and 100.
- [ ] Measure today's formula as the baseline.
- [ ] Measure at least: a flat multiplier on the whole stat (x2, x3, x4), a multiplier on the base-stat term only (keeps level's share), and one that grows with level. Add win rate by tier (route, pseudo-legendary, legendary) so a formula that favours bulky species shows.
- [ ] List every fixed amount that a bigger health pool weakens or strengthens: fixed-damage moves (`src/battle/moves/fixed-damage.ts`: Seismic Toss, Night Shade, Dragon Rage, Sonic Boom and the like), fixed-value heals (`src/data/items/medicine.ts`, `berries.ts`), and anything else that reads a raw health number. Propose a ruling for each group (scale by the same factor, or leave).
- [ ] Write `docs/balance/pace.md` with the tables, the list, and a recommendation: which formula and which median fight length it gives.

## Acceptance

- [ ] `pnpm exec vitest run --config vitest.sim.ts test/sim/pace.sim.ts` runs and prints the tables.
- [ ] `docs/balance/pace.md` holds the baseline, every candidate, the fixed-amount list and a recommendation.
- [ ] No file under `src/` changed.
- [ ] The maintainer has picked the formula and the fixed-amount rulings (the gate). Record the choice at the top of `pace.md`.

## Sizing

M: one sim file and one document, reusing `ai-sim.ts`.

## Notes for the worker

- Run the sim alone (`exclusive: simulation`); the machine cannot take two sims at once.
- Do not propose a damage divisor or a change to attack and defense: the maintainer ruled those out.
