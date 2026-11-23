---
id: dungeon-gimmicks-blocks
title: Field-move blocks, keys and ledges
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/doors
owns:
  - src/overworld/dungeon/doors/**
  - src/canvas/dungeon/painters/doors.ts
  - test/overworld/dungeon/doors/**
shared:
  - src/overworld/dungeon/floor.ts
  - src/overworld/field-moves.ts
provides: []
depends_on:
  - on: dungeon-floors
    kind: contract
    via: dungeon-floor
  - on: dungeon-board
    kind: hard
    why: Registers painters in the board's registry and is checked by walking on the board
---

# Field-move blocks, keys and ledges

## Goal

The doors that are not puzzle rooms: Cut, Rock Smash and Surf blocks on side branches, keys and locked doors on one floor, and one-way ledges. Used by hideouts (locked doors) and Victory Road (ledges). The main path never needs a field move.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" ("Nothing locks a player in") and batch 8. Contract: [dungeon-floor](../../contracts/dungeon-floor.md) (`FloorDoor`, `FloorTile.Ledge`, `Door`, `Block`).
- Cut and Rock Smash are not field moves in this game: `FIELD_MOVES` in [field-moves.ts](../../../../../src/overworld/field-moves.ts) holds only Surf, Fly, Dig and Teleport, and `canUseFieldMove` is a learnable check. This node adds the two moves and a `canClearBlock(party, move)` over the run's locked party using the same learnable rule. A block opens for good in the run for the player's side.
- Skills: `ts-style`, `app-logic`, `plain-writing`.

## Steps

- [ ] `canClearBlock` and the block move list, with tests for a party that can and cannot.
- [ ] Doors: a key lying on a floor branch, a locked door spending it for good, ledges crossed one way, each as a pure rule the walker applies.
- [ ] Painters for blocks, doors and ledges (in code).
- [ ] The floor generator places block doors only on side branches and keys and doors on one floor (a check that fails a floor otherwise).

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/doors` passes: 500 seeds per depth never put a block or a locked door on the main path, every key is reachable before its door, a ledge is never the only way back, a party with no Cut learner still finishes every floor.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: blast radius medium (`floor.ts` is the generator's, and the field-move list is shared), size medium.

## Notes for the worker

- Ask the maintainer's default if unsure: a block opens when a party member can learn the move, as the field moves do today, not only when it knows it.
- `floor.ts` is dungeon-floors'. Add doors through its exported hooks; if none exist, write `contracts/dungeon-floor.change-request.md` and adapt locally.
