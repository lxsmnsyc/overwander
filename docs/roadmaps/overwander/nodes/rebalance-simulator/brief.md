---
id: rebalance-simulator
title: Signature simulator
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/scripts/balance
exclusive: [simulation]
owns:
  - scripts/balance/**
  - test/scripts/balance/**
  - test/sim/balance.sim.ts
shared:
  - test/sim/ai-sim.ts
  - vitest.sim.ts
  - package.json
provides:
  - balance-table
depends_on: []
---

# Signature simulator

## Goal

A headless simulator under `scripts/balance/` that measures how much one family's signature ability moves its win rate. For a family it builds the final stage, fights a pool of opponents of the same tier twice from the same seeds (once wearing its signature, once wearing a neutral filler from its own ability pool), and writes one row: the lift in win rate with its spread. Given the same seeds it writes the same table, so a run can be repeated after a rework.

## Context

- Source: [rebalance.md](../../../../strategy/rebalance.md), "How a signature is measured" and "The order", batch 1.
- The engine already runs AI against AI with no screen: [test/sim/ai-sim.ts](../../../../../test/sim/ai-sim.ts) rolls and builds teams (`rollTeams`, `buildTeams`, `SimOptions.signatures`) and plays them (`runBattle`); `pnpm ai:sim` runs [test/sim/ai.sim.ts](../../../../../test/sim/ai.sim.ts) through `vitest.sim.ts`. Build on these rather than writing a second harness.
- The registries read YAML through the Vite plugin, so plain `node` cannot import them. Run the simulator the way `pnpm ai:sim` runs, under Vitest with `vitest.sim.ts`, with a script of its own (`pnpm balance:sim`).
- A family's signature: `getSpeciesSignature` in [src/data/abilities/__create.ts](../../../../../src/data/abilities/__create.ts). Its ability pool walks up the chain: `getSpeciesAbilities` in [src/data/species/__create.ts](../../../../../src/data/species/__create.ts) (the `ability-pools` skill).
- Tiers: `rank` on the species record (`legendary`, `mythical`) gives two of them. There is no pseudo-legendary flag: call a fully evolved, non-legendary family with a base stat total of 600 or more pseudo-legendary, and every other family a route family.

## Steps

- [ ] Move what both sims share out of `test/sim/ai-sim.ts` into `scripts/balance/` only where the simulator needs it changed. Keep `pnpm ai:sim` working.
- [ ] Pools: for each tier, a fixed list of opponents built at one level with their usual moves and usual item (the expert builds `getBestParty` and `getExpertHeldItems` already pick).
- [ ] The pair of runs: the measured family with its signature, then with one filler, against the same opponents from the same seeds. The filler is picked deterministically from the pool (not the signature, not a form's worn ability).
- [ ] Lift: win rate with the signature minus win rate with the filler, with a confidence interval from the sample, and stalemates (`TIME_LIMIT`) counted apart.
- [ ] Modes: singles 1v1 and 2v2 doubles. Raids run as their own pool where `fieldTeams` makes that cheap; otherwise say so in the outcome for rebalance-first-run.
- [ ] Output: one Markdown table (family, tier, signature, filler, mode, battles, lift, interval, stalemates), written to a path given on the command line. Families picked by env (`BALANCE_FAMILIES`, `BALANCE_SEEDS`, `BALANCE_BATTLES`).

## Acceptance

- [ ] `pnpm balance:sim` with `BALANCE_FAMILIES` set to one family writes its rows, and running it twice with the same seeds writes byte-identical tables.
- [ ] Unit tests under `test/scripts/balance/` cover the filler pick, the tier rule, the lift and interval math, and the table writer, without playing a full battle.
- [ ] `pnpm ai:sim` still runs.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test scripts` (read the exit code), then `pnpm exec vitest run test/scripts/balance`.

## Sizing

L: uncertainty medium (enough seeds to put noise below the lift is new here), size medium (a handful of files built on the existing sim).

## Notes for the worker

- One family at a time on this machine, never several sims in parallel. Do not run the whole dex: the first run of every signature is the next node, rebalance-first-run.
- Do not touch any signature or ability. This node measures; it changes nothing in `src/battle`.
- A family whose final stage has no filler in its pool (all-form species such as Ogerpon, where every ability is worn) is skipped with a reason in the table, not measured against nothing.
- Determinism: seed every roll from `AleaRNG` with the run's seed. Nothing may read `Math.random` or the clock.
