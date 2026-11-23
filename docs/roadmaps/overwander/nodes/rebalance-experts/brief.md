---
id: rebalance-experts
title: Expert buffs
status: todo
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/data/experts.test.ts test/overworld/world/world-trainers.test.ts
owns:
  - src/overworld/stop/levels.ts
  - src/overworld/stop/outfits.ts
  - src/overworld/stop/index.ts
  - src/overworld/builds/**
  - test/data/experts.test.ts
  - test/overworld/world/world-trainers.test.ts
shared:
  - src/game/overworld/challengers.ts
  - src/components/demo/teaser/staging.ts
provides: []
depends_on: []
---

# Expert buffs

## Goal

Raise the league and the syndicates to the table in [rebalance.md](../../../../strategy/rebalance.md) ("Expert buffs"): new level bands (gym 60 to 90, Elite Four and executives 100, champions and bosses 100), and a per-rank count of moves, held items and abilities (Elite Four 6, 2, 2; champions 7, 3, 3; legends 8, 4, 4; gym leaders stay 4, 1, 1; Frontier Brains stay 100 with 4, 2, 2). The builds fill the larger counts instead of a hard-coded four moves.

## Context

- Nothing of this is built (checked at `deb76973a`). Bands are the `*_PARTY_LEVELS` constants in [stop/levels.ts](../../../../../src/overworld/stop/levels.ts) (lines 26 to 56); executives and the syndicate boss reuse the Elite and Champion bands, so they move with them. Counts are `StopOutfit` fields `abilities` and `items` in [stop/outfits.ts](../../../../../src/overworld/stop/outfits.ts); there is no `moves` field yet.
- The four is `BEST_MOVE_COUNT` in [builds/best-moves.ts](../../../../../src/overworld/builds/best-moves.ts) (line 40), read in the quiet-slot rule (line 998) and the pick loop (lines 1014 to 1091). `getBestParty` and `getBestBuild` ([best-build.ts](../../../../../src/overworld/builds/best-build.ts) lines 805 to 890) take `abilityCount` only. `getExpertHeldItems` ([held-items.ts](../../../../../src/overworld/builds/held-items.ts) line 474) already takes a count.
- The party is built in `createStopSnapshot` and `createStopParty` ([stop/index.ts](../../../../../src/overworld/stop/index.ts) lines 85 to 190). A stop snapshot's `slots` set room for items and abilities only; room for moves needs `withSlots(..., Slots.Move, n)` ([slots.ts](../../../../../src/data/constants/slots.ts), moves 4 to 8). Fights against the world already use `UNLIMITED_BATTLE_LIMITS` ([battle-limits.ts](../../../../../src/data/constants/battle-limits.ts)), so the larger sets are allowed in battle.
- The current tests: `BEST_MOVE_COUNT` in [test/data/experts.test.ts](../../../../../test/data/experts.test.ts) (lines 755, 775) and the outfit and band assertions in [world-trainers.test.ts](../../../../../test/overworld/world/world-trainers.test.ts) (lines 580 to 600 and the `*_PARTY_LEVELS` checks).
- Skills: `ts-style`, `world-generation` (only to confirm levels are not placement), `registry-descriptions` not needed.

## Steps

- [ ] Bands: gym `[60, 90]`, Elite Four `[100, 100]`, Champion `[100, 100]`. Check the lineup text in `challengers.ts` (`levels 45-65` style, line 93) reads a one-level band sensibly (legends already use `[100, 100]`).
- [ ] `StopOutfit` gains `moves`; every outfit states its count (plain 4, gym 4, ace 4, elite 6, champion 7, legend 8, Frontier 4, executive and boss follow elite and champion). Items and abilities per the table.
- [ ] The move picker takes the count from the outfit instead of `BEST_MOVE_COUNT`; its quiet-slot and coverage rules scale with it. Keep `BEST_MOVE_COUNT` as the default for callers without an outfit. Thread the count through `getBestBuild`, `getBestParty` and `createStopParty`.
- [ ] Widen the stop snapshot's move slots to the count, and cap every count at the catch caps (8 moves, 8 items, 4 abilities). A species with a smaller pool fields what it has.
- [ ] Update the tests to the new table and add one per rank asserting counts, bands and that no two moves repeat.

## Acceptance

- [ ] `pnpm exec vitest run test/data/experts.test.ts test/overworld/world/world-trainers.test.ts` passes, and covers the level band, the move, item and ability counts and the cap for every rank in the table.
- [ ] A built Elite Four member carries 6 distinct moves, a champion 7 and a legend 8 (asserted for one real species per rank).
- [ ] `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts` still passes: nothing placed on the ground changed.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: uncertainty low (a decided table on an existing builder), coupling low, blast radius medium (the move picker's scoring and the stop snapshot are shared with every built party), size medium (about 6 files).

## Notes for the worker

- The role, quiet-slot and coverage rules were tuned for four moves. Read the picker once end to end before scaling it, and check a 7 or 8 move set does not fill with near duplicates (the `taken` map in `getBestParty` already penalises repeats across the party).
- Rocket grunts and duelling trainers keep `PLAIN_OUTFIT` and `TYPE_TRAINER_LEVELS`. Only the ranks in the table change.
- Stored battles replay from their own record and limits, so a stored fight is not affected by new counts.
- `docs/teams.md` rows that name a gym or league party may now be stale; list them in the outcome, do not rewrite them (the reworks node re-checks teams).
