---
name: dungeon-puzzle
version: 1
status: draft
defined_by: dungeon-floors
---

# Contract: dungeon-puzzle

## Purpose

The seam between the floor generator and each puzzle theme. dungeon-floors defines the registry and ships it with a plain-room theme. Each puzzle-room node adds its own files: `puzzles/*.ts` and `canvas/dungeon/painters/*.ts` are loaded by glob. Used by dungeon-floors (provides), the four puzzle-room nodes (dungeon-gimmicks for Victory Road, dungeon-gimmicks-floor for lairs, dungeon-gimmicks-links for hideouts, and dungeon-gimmicks-blocks for hideout doors, which adds no theme), dungeon-board, and the three kinds that use themes (Victory Road, lairs, hideouts).

## Interface

```ts
// src/overworld/dungeon/puzzles/index.ts
export const enum PuzzleTheme {
  Plain = 0, Ice = 1, Boulders = 2, Gates = 3, Pads = 4, Conveyors = 5,
  Barriers = 6, Cracked = 7, Dark = 8, Ledges = 9,
} // append-only

export interface PuzzleState { player: number; extra: unknown } // cell index and theme-owned state, serialisable

export interface PuzzleRoomSpec {
  theme: PuzzleTheme;
  /** Fills a room's rectangle of the floor with tiles and returns the doors it adds. */
  build(rng: AleaRNG, room: Rect, depth: number, tiles: Uint8Array, width: number): BuiltRoom;
  /** Fewest moves from the doorway to the exit door, or null when unsolvable. Used as the difficulty. */
  solve(built: BuiltRoom): number | null;
  /** The target band for a floor depth, in solution length. */
  band(depth: number): [min: number, max: number];
  /** One step of the walker, pure: where a move from `state` ends and what changed. Browser and tests share it. */
  step(built: BuiltRoom, state: PuzzleState, direction: 0 | 1 | 2 | 3): PuzzleStep;
  /** Tiles this theme draws in code, for the board's registry. */
  tiles: FloorTile[];
}
registerPuzzle(spec: PuzzleRoomSpec): void
getPuzzle(theme: PuzzleTheme): PuzzleRoomSpec
```

Painters for the theme's tiles are registered in `src/canvas/dungeon/painters.ts` by the puzzle-room node (written by dungeon-board as an empty registry).

## Behavior

- `build` is deterministic in its `rng`. `solve` and `step` agree: replaying the solver's moves through `step` reaches the exit door.
- A room's rock obeys the floor's paired-wall rule: every rock cell in a 2x2 block of rock, so a puzzle's walls and rocks are placed as 2x2 blocks or thicker.
- A room whose best solution is outside `band(depth)` is redrawn; after `ROOM_TRIES` the theme returns its easiest layout.
- Resetting a room is rebuilding it from the same `rng` seed: the walker keeps no state across rooms.
- `step` never throws on a wall. It returns the same state.

## Stub

`PuzzleTheme.Plain` is registered by dungeon-floors: an empty room, `solve` is the straight walk. Floors and walking use it until a theme lands.

## Contract tests

`test/overworld/dungeon/puzzles/contract.ts` exports `expectPuzzleContract(spec)`: solvable at every depth 0 to 7 for 200 seeds, the solution replays through `step`, `band` is respected. Each puzzle-room node calls it for each theme it adds.

## Changes

- v1: initial draft, written during refinement.
- v1 (2026-11-23): `Ledges = 9` appended, since Victory Road's ledge floor is a theme of its own; the puzzle nodes are regrouped by the dungeon that uses them (Victory Road: Boulders, Ledges, Gates; lairs: Ice, Cracked, Dark; hideouts: Pads, Conveyors, Barriers). Still draft, so no version bump.
