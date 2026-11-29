---
id: dungeon-hideouts
title: Syndicate hideouts
status: done
spent: 460724
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/hideout && pnpm test:db test/db/dungeon-hideout
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/hideout.ts
  - src/data/overworld/dungeon-hideout.ts
  - src/server/dungeon-hideout.ts
  - test/overworld/dungeon/hideout/**
  - test/db/dungeon-hideout*
shared:
  - src/server/stops.ts
  - src/overworld/chunk-snapshot.ts
  - src/data/text/*/dungeon.yaml
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
  - on: dungeon-board
    kind: hard
    why: The first kind with puzzle floors: its acceptance is a played hideout
  - on: dungeon-gimmicks-links
    kind: hard
    why: Conveyors, spinners, warp pads and barrier switches (barriers moved here from the removed gate node)
  - on: dungeon-gimmicks-blocks
    kind: hard
    why: Locked doors, keys and field-move blocks
  - on: dungeon-elite-four
    kind: hard
    why: Edits the same stops.ts branches after the first kind has moved its own
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# Syndicate hideouts

## Goal

The syndicate boss's rare roll on its stop becomes a hideout: 3 to 5 floors, each with one puzzle theme, grunts in the rooms, an executive at the stairs and the boss at the end. The stop keeps its grunts. The boss pays what a syndicate stop pays today, plus the boss's mark on the first clear.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), kinds table, "Puzzles" (Hideout themes), "Prizes" and "Gold", batch 10.
- Placement: the entrance is the existing `TeamRocket` landmark whose rank is `Boss` (`getRocketRank` in [chunk-snapshot.ts](../../../../../src/overworld/chunk-snapshot.ts)). It is rolled from the stop's own seed today; this node swaps what that cell does, with no new cell and no new draw. If the maintainer wants hideouts on their own cells, that goes through a `GateSite` from the kind file's gate plan (`registerDungeonGate`, dungeon-run v5) under a named draw and the fingerprint test.
- What to reuse: grunt, executive and boss parties from [stop/index.ts](../../../../../src/overworld/stop/index.ts) (`createStopParty`), `SYNDICATE_BOSS_HONORS`, `EXECUTIVE_HONORS`, `getSyndicate()` for which of three teams keeps the biome, the purses in [gold.ts](../../../../../src/overworld/stop/gold.ts).
- Art: `dark-cobbles` and `ring-cliff` recoloured slate; a hideout's corridors run straight (the floor generator's `style: straight`).
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md), [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Skills: `world-generation`, `data-yaml`, `action-forms`, `server-function-validation`, `ts-style`.

## Steps

- [x] `registerDungeonKind(Hideout, ...)` and `registerDungeonEntrance` on the boss cell, with the syndicate's rosters per tier and the theme list (conveyors, spinners, pads, barriers, locked doors).
- [x] The stop at the boss cell keeps only its grunts: what `enterStop` stages there changes, and stored `rocket_stops` rows for the old boss stay readable.
- [x] `onCleared` pays the boss gold and the boss's mark once.
- [x] Wire the recoloured slate art.

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/hideout` covers the floors-per-run range, the three syndicates' rosters, the theme per floor, and `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts` passes.
- [x] `pnpm test:db test/db/dungeon-hideout` covers: gold per grunt and executive once, the boss mark once, a lost fight failing the run, a second clear refused in the window.
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: coupling high (six dependencies), blast radius medium (`stops.ts`), size medium.

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- "Rare roll" means the boss cell today; check `getRocketRank` for what rolls it before you decide whether a hideout is rarer than the boss was.
