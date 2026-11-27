---
name: dungeon-floor
version: 1
status: draft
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
  kind: DungeonKind;
  theme: PuzzleTheme | null;  // one per floor, null for ladders
  foes: FoeSpec[];            // what the kind wants placed, by tier
}

export interface FoeSpec { tier: 'room' | 'guard' | 'boss' | 'horde'; label: string } // label picks the roster

export interface Floor {
  id: string;                 // `${seedKey}:${floor}`
  width: number; height: number;          // in cells
  tiles: Uint8Array;                       // FloorTile per cell, row-major
  entry: number; stairs: number | null;    // cells; null on the last floor
  rooms: FloorRoom[];
  foes: FloorFoe[];
  stashes: FloorStash[];
  puzzles: FloorPuzzle[];
  doors: FloorDoor[];                      // keys, switches, barriers, field-move blocks
}

export const enum FloorTile {
  Wall = 0, Floor = 1, Ledge = 2, Ice = 3, Pit = 4, Cracked = 5, Dark = 6,
  Arrow = 7, Pad = 8, Boulder = 9, Switch = 10, Barrier = 11, Gate = 12, Door = 13, Block = 14,
} // append-only; drawing and treading are registered per tile by the puzzle-room nodes

export interface FloorFoe {
  id: string;                 // stable across calls: `${floor}:${room}:${n}`
  tier: FoeSpec['tier']; label: string;
  room: number; cell: number;
  facing: 0 | 1 | 2 | 3;      // 0 north, 1 east, 2 south, 3 west
  sight: number;              // cells of line of sight, 0 for hordes (walked into)
}
export interface FloorStash { id: string; room: number; cell: number; branch: boolean }
export interface FloorRoom { id: number; x: number; y: number; w: number; h: number; role: 'entry' | 'puzzle' | 'guard' | 'branch' | 'plain' }
export interface FloorPuzzle { room: number; theme: PuzzleTheme; gate: boolean; solved(state: PuzzleState): boolean }

generateFloor(request: FloorRequest): Floor            // pure, same input same output, never reads the clock
checkFloor(floor: Floor): { ok: boolean; steps: number } // the solver walk entry to stairs, puzzles included
ladderFloor(request: FloorRequest): Floor              // one room, no puzzles (Elite Four, Frontier, Stair, Trail)
```

## Behavior

- Deterministic in `seedKey` and `floor`. Nothing on a floor is placed on the world, so `world.draws` is not involved.
- `generateFloor` redraws up to `FLOOR_TRIES` times when `checkFloor` fails, then returns a plain maze. A returned floor always passes `checkFloor`.
- The main path never needs a field move. Cut, Rock Smash and Surf doors close side branches only. Keys and locked doors are on the same floor.
- At most 2 `room` foes per floor are paying fights, plus the `guard` on the stairs (the gold rule in dungeons.md).
- Every `Wall` cell sits in some 2x2 block of `Wall` cells (cells off the grid count as wall), because the rock tiles come in pairs. `generateFloor` redraws a floor that breaks this, and the contract test checks it on every seed.
- Foes face down corridors so their sight covers the way; hordes stand in rooms; stashes sit at dead ends.
- Leaving a puzzle room and returning resets it. `Floor` is immutable: puzzle state is the walker's.

## Stub

`test/dungeon/fixture-floors.ts` (written by dungeon-floors in its first commit): `ladderFixture()` returns a 9x9 one-room floor with one `guard` foe and stairs, and `corridorFixture()` returns a two-room floor with one `room` foe and one stash. Consumers build against these.

## Contract tests

`test/overworld/dungeon/floor.contract.test.ts`: every returned floor passes `checkFloor`, equal inputs give equal floors, foe ids are unique, the stairs are reachable.

## Changes

- v1: initial draft, written during refinement. dungeon-floors may adjust names before it freezes.
