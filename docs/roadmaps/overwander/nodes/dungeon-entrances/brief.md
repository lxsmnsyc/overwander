---
id: dungeon-entrances
title: Dungeon entrances on the ground
status: done
spent: 725000
priority: should
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/entrances.test.ts test/overworld/generation-fingerprint.test.ts
owns:
  - src/overworld/dungeon/entrances.ts
  - test/overworld/dungeon/entrances*
shared:
  - src/data/ids/landmarks.ts
  - src/data/overworld/landmark.ts
  - src/data/overworld/landmark-sprite.ts
  - src/overworld/chunk.ts
  - src/data/text/*/landmarks.yaml
reserves: []
provides: []
depends_on:
  - on: dungeon-runs
    kind: contract
    via: dungeon-run
  - on: dungeon-gate-model
    kind: hard
    why: `Landmark.DungeonGate` is drawn as the shared gate model and each kind that gets a gate registers its style in the model's registry; the registry and the model are code in that node, not a frozen contract
---

# Dungeon entrances on the ground

## Goal

`dungeonAt(chunk, cell)`: which dungeon, if any, stands on a landmark cell, and the one new landmark, `Landmark.DungeonGate`, drawn as the shared gate model from [dungeon-gate-model](../dungeon-gate-model/brief.md), that kinds without a landmark of their own (lairs, the Endless Stair, the Companion Trail) are placed on through a named draw. The fingerprint test must not move. Placement lives apart from the kinds so each kind only registers a resolver.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), the kinds table ("Replaces"), and the "Decided" note on the frozen generation. Contract: [dungeon-run](../../contracts/dungeon-run.md) (`dungeonAt`, `registerDungeonEntrance`).
- Where landmarks come from: `getLandmarkCells` in [src/overworld/chunk.ts](../../../../../src/overworld/chunk.ts) rolls a weighted pool from `world.draws(`${seed}landmarks`)`, keeps a ring of free cells around each, and lays town lots first. Changing the pool or its weights moves the live world: do not.
- What already stands where the kinds go: the town charters one `EliteFour` and one `Champion` lot in every town ([town.ts](../../../../../src/overworld/town.ts)), `FrontierBrain`, `TeamRocket` (Boss rank, `getRocketRank`) and `LegendaryLair` are rolled landmarks. These need no new cell: their kind registers a resolver on the existing landmark.
- Only `DungeonGate` is new, and it is not in `LANDMARKS` (the weighted pool). It is placed after the landmarks by `world.draws(`${chunk.seed}dungeon-gates`)`, in a free ring cell of the anchor a kind names (a lair's cell, or a free cell for the Stair and the Trail).
- Art: every entrance is the one gate model on one tile (a flat sprite cannot turn with the board camera, see [dungeons.md](../../../../strategy/dungeons.md), "Entrances share one gate model"). The existing landmarks that become entrances (`EliteFour`, `Champion`, `TeamRocket`, `LegendaryLair`, `FrontierBrain`) are drawn as the model too once their kind registers a style; `landmark-sprite.ts` asks the style registry instead of holding a sprite.
- Skills: `world-generation` (read it whole), `terraces` (a gate stands on a flat cell), `data-yaml` (landmark names in en, ja, es), `family-ids` is not needed.

## Steps

- [ ] `Landmark.DungeonGate` appended to the enum with its text in the three locales. Its art is the gate model: `landmark-sprite.ts` and the board draw it through the model's style registry, so there is no sprite to add.
- [ ] The resolver registry and `dungeonAt`, memoised per chunk as `caveMouthCellIn` is.
- [ ] `placeGate(world, chunk, label, anchor?)`: picks a free cell through its own named draws (`gate-cell`, `gate-kind`), never reading the `landmarks` stream again.
- [ ] A generation test: with no resolver registered, `getLandmarkCells` for 2000 chunks equals its value on `main` (compare against a stored digest in the test), and the fingerprint test passes unchanged.
- [ ] `getLandmarkCells` returns the gate cells in the same map, so the board, standings and `interact.ts` see them like any landmark.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/generation-fingerprint.test.ts test/overworld/dungeon/entrances.test.ts` passes: no gate with zero resolvers, a test resolver places gates deterministically and never on a taken or ring cell, the second generation places the same.
- [ ] `grep -n "dungeon-gates" src/overworld` shows the draw name, and no existing draw name changed.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: blast radius medium-high (`chunk.ts`, the landmark enum and the frozen generation), uncertainty medium (placing after the pool on the first generation without moving it). Size small.

## Notes for the worker

- The first generation reads a stream in call order and ignores names. Use a separate key, `${chunk.seed}dungeon-gates`, so it is its own stream; check in the test that the `landmarks` stream's output is identical.
- Never edit `LANDMARK_WEIGHTS`, `SINGLETON_LANDMARKS` or the town charter.
- Append-only: the new landmark takes the next enum number.
- A `DungeonGate` landmark with no resolver must never be placed (nothing to draw is an empty cell, as the ApricornTree note warns).
