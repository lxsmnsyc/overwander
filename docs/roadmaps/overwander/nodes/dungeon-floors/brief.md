---
id: dungeon-floors
title: Floor generator
status: done
spent: 859000
priority: should
type: feature
outline: false
milestone: later
size: L
spike: false
gate: false
verify: pnpm exec vitest run test/overworld/dungeon
owns:
  - src/overworld/dungeon/floor.ts
  - src/overworld/dungeon/plan.ts
  - src/overworld/dungeon/layout.ts
  - src/overworld/dungeon/corridors.ts
  - src/overworld/dungeon/contents.ts
  - src/overworld/dungeon/solver.ts
  - src/overworld/dungeon/puzzles/index.ts
  - src/overworld/dungeon/puzzles/plain.ts
  - src/data/overworld/dungeon-floors.ts
  - test/overworld/dungeon/**
  - test/dungeon/fixture-floors.ts
shared: []
provides:
  - dungeon-floor
  - dungeon-puzzle
depends_on: []
---

# Floor generator

## Goal

A pure function from a seed to a floor: a path plan, partitioned rooms, corridors, who stands where and a solver check, laid out in cells. It also owns the puzzle registry the puzzle-room nodes fill. It places nothing on the world.

## Context

- Source: [dungeons.md](../../../../strategy/dungeons.md), "Floor generation" and "Puzzles", batch 2. PR #141's grid of equal 5x5 rooms (`git show dungeons:src/overworld/dungeon/layout.ts`) is the thing this design replaces: read it for the check, not the shape.
- Contracts: [dungeon-floor](../../contracts/dungeon-floor.md) and [dungeon-puzzle](../../contracts/dungeon-puzzle.md). Write both to their final shape before freezing.
- Nothing is built on `main` (checked 2026-11-23). The generator is plain TypeScript in `src/overworld/dungeon/` and needs no engine, so it runs under the `server` Vitest project.
- Seeded with `AleaRNG` from `seedKey` and the floor number, the way raid and stop rolls are. No `world.draws`: nothing here is on the ground, so the fingerprint test does not move.
- Skills: `ts-style`, `plain-writing`. Read `terraces` and `board-modes` only to know what walking will draw on; the generator knows neither.

## Steps

- [ ] Fixtures first: `test/dungeon/fixture-floors.ts` with `ladderFixture()` and `corridorFixture()`, so walking and fights can start.
- [ ] Path plan: a graph with a main path (4 to 6 rooms on early floors, 8 to 10 deeper), puzzle rooms as gates, the stairs' guard room last, side branches ending in a stash, a trainer or a key, and 1 or 2 loops.
- [ ] Rooms and corridors: binary partition, rooms 5x5 to 11x9 (puzzle rooms the bigger sizes), corridors 1 or 2 wide with L and Z bends. A `style` input: straight (hideout) or wandering (lair).
- [ ] Contents: foes face down corridors with sight lines, hordes stand in rooms, stashes sit at dead ends, at most 2 `room` foes per floor plus the guard.
- [ ] The solver: a search from entry to stairs across the whole plan that calls each theme's `solve`. Redraw up to `FLOOR_TRIES`, then fall back to a plain maze.
- [ ] `ladderFloor`: one room, a guard, stairs.
- [ ] The puzzle registry with `PuzzleTheme.Plain` and `expectPuzzleContract`. `puzzles/index.ts` loads every `puzzles/*.ts` with `import.meta.glob(..., { eager: true })`, so a theme node adds only its own file.
- [ ] Layout to cells: `tiles`, `rooms`, `foes`, `stashes`, `doors` as in the contract.

## Acceptance

- [ ] `pnpm exec vitest run test/overworld/dungeon` passes: the same input gives the same floor byte for byte, 500 seeds per depth all pass `checkFloor`, the stairs are reachable with every door kind at its default, foe ids are unique, no foe stands in another's sight line on the main path's first cell.
- [ ] A test with a theme stub that is unsolvable shows the fallback maze is returned and still passes `checkFloor`.
- [ ] No file under `src/overworld/dungeon/` imports Solid, a component, `server-only` or the clock.
- [ ] Fast check passes: `pnpm typecheck && rtk proxy pnpm exec oxlint src test` (read the exit code).

## Sizing

L: uncertainty medium (a binary-partition layout with a solver is new here), size medium-high (about 6 files and 1000 lines with tests). Everything else low: its own folder, no shared code.

## Notes for the worker

- If the layout and the cell step grow past about 800 lines, stop at the path plan plus `ladderFloor` plus the registry, write the rest in `log.md` and report: the orchestrator splits a `dungeon-floors-layout` node.
- Do not implement any puzzle: those are the puzzle-room nodes. `Plain` is the only theme.
- The generator must not allocate a `Math.random` or `Date.now`. A lint-free test: run it with both stubbed to throw.
- Nothing in a floor may refer to a kind's roster: foes carry a `label`, and the kind picks the party.
