---
id: rebalance-move-audit
title: Audit hand-written signature effects
status: todo
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/scripts/balance/audit.test.ts
owns:
  - scripts/balance/audit.ts
  - test/scripts/balance/audit.test.ts
  - docs/balance/move-audit.md
shared: []
provides: []
depends_on:
  - on: rebalance-simulator
    kind: contract
    via: balance-table
---

# Audit hand-written signature effects

## Goal

List every signature that writes by hand an effect a move already has (a status, a stat change, weather, a terrain, a screen, a heal, a trap), with the move it would fire through `unit.triggerMove`. The list is the second input of the reworks node, beside the outliers.

## Context

- Source: [rebalance.md](../../../../strategy/rebalance.md), "Where things stand" and "The order" batch 3. The rule: a signature that wants weather, a screen, a trap, a heal, a hazard or a status reaches for the move (`signature-abilities` skill, "Where a move already does the thing, cast it").
- About 18,000 lines across `src/battle/abilities/signature/gen-1` to `gen-9` (2,600 to 2,900 lines for the largest) and 2,500 in `signature/__create/`. About 67 `triggerMove` calls in 32 files exist already; those families are already done and are listed as such, not audited again.
- The effects go through a few primitives: `addStatus`, `addStage`, `heal`, `setWeather`, `setTerrain` on `Unit` ([src/battle/unit.ts](../../../../../src/battle/unit.ts) lines 936, 1027, 1062, 1389, 1508) and `addStatus` on `Team` ([team.ts](../../../../../src/battle/team.ts) line 46). Counts in the signature files at `deb76973a`: 58 `addStage`, 42 `heal`, 21 `addStatus`, 1 `setWeather`. A scan for these gives the candidate list so the worker reads only the candidates, not 18,000 lines.
- Output sits beside the first-run table, not in it: first-run owns `docs/balance/signatures.md` and the two nodes are unordered. Key rows by the same family and signature columns as the `balance-table` contract ([contracts/balance-table.md](../../contracts/balance-table.md)); the reworks node reads both files.

## Steps

- [ ] `scripts/balance/audit.ts`: scan every signature implementation for the primitives above and write a candidate list (file, ability, primitive, line). Cover the factories in `__create/` so a frame's members are listed once, with the frame named.
- [ ] Read each candidate. Keep it when a registered move produces the same effect (name the move and the target it would take); drop it when the effect is conditional on something no move expresses (a counter, a threshold, a share of a hit).
- [ ] Write `docs/balance/move-audit.md`: one table per generation (family, signature, hand-written effect, move it would fire, confidence). Families that already fire a move are listed in one line each at the end.
- [ ] `audit.test.ts` runs the scan on a small fixture and on the real tree, and asserts every candidate in the document came from the scan and every `triggerMove` call is accounted for.

## Acceptance

- [ ] `pnpm exec vitest run test/scripts/balance/audit.test.ts` passes.
- [ ] `docs/balance/move-audit.md` has a row or an explicit "not a move effect" line for every candidate the scan finds, and the count of families audited, flagged and already firing a move.
- [ ] No file under `src/` changed.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test scripts` (read the exit code).

## Sizing

L: context load is high (about 20,000 lines of signatures, cut down by the scan), uncertainty medium (whether a move "already does" an effect is a judgement), everything else low. Not split: the scan is what keeps it one session, and the generations share their frames.

## Notes for the worker

- Read-only on the engine. This node writes a list and changes no signature.
- The scan may be a plain text pass (no AST dependency needed); keep it deterministic so the document can be regenerated.
- A move's own numbers apply when it is fired, so note where the move differs from the hand-written numbers (a heal of 1/16 against Recover's half); the reworks node decides if that is acceptable.
- Move-firing is a Johto and Galar habit (14 and 17 of the `triggerMove` calls); Hoenn has 1 and Kalos 2, so expect most candidates there.
