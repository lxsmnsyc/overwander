---
id: dungeon-lairs
title: Explorable legendary lairs
status: done
spent: 898858
priority: could
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon/lair && pnpm test:db test/db/dungeon-lair
exclusive: [db-container]
owns:
  - src/overworld/dungeon/kinds/lair.ts
  - src/data/overworld/dungeon-lair.ts
  - src/server/dungeon-lair.ts
  - test/overworld/dungeon/lair/**
  - test/db/dungeon-lair*
shared:
  - src/server/raids/reward.ts
  - src/server/raids/spoils.ts
  - src/data/ids/abilities.ts
  - src/battle/abilities/special/index.ts
  - src/data/text/*/dungeon.yaml
  - src/overworld/chunk-snapshot.ts
  - src/overworld/dungeon/entrances.ts
  - src/overworld/dungeon/kinds/**
provides: []
depends_on:
  - on: dungeon-gate-states
    kind: hard
    why: A kind ships only once its gate shows cleared and locked, never a beam on a cleared gate
  - on: dungeon-board
    kind: hard
    why: The first kind drawn as a cave floor and played on the board
  - on: dungeon-gimmicks-floor
    kind: hard
    why: The lair rooms: ice, cracked and dark floors (boulders moved to the Victory Road rooms)
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# Explorable legendary lairs

## Goal

Beside each legendary lair stands a gate to a lair of 3 to 7 floors. Rooms hold wild guardian hordes of up to 6 of the biome's species, not catchable and stronger each floor, and the last room is the same legendary as the lair beside it, which cannot flee. Catching it gives a 16 times shiny boost and 3 perfect IVs. Each floor's hordes leave items. Today's single-fight lair stays.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), kinds table, "Puzzles" (Legendary lair themes: ice, cracked, dark), "Prizes" and "Gold", batch 11.
- Placement: a `DungeonGate` in a free cell beside the `LegendaryLair` cell, placed through a `GateSite` from the kind file's gate plan (`registerDungeonGate`, dungeon-run v5) under a named draw. The lair's roll is `getLegendaryLairs()` in [chunk-snapshot.ts](../../../../../src/overworld/chunk-snapshot.ts) (a `RaidRoll`): the legendary at the end is that roll's species in that window.
- Reuse: raid catches, [src/server/raids/reward.ts](../../../../../src/server/raids/reward.ts) with `RAID_SHINY_BOOST` (8 times today: pass 16), the perfect IVs a raid boss already has, and horde fights as raid-style multi-foe fights from [raid/battle.ts](../../../../../src/overworld/raid/battle.ts). Spawn pools and species rules: the `spawn-surfaces` skill.
- Art: a lair floor is the cave exactly as the cave layer draws it ([cave.ts](../../../../../src/overworld/cave.ts)); the lair's corridors wander like a cave's (`style: wander`).
- Hordes drop items from one constant table in `dungeon-lair.ts` (the maintainer left the pick to the planner, 2026-11-29): Heart Scale on every floor, PP Max from floor 3, Max Revive from floor 5, each rarer than the one before it. `Items.HeartScale`, `Items.PPMax` and `Items.MaxRevive` already exist.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md), [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Skills: `world-generation`, `spawn-surfaces`, `species-forms`, `data-yaml`, `server-function-validation`, `ts-style`.

## Steps

- [x] `registerDungeonKind(Lair, ...)` and `registerDungeonEntrance`: the gate's lair anchor, the horde rosters (species of the biome, level rising per floor, up to 6, not catchable).
- [x] The guardian ability (decided by the maintainer on 2026-11-27): the legendary carries a weaker Boss, tuned for one player rather than a raid lobby. A new special ability appended after `Shadow` in `src/data/ids/abilities.ts`, written beside `Boss` in `src/battle/abilities/special/index.ts`, with a registry description. Keep what makes it a boss: immune to forced switch-outs, trapping, Perish Song and the moves that swap abilities or stages, and it sheds statuses and stages at each phase. Drop what assumes a lobby: single-target moves stay single-target, no doubled stats, and the HP scale is a small multiple rather than `BOSS_HEALTH_SCALE` (110). Starting point: 3 times the HP and 2 phases. A plain 3 times is likely too little (one strong super-effective hit could take it from full), so tune it, with a damage cap per hit if the HP scale alone cannot do it, so a party at the lair's level, already worn by the floors, wins most first attempts. State the final numbers in the outcome.
- [x] The final fight: the lair's legendary at `RAID_BOSS_LEVEL` with perfect IVs and max EVs, carrying the guardian ability, flee disabled, then a catch with the 16 times boost and 3 perfect IVs, paid once per window.
- [x] Horde item drops through `grantItem`, once per floor and window.
- [x] Gold: hordes 10k to 25k in rooms, 25k to 60k on the stairs, 80k for the legendary.
- [x] Keep spawns off the gate shade (from dungeon-entrances' review): `ChunkSnapshot.getClosedCells` closes `getGateShade(cell)` for each placed `DungeonGate`, so nothing spawns under the emblem. This is the first node to call `registerDungeonGate`; if the Endless Stair or the Summit lands first, it takes this step.
- [x] Load kind registrations the shared way (dungeon-run v5): `entrances.ts` reads the kind files in `src/overworld/dungeon/kinds/` by the same eager glob as `run-floor.ts`, and each file's factory may return its gate plan and resolver beside its floor; `placeDungeonGates` runs the factories on its first call, then seals. A kind never registers from a lazily imported module. The first kind node to land builds this loader.

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/lair` covers 3 to 7 floors, horde size at most 6 and rising levels, the themes per floor, and the gate's cell being free and deterministic.
- [x] A battle test: no single hit from a party at the lair's level (the strongest super-effective STAB move, a critical hit, from max Attack or Special Attack) takes the guarded legendary from full HP to fainted, and a fair fight against it lasts several turns.
- [x] `pnpm test:db test/db/dungeon-lair` covers: the legendary cannot flee and carries the guardian ability, not `Boss`, the catch has 3 perfect IVs and the 16 times boost, hordes pay once per window, a raid on the lair beside the gate is unaffected.
- [x] `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts` passes.
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (a catch at the end of a run is new: raids end with a catch but not a locked party), blast radius medium (raid reward code), coupling high (5 deps).

## Notes for the worker

- Never touch the `db` service on port 54322. `pnpm test:db` is exclusive.
- The raid's own legendary and the lair's are the same species in the same window: they must not both be catchable from one window's roll by one player more than the rules allow (a lair catch counts like a raid catch for that window; confirm with the raid rules in `raids/lobby.ts` and say what you chose).
