---
name: dungeon-floor
version: 4
status: frozen
defined_by: dungeon-floors
---

# Contract: dungeon-floor

## Purpose

What the floor generator returns for a seed. The server derives it to check a run, the walking layer lays it on the board, and every kind and puzzle reads it. Used by dungeon-floors (provides), dungeon-fights, dungeon-walking, the kind nodes and the puzzle-room nodes.

## Interface

```ts
// src/overworld/dungeon/floor.ts
export interface FloorRequest {
  seedKey: string;            // DungeonRunRecord.seedKey
  floor: number;              // 0 is the first
  kind: DungeonKind;          // a plain number (FloorKind) until dungeon-runs lands DungeonKind
  theme: PuzzleTheme | null;  // one per floor; null: no puzzle rooms (ladders, the Companion Trail)
  foes: FoeSpec[];            // what the kind wants placed; a 'boss' marks the last floor
  style?: 'straight' | 'wandering'; // overrides the kind's default (Lair wanders, the rest run straight)
}

export interface FoeSpec { tier: 'room' | 'guard' | 'boss' | 'horde'; label: string } // label picks the roster
export interface Rect { x: number; y: number; w: number; h: number }

export interface Floor {
  id: string;                 // `${seedKey}:${floor}`
  width: number; height: number;          // in cells
  tiles: Uint8Array;                       // FloorTile per cell, row-major
  entry: number; stairs: number | null;    // cells; null when a boss stands on the floor
  rooms: FloorRoom[];
  foes: FloorFoe[];
  stashes: FloorStash[];
  puzzles: FloorPuzzle[];
  doors: FloorDoor[];                      // keys, locks, switches, barriers, field-move blocks
}

// Defined in src/data/overworld/dungeon-floors.ts (no import cycle) and re-exported from floor.ts
export const enum FloorTile {
  Wall = 0, Floor = 1, Ledge = 2, Ice = 3, Pit = 4, Cracked = 5, Dark = 6,
  Arrow = 7, Pad = 8, Boulder = 9, Switch = 10, Barrier = 11, Gate = 12, Door = 13, Block = 14,
} // append-only; drawing and treading are registered per tile by the puzzle-room nodes
export type Direction = 0 | 1 | 2 | 3;    // 0 north, 1 east, 2 south, 3 west
moveCell(cell, direction, width): number; turnBack(direction): Direction; isTile(tiles, cell, tile): boolean

export interface FloorFoe {
  id: string;                 // stable across calls: `${floor}:${room}:${n}`
  tier: FoeSpec['tier']; label: string;
  room: number; cell: number;
  facing: Direction;
  sight: number;              // cells of line of sight, 0 for hordes (walked into)
}
export interface FloorStash { id: string; room: number; cell: number; branch: boolean } // id `${floor}:${room}:stash`
export interface FloorRoom extends Rect { id: number; role: 'entry' | 'puzzle' | 'guard' | 'branch' | 'plain' }
export interface FloorPuzzle { room: number; theme: PuzzleTheme; gate: boolean; built: BuiltRoom; solved(state: PuzzleState): boolean }
export type FloorDoorKind = 'key' | 'lock' | 'cut' | 'smash' | 'surf' | 'switch' | 'barrier';
export interface FloorDoor {
  id: string;                 // `${floor}:${room}:${kind}`
  kind: FloorDoorKind;
  room: number;               // the room the door leads into, or a key's own room
  cells: number[];            // every cell the door covers (a corridor's width)
  pair: string | null;        // a lock's key id, a key's lock id
}

generateFloor(request: FloorRequest): Floor  // pure, same input same output, never reads the clock
ladderFloor(request: FloorRequest): Floor    // one room, no puzzles (Elite Four, Frontier, Stair, Trail)

// src/overworld/dungeon/solver.ts
checkFloor(floor: Floor): { ok: boolean; steps: number } // the solver walk entry to goal, puzzles included
getFloorGoal(floor: Floor): number           // the stairs, or the boss's cell on the last floor
walkFloor(floor: Floor): Int32Array          // the walk's distance to every cell, -1 where unreached
hasPairedWalls(tiles: Uint8Array, width: number, height: number): boolean
```

## Behavior

- Deterministic in `seedKey` and `floor`. Nothing on a floor is placed on the world, so `world.draws` is not involved.
- `generateFloor` redraws up to `FLOOR_TRIES` times when `checkFloor` fails, then returns a plain maze. A returned floor always passes `checkFloor`. `checkFloor` also fails a floor whose rock is not paired, or whose gate puzzle can be walked round.
- The main path never needs a field move. Locks and cut, smash and surf blocks sit only on corridors into `branch` rooms. Keys and locked doors are on the same floor.
- Door defaults: a lock is closed until the walk reaches its key; cut, smash and surf blocks are closed; a key is a pickup. Switches and barriers belong to puzzle rooms.
- At most 2 paying room fights per floor, `room` and `horde` counted together, plus the `guard` on the stairs (the gold rule in dungeons.md). At most one `guard` and one `boss` per floor. Extra specs are dropped, in `generateFloor`, `ladderFloor` and the maze alike.
- Every `Wall` cell sits in some 2x2 block of `Wall` cells (cells off the grid count as wall), because the rock tiles come in pairs. `Block` cells are drawn with their own breakable-obstacle sprite and do not count as rock.
- A puzzle room's corridors are one cell wide where they meet it, so its rim has exactly two open cells, beside `entry` and beside `exit`. Every corridor opens only into its own two rooms.
- A puzzle room's two doorways stand `PUZZLE_DOORS_APART` (5, in `src/data/overworld/dungeon-floors.ts`) cells or more apart across or down the room (`isPuzzleDoorApart`). `generateFloor` also draws again when any puzzle room's best solution falls outside its theme's `band(depth)`, so the band holds on every returned floor. A room entered by its exit doorway cannot shut the walker in either.
- With `FloorRequest.branchEnds: 'trainers'`, a floor has no more side branches than room fights (the room behind the branch puzzle counts as one), and every branch room ends in one of the floor's paying room fights, with no stash, key or lock. A field-move block may still close a branch. Without it, the plan draws the same numbers in the same order as before.
- Every floor has one or two loops, except the fallback maze, which has no loops and no puzzle rooms.
- Foes face down corridors so their sight covers the way, and none stands in another's sight or sees the entry; hordes stand in rooms; stashes sit at dead ends. The fallback maze gives every foe sight 0.
- A theme that is not registered yet falls back to Plain rooms, so floors drawn for it change when its puzzle-room node lands (fine before release).
- Leaving a puzzle room and returning resets it. `Floor` is immutable: puzzle state is the walker's.

## Stub

`test/dungeon/fixture-floors.ts` (written by dungeon-floors in its first commit): `ladderFixture()` returns a 9x9 one-room floor with one `guard` foe and stairs, and `corridorFixture()` returns a two-room floor with one `room` foe and one stash. Consumers build against these.

## Contract tests

`test/overworld/dungeon/floor.contract.test.ts`: every returned floor passes `checkFloor` and the paired-wall rule, equal inputs give equal floors, foe ids are unique, the goal is reachable, puzzle rooms have exactly two doorway cells, loops number 1 or 2, every key and lock is reached, no foe stands in another's sight. `test/overworld/dungeon/solver.test.ts` holds the floors `checkFloor` must reject.

## Changes

- v1: initial draft, written during refinement. dungeon-floors may adjust names before it freezes.
- v2 (2026-11-28): frozen by dungeon-floors. Defines `Rect`, `FloorDoor`, `Direction`; `FloorPuzzle.built`; `style`; `walkFloor`, `getFloorGoal`, `hasPairedWalls`; hordes count toward the 2 room fights; one guard and one boss; one-cell puzzle doorways; `FloorTile` lives in `src/data/overworld/dungeon-floors.ts`. `kind` is a plain number until dungeon-runs retypes it to `DungeonKind`. See [the change request](dungeon-floor.change-request.md).
- v3 (2026-11-28): puzzle doorways `PUZZLE_DOORS_APART` apart; a floor is drawn again when a puzzle room misses its band; rooms are safe entered by either doorway. Built by dungeon-gimmicks.
- v4 (2026-11-28): `FloorRequest.branchEnds: 'trainers'`, every side branch ends in a room fight. Built by dungeon-victory-road.
