---
name: dungeon-puzzle
version: 4
status: frozen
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
export interface PuzzleRoom extends Rect { entry: number; exit: number } // floor cells inside the rect at the two doorways

export interface BuiltRoom {
  theme: PuzzleTheme;
  room: PuzzleRoom;
  tiles: Uint8Array;          // the whole floor's grid
  width: number;
  start: PuzzleState;         // where the walker stands on entering
  doors: FloorDoor[];
  extra: unknown;             // the theme's own data
}
export interface PuzzleStep { state: PuzzleState; changed: number[] } // cells whose look changed

export interface PuzzleRoomSpec {
  theme: PuzzleTheme;
  /** Fills a room's rectangle of the floor with tiles and returns the built room. */
  build(rng: AleaRNG, room: PuzzleRoom, depth: number, tiles: Uint8Array, width: number): BuiltRoom;
  /** The shortest moves from `start` to `room.exit`, or null when unsolvable. Their length is the difficulty. */
  solve(built: BuiltRoom): Direction[] | null;
  /** The target band for a floor depth, in solution length. */
  band(depth: number): [min: number, max: number];
  /** One step of the walker, pure: where a move from `state` ends and what changed. Browser and tests share it. */
  step(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep;
  /** Tiles this theme draws in code, for the board's registry. */
  tiles: FloorTile[];
}
registerPuzzle(spec: PuzzleRoomSpec): void   // for tests and stubs
getPuzzle(theme: PuzzleTheme): PuzzleRoomSpec
hasPuzzle(theme: PuzzleTheme): boolean
getPuzzleThemes(): PuzzleTheme[]             // every registered theme, Plain included, lowest first
/** Breadth-first search over a room's states through the theme's own step, for themes to reuse. */
searchRoom(built, step, key: (state) => string, cap?): Direction[] | null
```

Each `src/overworld/dungeon/puzzles/<theme>.ts` default-exports a function that returns its spec (`export default function createIcePuzzle(): PuzzleRoomSpec`). The registry loads the folder by eager glob and calls these on first use. A theme file never calls `registerPuzzle` at import (the registry does not exist yet when the glob runs), and the folder holds no helper files.

Painters for the theme's tiles (written by dungeon-board as an empty registry; each puzzle-room node adds its file):

```ts
// src/canvas/dungeon/painters.ts
export interface PaintedCell {
  floor: Floor; cell: number; tile: FloorTile;
  corners: ProjectedPoint[];     // CSS pixels on the canvas over the board, clockwise from the far left
                                 // corner, lying flat on the cell's own level (the board hands them up)
  light: number;                 // 0 to 1, the board's light at the cell: lamp falloff over the floor's dim,
                                 // or the cave's black past the lamp without WebGL
  puzzle: InPuzzle | null;       // the room the walker stands in and its theme's state
  clock: number;
}
export type TilePainter = (target: CanvasRenderingContext2D, at: PaintedCell) => void;
export interface TilePainterSpec { tile: FloorTile; paint: TilePainter }
registerPainter(tile, paint): void  // tests and stubs
getPainter(tile): TilePainter       // its own, or paintUnknownTile (a crossed magenta square)
hasPainter(tile): boolean
isBoardTile(tile): boolean          // Wall and Floor: drawn by the board from the terrain sheet

// src/canvas/dungeon/painters/<theme>.ts, loaded by eager glob and called on first use
export default function createIcePainters(): TilePainterSpec[]
```

Two files painting one tile throw. The folder holds no helper files. The board lays the ground under every non-board tile before its painter runs, so a painter draws only what stands on or replaces the floor.

Painters draw on a 2D canvas over the board's chunk view, after it. The overlay draws each painter through its cell's light (a `brightness` filter), so a painter does not light itself; it reads `light` only for something that should not dim. There is no depth: a painter draws over everything the board drew, walls and sprites included. A painter that stands something up (a boulder, a barrier) accepts that a wall or a sprite in front of it does not hide it, and that it draws over the walker and foes standing in front of it (a boulder north of the walker covers their head).

## Behavior

- `build` is deterministic in its `rng`. `solve` and `step` agree: replaying the solver's moves through `step` from `start` reaches `room.exit`. A room is solved when the walker stands on `room.exit`.
- The generator gives a puzzle room exactly two doorway cells, one beside `entry` and one beside `exit` (its corridors are one cell wide where they meet it), so `step` starts from `entry` and only the two doorways lead in or out.
- A room's rock obeys the floor's paired-wall rule: every rock cell in a 2x2 block of rock, so a puzzle's walls and rocks are placed as 2x2 blocks or thicker.
- A room whose best solution is outside `band(depth)` is redrawn; after `ROOM_TRIES` the theme returns its easiest layout.
- Resetting a room is rebuilding it from the same `rng` seed: the walker keeps no state across rooms.
- `step` never throws on a wall. It returns the same state.

## Stub

`PuzzleTheme.Plain` is registered by dungeon-floors: an empty room, `solve` is the straight walk. Floors and walking use it until a theme lands.

## Contract tests

`test/overworld/dungeon/puzzles/contract.ts` default-exports `expectPuzzleContract(spec)` (`import expectPuzzleContract from './contract'`): solvable at every depth 0 to 7 for 200 seeds, the solution replays through `step`, `band` is respected. Each puzzle-room node calls it for each theme it adds.

## Changes

- v1: initial draft, written during refinement.
- v1 (2026-11-23): `Ledges = 9` appended, since Victory Road's ledge floor is a theme of its own; the puzzle nodes are regrouped by the dungeon that uses them (Victory Road: Boulders, Ledges, Gates; lairs: Ice, Cracked, Dark; hideouts: Pads, Conveyors, Barriers). Still draft, so no version bump.
- v2 (2026-11-28): frozen by dungeon-floors. `build` takes a `PuzzleRoom` with its doorways; `solve` returns the moves; `BuiltRoom`, `PuzzleStep`, `searchRoom`, `hasPuzzle` defined; theme files default-export a factory; two doorway cells guaranteed. See [the change request](dungeon-puzzle.change-request.md).
- v3 (2026-11-28): painter files default-export factories loaded by glob; `PaintedCell` carries flat CSS-pixel corners on the cell's own level and the cell's light; painters draw over everything, with no depth. Built by dungeon-board. See [the change request](dungeon-puzzle.change-request.md).
- v4 (2026-11-29): `getPuzzleThemes()` lists the registered themes. Built by dungeon-summit.
