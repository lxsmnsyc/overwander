---
name: dungeon-puzzle
version: 11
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
  Barriers = 6, Cracked = 7, Dark = 8, Ledges = 9, Stones = 10, Clues = 11, Currents = 12,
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
  /** The theme's room size in cells, [min width, max width, min height, max height]. Left out, PUZZLE_ROOM (8 to 11 by 7 to 9). */
  size?: RoomSize;
  /** Present on a floor-level theme: the floor is the theme's wing, not rooms joined by corridors. */
  wing?: PuzzleWingSpec;
}

// The floor-level variant (v5)
export type WingRole = 'entry' | 'exit' | 'puzzle' | 'stash' | 'fight';
export interface WingRoom extends Rect { id: number; role: WingRole; keep: number[] } // id in Floor.rooms
export interface PuzzleWing extends PuzzleRoom { rooms: WingRoom[] } // rect = whole floor
export interface PuzzleWingSpec {
  /** How many `puzzle` rooms the theme wants beyond the entry, the exit and the dead ends. */
  rooms(depth: number): number;
  /** Dead ends (stash and fight rooms together) the theme wants at a depth. Left out, the floor's own count. */
  deadEnds?(depth: number): number;
  /** Fills the wing's rooms and joins them with the theme's moves; the built room's `room` is the wing. */
  build(rng: AleaRNG, wing: PuzzleWing, depth: number, tiles: Uint8Array, width: number): BuiltRoom;
}
getPuzzleSize(spec): RoomSize                // spec.size ?? PUZZLE_ROOM
isWing(room: PuzzleRoom): room is PuzzleWing
registerPuzzle(spec: PuzzleRoomSpec): void   // for tests and stubs
getPuzzle(theme: PuzzleTheme): PuzzleRoomSpec
hasPuzzle(theme: PuzzleTheme): boolean
getPuzzleThemes(): PuzzleTheme[]             // every registered theme, Plain included, lowest first
/** Breadth-first search over a room's states through the theme's own step, for themes to reuse. */
searchRoom(built, step, key: (state) => string, cap?): Direction[] | null
```

Builders for reworked themes (v5), pure and drawn from the `AleaRNG` they are handed:

```ts
// src/overworld/dungeon/puzzle-tree.ts
interface PuzzleTree { parent: number[]; children: number[][]; exit: number; path: number[] } // root 0
interface TreeShape { spine: number; branches?: number; leaves?: number }
drawTree(rng, shape): PuzzleTree      // spine 0..spine-1 (exit last), then branches, then leaves; exit is a leaf
drawList(count): PuzzleTree           // one line, the last node the exit
isLeaf(tree, node): boolean
drawDensePath(rng, w, h, start, end, { straight?, tries? }?): number[] | null
                                      // every cell of a w by h rectangle once, start to end, no straight
                                      // run past `straight` cells (default getDenseStraight(w, h))
getDenseStraight(w, h): number        // max(5, ceil(max(w, h) / 3) + 1)
measureStraightRun(path): number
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
- **Size.** A theme with `size` gets one puzzle room per floor, a gate on the main path. Before the partition, the layout takes out a leaf that holds the largest room and a block of rock round it (`partitionAround` in `layout.ts`); the path runs through that leaf and no branch puzzle is added. A theme without `size` is laid out as before, draw for draw. A size whose largest room (in whole blocks, with a block of rock each side) does not fit the first floor's 30 by 24 blocks, so more than 56 by 44 cells, makes `registerPuzzle` and the registry's load throw.
- **Wing.** A theme with `wing` lays out the whole floor (`drawWing` in `floor.ts`): rooms in the partition's leaves with rock between them and no corridors. Room 0 is the entry (`entry`, floor role `entry`), room 1 the exit (`exit`, role `guard`), then `wing.rooms(depth)` theme rooms (`puzzle`), one dead end per room fight (`fight`, role `branch`) and the stashes (`stash`, role `branch`; at least one, none with `branchEnds: 'trainers'`). The foes and stashes are placed before the theme builds: the entry in the middle of room 0, the stairs in the corner of room 1 farthest from it, the guard one cell in front (sight 0), the boss on the stairs' corner on the last floor, each fight in the middle of its room (sight 0), each stash in a corner. Each room's `keep` lists those cells. The theme leaves them as plain floor and joins the rooms so `entry` reaches `exit` and every kept cell only through its moves; a stash or fight room joins exactly one other room. `Floor.puzzles` holds one gate puzzle whose `built.room` is the wing, its rectangle the whole floor, `entry` the floor's entry and `exit` the stairs (or the boss's cell). `solve`, `step` and `band` work on it as on a room.
- **Wing dead ends (v10).** A wing theme with `deadEnds` gets that many dead end rooms: the room fights, then stash rooms for the rest (at least one), with trainer ends or not. Without it the floor's own count applies (stashes from the branch count, none with `branchEnds: 'trainers'`).
- **Wing room sizes.** A wing theme without `size` puts its rooms in plain partition leaves, which hold rooms of at most 14 cells a side (`LEAF_STOP` 9 blocks less the rock), at `PUZZLE_ROOM`. A wing theme with `size` gets a leaf kept whole for each of its `wing.rooms(depth)` rooms (`partitionAround(rng, w, h, size, count)`), each cut from the largest piece of the floor left, so its rooms reach the size. The limit is what the floor shape can hold: on the first floor's 30 by 24 blocks, two or three rooms of 20 cells a side, with leaves left over for the entry, the exit and the dead ends. A draw that cannot place them all is drawn again and, past `FLOOR_TRIES`, becomes the maze; `expectWingContract` fails with a message naming the fallback.
- **The walker on a wing.** `createFloorWalk` starts inside the puzzle whose rectangle holds the floor's entry, with the theme's starting state, and a walker found inside a wing without its state walks it afresh. Inside a wing the theme's `step` drives every move. A move that would land on an unbeaten foe is held; a horde, room fight or guard there engages (`contact`). The partner trail stands on plain floor behind the walker inside a wing. The store sets off the stairs and stashes inside a wing as it does outside puzzle rooms (`isWingAt` in `src/game/dungeon/rules.ts`).

## Stub

`PuzzleTheme.Plain` is registered by dungeon-floors: an empty room, `solve` is the straight walk. Floors and walking use it until a theme lands.

## Contract tests

`test/overworld/dungeon/puzzles/contract.ts` default-exports `expectPuzzleContract(spec)` (`import expectPuzzleContract from './contract'`): solvable at every depth 0 to 7 for 200 seeds, the solution replays through `step`, `band` is respected, rooms drawn in the theme's own size range. Each puzzle-room node calls it for each theme it adds.

It also exports `expectWingContract(spec, seeds = 40)` for floor-level themes: at depths 0 to 7 the floor is the wing (it throws when the floor fell back to the maze) and passes `checkFloor`; the walk of the wing's states fails past 100,000 states; through `step` every kept cell is reached and no reached state is cut off from the exit; each stash or fight room joins one other room; a walk over open cells alone never reaches the exit. A theme whose tiles shut ways, such as barriers, passes them as a third argument, `shut`, and that walk may not cross them.

`test/overworld/dungeon/floor-digests.test.ts` pins a digest of six floors per existing theme; generation changes keep it passing. `test/overworld/dungeon/puzzles/fixture-themes.ts` holds stand-in themes (a sized room, a pad wing) for tests and renders.

`pnpm puzzles:render <dir>` writes `<dir>/<theme>.png` for each registered theme and the two stand-ins: three samples (depths 0, 3, 6), rooms or whole wings, with the solver's route and IN/OUT.

## Changes

- v1: initial draft, written during refinement.
- v1 (2026-11-23): `Ledges = 9` appended, since Victory Road's ledge floor is a theme of its own; the puzzle nodes are regrouped by the dungeon that uses them (Victory Road: Boulders, Ledges, Gates; lairs: Ice, Cracked, Dark; hideouts: Pads, Conveyors, Barriers). Still draft, so no version bump.
- v2 (2026-11-28): frozen by dungeon-floors. `build` takes a `PuzzleRoom` with its doorways; `solve` returns the moves; `BuiltRoom`, `PuzzleStep`, `searchRoom`, `hasPuzzle` defined; theme files default-export a factory; two doorway cells guaranteed. See [the change request](dungeon-puzzle.change-request.md).
- v3 (2026-11-28): painter files default-export factories loaded by glob; `PaintedCell` carries flat CSS-pixel corners on the cell's own level and the cell's light; painters draw over everything, with no depth. Built by dungeon-board. See [the change request](dungeon-puzzle.change-request.md).
- v4 (2026-11-29): `getPuzzleThemes()` lists the registered themes. Built by dungeon-summit.
- v5 (2026-11-29): `size` on `PuzzleRoomSpec` with a reserved leaf; the floor-level variant (`wing`, `PuzzleWing`, `WingRoom`, `PuzzleWingSpec`, `isWing`, `getPuzzleSize`); the builders in `puzzle-tree.ts`; `expectWingContract`; `pnpm puzzles:render`; wing rooms of the theme's size; the walker and store support wings. Existing themes unchanged. Built by puzzle-groundwork.
- v6 (2026-11-30): `expectWingContract(spec, seeds, shut?)` takes the tiles the open-cell walk may not cross; `ButtonA = 19` and `ButtonB = 20` appended to `FloorTile` for the New Mauville red and blue buttons. Additive. Built by puzzle-barriers-wing.
- v7 (2026-11-30): theme 7 is Sootopolis thin ice (name kept): `cracked.ts` exports `ThinIce`, `readThinIce`, `countThinIce`, `isExitOpen` and `findStrandingTurns`, and drops `hasCrackedTrap`; its `built.extra` is `ThinIce | null`; its size is [9, 13, 9, 13] and its band ignores depth. `puzzle-tree.ts` adds `drawMaskedPath`, `canCoverOpen` and exports `canCoverBetween`; `drawDensePath` draws as before. Additive for every other theme. Built by puzzle-thin-ice.
- v8 (2026-11-30): `Stop = 21` appended to `FloorTile`; theme 5 (conveyors) is a field of arrows with stop tiles, size [15, 20, 15, 20]: a step onto an arrow rides until rock, the rim, a stop or a doorway, and only stops and doorways are footing. `isLaneRidden` is removed; `CONVEYORS_REGRET` is 3; new exports are listed in the puzzle-conveyor-chain outcome. Additive for every other theme. Built by puzzle-conveyor-chain.
- v9 (2026-12-01): `Stones = 10` appended to `PuzzleTheme`; `Stone = 22` and `Hole = 23` appended to `FloorTile`. Theme 10 is sliding stones: size [15, 18, 15, 18], `built.extra` is `{ holes }`, the walker's `extra` is `{ stones, filled }`; a push slides a stone to rock, the rim, a doorway or another stone, or into an open hole, which it fills. `getRoadTheme(floor, seedKey?)` draws Boulders or Stones for Victory Road's first floor. Additive for every other theme. Built by puzzle-sliding-stones.
- v10 (2026-12-01): `Clues = 11` appended to `PuzzleTheme`; `PuzzleWingSpec.deadEnds?(depth)` lets a wing theme name how many dead ends its floor draws. Theme 11 is the clue chain: size [10, 12, 9, 10], clue rooms with four pad exits, rocks as a clock face naming the right exit, a dead end behind each opposite exit, `built.extra` is `{ rooms, links }`. `Stone` tiles also stand in a clue wing as rocks that never move. Lairs list it in `LAIR_THEMES`, so every existing lair seed draws its floor themes again. Additive for every other theme. Built by puzzle-clue-chain.
- v11 (2026-12-01): `Currents = 12` appended to `PuzzleTheme`; `Current = 24` and `Sandbar = 25` appended to `FloorTile`. Theme 12 is water currents, the conveyor puzzle drawn as water: size [17, 20, 17, 20], a field of `Current` cells whose ways are on `built.extra.currents` (cell, then direction), with `Sandbar` footing and `Wall` rock; a step onto a current rides cell by cell until rock, the rim, a sandbar or a doorway. It runs on the conveyors code in a `ConveyorStyle`, with rides of 2 to 4 legs and no spinners. Lairs list it in `LAIR_THEMES`, so every existing lair seed draws its floor themes again. Additive for every other theme. Built by puzzle-currents.
