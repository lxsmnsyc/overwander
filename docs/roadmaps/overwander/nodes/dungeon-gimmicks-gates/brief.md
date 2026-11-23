---
id: dungeon-gimmicks-gates
title: Rotating gate and barrier switch rooms
status: todo
priority: could
type: feature
outline: false
milestone: later
size: M
spike: false
gate: false
added: 2026-11-23
verify: pnpm exec vitest run test/overworld/dungeon/puzzles/gates test/overworld/dungeon/puzzles/barriers
owns:
  - src/overworld/dungeon/puzzles/gates.ts
  - src/overworld/dungeon/puzzles/barriers.ts
  - src/canvas/dungeon/painters/gates.ts
  - src/canvas/dungeon/painters/barriers.ts
  - test/overworld/dungeon/puzzles/gates*
  - test/overworld/dungeon/puzzles/barriers*
shared: []
provides: []
depends_on:
  - on: dungeon-floors
    kind: contract
    via: dungeon-puzzle
  - on: dungeon-board
    kind: hard
    why: Registers painters in the board's registry and is checked by walking the room on the board
---

# Rotating gate and barrier switch rooms

## Goal

The two themes whose state is a set of toggles: rotating gates (turnstiles placed, a search over every gate's turn for the fewest pushes) and barrier switches (two sets of barriers, one open at a time, searched over the switch's state). Used by Victory Road (gates) and hideouts (barriers).

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Puzzles" (Rotating gates, Barrier switches), batch 8. Contract: [dungeon-puzzle](../../contracts/dungeon-puzzle.md).
- Barriers, switches and gates are drawn in code (the agreed exception to "no drawn stand-ins").
- Skills: `ts-style`, `app-logic`, `plain-writing`.

## Steps

- [ ] Gates: build turnstile arms in a room, `solve` over (cell, every gate's rotation), `step` that moves, a push rotates a gate a quarter turn, a painter.
- [ ] Barriers: build two barrier sets and switch cells, `solve` over (cell, open set), `step` that flips the set on a switch, a painter.
- [ ] Register both and add them to the Victory Road and hideout theme lists in `src/data/overworld/dungeon-floors.ts`.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon/puzzles/gates test/overworld/dungeon/puzzles/barriers` passes: both pass `expectPuzzleContract`, states stay under the search cap, and a player standing in a barrier cell when the set flips is moved, never stuck (a test).
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

M: uncertainty medium (state-space searches are new), size medium.

## Notes for the worker

- A flip that would trap the player inside a barrier moves them to the last free doorway cell.
- Do not edit the contract. Add your files only: the registries load `puzzles/*.ts` and `painters/*.ts` by `import.meta.glob`, so no registration line is edited.
