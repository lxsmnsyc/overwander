---
id: dungeon-standings
title: Dungeon standings and release
status: active
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
verify: pnpm exec vitest run test/auth/landmark-standings test/overworld/dungeon/prizes && pnpm test:db test/db/dungeon-standings
exclusive: [db-container]
owns:
  - src/data/overworld/dungeon-prizes.ts
  - src/server/dungeon-standings.ts
  - test/overworld/dungeon/prizes*
  - test/db/dungeon-standings*
shared:
  - src/server/landmark-standings.ts
  - src/auth/landmark-standings.ts
  - src/data/text/*/dungeon.yaml
  - docs/strategy/dungeons.md
provides: []
depends_on:
  - on: dungeon-runs
    kind: contract
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
  - on: dungeon-elite-four
    kind: hard
    why: The cleared mark reads the first kind's lots; later kinds only register, so this node closes the plan after the first kind ships
---

# Dungeon standings and release

## Goal

A dungeon entrance shows as cleared on the board for the window, like a cleared raid. The prize items the plan left open are picked and written in one table. A release page tells players what each kind pays, and the plan in `docs/strategy/dungeons.md` is deleted once its last node merges.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), batch 12 and "Still to decide" (the items hordes leave).
- Each kind pays its own rewards inside its own node (the Prizes table is per kind), so this node is not where rewards are written. It owns the one table of prize items, the standings read and the release text.
- Standings: `LandmarkStandings` has `cleared`, `beaten`, `seats`, `visited` and `taken` ([src/auth/landmark-standings.ts](../../../../../src/auth/landmark-standings.ts), server read in [src/server/landmark-standings.ts](../../../../../src/server/landmark-standings.ts)). Add the run's `cleared` status for this player's window beside the raid lairs, in the same read, with `ID_BATCH`-style checked ids ([server-reads](../../../../../.claude/skills/server-reads/SKILL.md)).
- The gold ledger: every dungeon purse goes through `grantGold` with `dungeon-reward` or `stair-milestone`; check the ledger shows both after a run (the debate's open risk).
- Skills: `server-reads`, `server-function-validation`, `batched-queries`, `plain-writing`, `ts-style`.

## Steps

- [ ] Pick, with the maintainer's answer, the lairs' horde items, and write them as one table in `src/data/overworld/dungeon-prizes.ts` that the kind nodes import (they carry a local constant until this lands).
- [ ] The standings read: cleared dungeons by entrance cell for the window, and the board draws them as the raids do.
- [ ] A ledger check test: one run per kind through the fake kind pays with the two reasons and nothing else.
- [ ] The release text (changeset and the release page copy), then delete the plan once every dungeon node is merged.

## Acceptance

- [ ] `pnpm test:db test/db/dungeon-standings` covers: a cleared run marks only its own entrance, only for the cleared window, only for the player who cleared it; a failed run does not.
- [ ] `pnpm exec vitest run test/overworld/dungeon/prizes` covers the table: every item id exists, every kind has a row.
- [ ] A fight that pays a mark or a title says so: `DungeonFightResult` carries the award, and the run screen toasts it as the old single fights did (left out by dungeon-elite-four, which pays League marks and titles with no toast).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: uncertainty low, coupling medium, blast radius medium (the standings read is shared), size small.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- Do not decide the prize items yourself: ask the maintainer. Victory Road gives no item (settled 2026-11-27). Proposed default: lair hordes leave a stack of 1 to 3 of Max Revive, PP Max or a Heart Scale per floor, rarer deeper.
- Delete the plan file only after the last dungeon node has merged, and update `GOAL.md` through the orchestrator.
