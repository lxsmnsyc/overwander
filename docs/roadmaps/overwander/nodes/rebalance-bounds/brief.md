---
id: rebalance-bounds
title: Set the signature bands
status: todo
priority: could
type: spike
outline: false
milestone: later
size: S
spike: true
gate: true
verify: pnpm exec vitest run test/scripts/balance/bands.test.ts
owns:
  - docs/balance/bands.md
  - scripts/balance/bands.ts
  - test/scripts/balance/bands.test.ts
shared: []
provides: []
depends_on:
  - on: rebalance-first-run
    kind: hard
    why: Bands are read off the measured table
---

# Set the signature bands

## Goal

The maintainer decides, tier by tier, the band of lift a signature should land in. The worker prepares the decision from the measured table, records the answer in `docs/balance/bands.md`, and writes it as data the reworks node and the simulator's re-measure can check against.

## Context

- Source: [rebalance.md](../../../../strategy/rebalance.md), "The order" batch 4 and "Still to decide".
- Input: `docs/balance/signatures.md` from [rebalance-first-run](../rebalance-first-run/brief.md): each tier's ranked rows, mean and spread.
- The decision is the maintainer's (GOAL.md, Gates). The worker proposes and does not choose.

## Steps

- [ ] From the table, for each of the four tiers: the distribution (quartiles, the 10th and 90th percentile, the outliers) and how many signatures fall below, inside and above three candidate bands (for example the mean plus or minus one, one and a half, two spreads).
- [ ] Put those candidates to the maintainer as one question per tier with the counts, and a recommendation per tier. How many signatures each choice sends to rework is the number that matters.
- [ ] Record the chosen band and its lower and upper edges in `docs/balance/bands.md`.
- [ ] `scripts/balance/bands.ts` exports the four bands, and one function that says whether a lift is below, inside or above its tier's band. `bands.test.ts` covers it and checks every tier has a band with a lower edge under its upper edge.

## Acceptance

- [ ] `pnpm exec vitest run test/scripts/balance/bands.test.ts` passes.
- [ ] `docs/balance/bands.md` lists the four bands with the signature count each leaves outside (below and above).
- [ ] The maintainer has approved each band (the gate).

## Sizing

S: a decision plus one small data file. It stays a separate node because the maintainer's answer gates the reworks.

## Notes for the worker

- Do not edit a signature or the table. If the lift of a tier is too noisy to set a band, say so and ask for a larger sample from first-run rather than guessing.
- Frames are read side by side: report their members' spread apart from the tier's.
