---
id: dungeon-walking
title: Walking a floor, rules and store
status: done
spent: 653000
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/game/dungeon
owns:
  - src/game/dungeon/**
  - src/auth/dungeon-walk.ts
  - test/game/dungeon/**
shared:
  - src/game/overworld/interact.ts
  - src/game/overworld/walk.ts
  - src/game/session/types.ts
provides: []
depends_on:
  - on: dungeon-runs
    kind: contract
    via: dungeon-run
  - on: dungeon-floors
    kind: contract
    via: dungeon-floor
  - on: dungeon-fights
    kind: behavior
    via: dungeon-run
  - on: dungeon-entrances
    kind: behavior
    via: dungeon-run
---

# Walking a floor, rules and store

## Goal

The game logic of being inside a dungeon, with no drawing: a store that holds the open run, the current floor and the player's cell on it, steps that go through `canStep` rules and the puzzle registry's `step`, stairs, line-of-sight triggers that engage a trainer, walking into a horde, a stash claim, and leaving. dungeon-board draws it.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Decided" (Floors are walked on the board; Trainers engage by line of sight) and batch 3. PR #141's `src/overworld/dungeon/tread.ts` and `walk.ts` are a reference for ideas only.
- Contracts: [dungeon-run](../../contracts/dungeon-run.md), [dungeon-floor](../../contracts/dungeon-floor.md), [dungeon-puzzle](../../contracts/dungeon-puzzle.md). Build against `fixture-floors.ts` and the fake runs until those nodes land.
- The pattern: `src/game` holds plain-TypeScript stores and may not import Solid or a component (`app-logic` skill; `createStore` in [src/game/store.ts](../../../../../src/game/store.ts)). The surface walker is [src/game/overworld/walk.ts](../../../../../src/game/overworld/walk.ts) and its interactions are [interact.ts](../../../../../src/game/overworld/interact.ts). Caves are a second `Depth` of the same world ([cave.ts](../../../../../src/overworld/cave.ts)); a floor is not derived from the world, so it is not a `Depth`: it is a layer the store switches the board to, with the player's world position left at the entrance.
- Skills: `app-logic`, `action-forms` (the engage prompt is a form), `server-function-validation`, `server-function-order`, `ts-style`.

## Steps

- [ ] `src/game/dungeon/store.ts`: `createDungeonStore` (run, floor, cell, facing, puzzle state per room, beaten foes, claimed stashes), exposed through `createStoreSignal` by the board.
- [ ] Step rules: wall, ledge direction, door kinds, and a hook per tile kind that defers to `getPuzzle(theme).step` for puzzle rooms. A step into a room resets its puzzle state; leaving resets it.
- [ ] Sight: a pure `foesSeeing(floor, cell)` along each foe's facing up to its `sight` range, blocked by walls; the first sight engages, a horde engages on stepping onto its cell.
- [ ] Engage, stairs, stash and leave actions call the `src/auth/dungeon-walk.ts` wrappers (`startDungeonFight`, `advanceDungeonRun`, `claimDungeonStash`, `leaveDungeonRun`, from the contract) and apply the answer.
- [ ] The entry: `interact.ts` asks `dungeonAt` for a landmark cell and opens the entry flow (open or resume a run, choose the party, a locked party and window state shown).
- [ ] Reconnect: a reload reads the run and floor again and puts the player on the entry cell of the current floor, never mid-puzzle.

## Acceptance

- [ ] `pnpm exec vitest run test/game/dungeon` covers: stepping through the fixtures, a trainer engaging once and never twice, sight blocked by a wall, a horde engaging on contact, stairs refused until the guard is beaten, a puzzle room reset on re-entry, a reload restoring the floor entry.
- [ ] No file in `src/game/dungeon/` imports Solid or a component (lint enforces).
- [ ] The world position saved by `walk.ts` is unchanged by walking a floor (a test).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium-high (a layer beside the world walker is new, and `walk.ts` and `interact.ts` are large shared files), coupling medium (four contracts), size medium.

## Notes for the worker

- Only the fixtures exist until dungeon-floors merges: do not wait for it, and do not duplicate its types, import them.
- The server's answer to every action is the truth. Never mark a foe beaten or a stash claimed before it answers.
- Do not touch the world's `Depth` enum, the saved position or `chunk.ts`.
- Do not draw anything here (`src/canvas` and components are dungeon-board's).
