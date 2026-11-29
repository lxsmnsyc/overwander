---
id: rebalance-reworks
title: Rework the outliers
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: true
verify: pnpm exec vitest run test/battle/abilities/signature test/scripts/balance
exclusive: [simulation]
owns:
  - src/battle/abilities/signature/**
  - src/data/abilities/signatures/*.yaml
  - src/data/text/*/abilities/signature/*.yaml
  - test/battle/abilities/signature/**
  - docs/balance/signatures.md
shared:
  - docs/teams.md
  - .changeset/**
provides: []
depends_on:
  - on: rebalance-bounds
    kind: hard
    why: Needs the bands
  - on: rebalance-move-audit
    kind: hard
    why: Needs the audit list
---

# Rework the outliers

## Goal

Rework one batch of four signatures: the worst outliers from the first run (outside their tier's band) and the families the move audit flagged, worst first. Each is proposed to the maintainer with 3 or 4 options, built once approved, re-measured and written back to the table. This node is batch 1; later batches are copies of it.

## Context

- Source: [rebalance.md](../../../../strategy/rebalance.md), "What every rework batch does" (the seven steps) and "Decided" (a weak family's signature is raised too; every question offers at least one concept that fires a move; a rework keeps the family's theme and shared frame).
- Inputs: `docs/balance/signatures.md` and `docs/balance/bands.md` ([rebalance-first-run](../rebalance-first-run/brief.md), [rebalance-bounds](../rebalance-bounds/brief.md)), and `docs/balance/move-audit.md` ([rebalance-move-audit](../rebalance-move-audit/brief.md)). Read their outcomes first.
- Skills: `signature-abilities` (the concept is the maintainer's, a rework keeps the frame), `registry-descriptions`, `ts-style`, `turn-durations`, and `data-yaml`. A description changes in en, ja and es (`src/data/text/<locale>/abilities/signature/`).
- How many batches there are is unknown until the bounds are set. When the bounds are decided, the orchestrator adds `rebalance-rework-2`, `-3` and so on from this brief, each depending on the one before; this brief does not pre-create them.

## Steps

- [ ] Pick the four: the largest distance from the band, with move-audit families next. Skip one whose frame members are not all in the batch (rework a frame together).
- [ ] For each, write the proposal into `nodes/rebalance-reworks/proposal.md`: its measured lift, its frame, and 3 or 4 reworks (a number retune or a new mechanic), at least one firing a move. Stop for the maintainer's choice (the gate).
- [ ] Build the approved reworks: implementation, YAML grant, description in three locales, a test against real engine state (a cast move needs the clock advanced).
- [ ] Re-measure the four with the simulator and write the new rows into `docs/balance/signatures.md`; each must be inside its band or the outcome says why not.
- [ ] Re-check the rows of `docs/teams.md` that lean on a reworked signature. Add a `patch` changeset, one line per signature.

## Acceptance

- [ ] `pnpm exec vitest run test/battle/abilities/signature test/scripts/balance` passes.
- [ ] The four re-measured rows are in `docs/balance/signatures.md` and sit inside their band (or are explained).
- [ ] Each reworked signature has its en, ja and es description updated.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: blast radius medium (signatures are granted to live pokemon; ids stay, behaviour changes), verifiability medium (the band is the check), context high (the signature files and the tables). The batch size of four is what keeps it L.

## Notes for the worker

- Ability ids are append-only and stored on catches: rework behaviour, never renumber or remove an id.
- One family at a time in the simulator, no `pnpm test` beside it.
- Mainline abilities and items are not touched; one that breaks a signature's numbers is raised as a separate question.
