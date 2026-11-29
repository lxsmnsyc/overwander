---
id: dungeon-gimmicks-blocks
title: Hideout rooms, field-move blocks, keys and locked doors
status: done
spent: 235418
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

# Hideout rooms, field-move blocks, keys and locked doors

## Goal

The doors that are not puzzle rooms: Cut, Rock Smash and Surf blocks on side branches, and keys and locked doors on one floor. Used by hideouts only (decided 2026-11-23: puzzle nodes are grouped by the dungeon that uses them; ledges moved to the Victory Road rooms in [dungeon-gimmicks](../dungeon-gimmicks/brief.md)). The main path never needs a field move.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" ("Nothing locks a player in") and batch 8. Contract: [dungeon-floor](../../contracts/dungeon-floor.md) (`FloorDoor`, `Door`, `Block`).
- Cut and Rock Smash are not field moves in this game: `FIELD_MOVES` in [field-moves.ts](../../../../../src/overworld/field-moves.ts) holds only Surf, Fly, Dig and Teleport, and `canUseFieldMove` is a learnable check. This node adds the two moves and a `canClearBlock(party, move)` over the run's locked party using the same learnable rule. A block opens for good in the run for the player's side.
- Skills: `ts-style`, `app-logic`, `plain-writing`.

## Steps

- [x] `canClearBlock` and the block move list, with tests for a party that can and cannot.
- [x] Doors: a key lying on a floor branch and a locked door spending it for good, each as a pure rule the walker applies.
- [x] Painters for blocks and doors (in code).
- [x] The floor generator places block doors only on side branches and keys and doors on one floor (a check that fails a floor otherwise).

## Acceptance

- [x] `pnpm exec vitest run test/overworld/dungeon/doors` passes: 500 seeds per depth never put a block or a locked door on the main path, every key is reachable before its door, a party with no Cut learner still finishes every floor.
- [x] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: blast radius medium (`floor.ts` is the generator's, and the field-move list is shared), size medium.

## Notes for the worker

- Ask the maintainer's default if unsure: a block opens when a party member can learn the move, as the field moves do today, not only when it knows it.
- Wire it into play: `src/components/overworld/dungeon/run.ts` passes `fieldMoves: () => NO_FIELD_MOVES`, a stub. Read the run's party (as `readPartySight` in `src/components/overworld/dungeon/party.ts` does) so a block really opens for a party that can learn the move (added 2026-11-29, after the floor puzzles shipped with a gap of this kind).
- `test/canvas/dungeon/draw.test.ts` uses a raw tile value for its unpainted-tile case, so painting `Block` and `Door` does not break it.
- `floor.ts` is dungeon-floors'. Add doors through its exported hooks; if none exist, write `contracts/dungeon-floor.change-request.md` and adapt locally.
