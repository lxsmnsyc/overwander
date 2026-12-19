---
id: rebalance-first-run
title: Measure every signature
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/scripts/balance/rank.test.ts test/scripts/balance/signatures-table.test.ts
exclusive: [simulation]
owns:
  - docs/balance/signatures.md
  - docs/balance/runs/**
  - scripts/balance/rank.ts
  - test/scripts/balance/rank.test.ts
  - test/scripts/balance/signatures-table.test.ts
shared:
  - package.json
provides: []
depends_on:
  - on: rebalance-simulator
    kind: hard
    why: Runs the simulator
  - on: battle-hp-formula
    kind: hard
    why: Lifts measured in 2-second fights are thrown away once the health formula changes
  - on: buffs-engine
    kind: hard
    why: Signatures that place stages are measured under the buff rules they will ship with
---

# Measure every signature

## Goal

Run the simulator over every family that has a signature and write the result to `docs/balance/signatures.md`: one ranked table per tier (route, pseudo-legendary, legendary, mythical), each with its mean lift, spread and outliers, and each row naming its frame when the signature shares one (Cue, Sworn, Ruin and the like). Families the simulator skips (all-form species with no filler) are listed with the reason.

## Context

- Source: [rebalance.md](../../../../strategy/rebalance.md), "How a signature is measured" and "The order", batch 2.
- About 550 signatures, one per family plus shared frames, written in `src/battle/abilities/signature/gen-1` to `gen-9` and granted in `src/data/abilities/signatures/*.yaml` (ten region files). The `signature-abilities` skill lists the frames.
- The simulator, its row format and the `BALANCE_FAMILIES`, `BALANCE_SEEDS` and `BALANCE_BATTLES` variables come from [rebalance-simulator](../rebalance-simulator/brief.md) and its outcome; the column list is the `balance-table` contract ([contracts/balance-table.md](../../contracts/balance-table.md)). Read both before starting.
- Nothing is written yet: `docs/balance/` and `scripts/balance/` do not exist at `deb76973a`.

## Steps

- [ ] Time one family and set the battle count so the run fits a session. Record the number of battles, seeds and machine time per family in `docs/balance/runs/README.md`.
- [ ] Run region by region (the ten YAML files are the natural cut), one family at a time, never in parallel. Each region's raw rows go to `docs/balance/runs/<region>.md`, so a stopped session resumes from the files.
- [ ] `scripts/balance/rank.ts` merges the region files into `docs/balance/signatures.md`: rows sorted by lift inside each tier, each tier's mean and spread, frames grouped so members are read side by side. Pure functions, covered by `rank.test.ts`.
- [ ] `signatures-table.test.ts` reads the written table and asserts every family with a signature appears once, either measured or skipped with a reason.
- [ ] Note in the outcome the tiers where noise is not below the typical gap (the answer decides how many battles the reworks node re-measures with).

## Acceptance

- [ ] `pnpm exec vitest run test/scripts/balance/rank.test.ts test/scripts/balance/signatures-table.test.ts` passes: ranking math and full coverage of the table.
- [ ] `docs/balance/signatures.md` shows each tier's spread and the top and bottom 10 of each tier.
- [ ] Re-running one family with its seeds reproduces its row byte for byte.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test scripts` (read the exit code).

## Sizing

M: uncertainty medium (total run time is unknown until the simulator is timed), everything else low: one document and one small script, and the run itself is the work.

## Notes for the worker

- One family at a time, never several simulators at once, and do not run `pnpm test` beside it. `exclusive: [simulation]`.
- Change no ability. This node measures only.
- Commit the region files as they finish, so a crash loses one family, not a night.
- A signature a frame shares counts once per family but is also read as a group; do not average a frame into a single row.
