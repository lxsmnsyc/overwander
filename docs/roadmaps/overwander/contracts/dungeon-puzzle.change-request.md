# Change request: dungeon-puzzle v1 to v2

- From node: dungeon-floors
- Status: accepted

## Problem

Four parts of the draft could not be built as written.

1. `build(rng, room: Rect, ...)` gets no doorways, but the generator only knows where the corridors reach a room after it has carved them, and `solve` must measure "from the doorway to the exit door". The theme cannot guess them.
2. `solve` returns a number, but the contract test has to replay "the solver's moves" through `step`. A length cannot be replayed.
3. `BuiltRoom`, `PuzzleStep` and the start state are named but never defined.
4. A theme file that calls `registerPuzzle` at import breaks: `puzzles/index.ts` loads `puzzles/*.ts` with an eager glob, so each theme file is evaluated before the registry's `Map` exists (a temporal dead zone error), and oxlint's `import/no-cycle` rejects the static cycle besides.

## Proposed change

```ts
// src/overworld/dungeon/puzzles/index.ts
export interface PuzzleRoom extends Rect { entry: number; exit: number } // floor cells inside the rect at the two doorways

export interface BuiltRoom {
  theme: PuzzleTheme;
  room: PuzzleRoom;
  tiles: Uint8Array;   // the whole floor's grid
  width: number;
  start: PuzzleState;  // where the walker stands on entering
  doors: FloorDoor[];
  extra: unknown;      // the theme's own data
}
export interface PuzzleStep { state: PuzzleState; changed: number[] } // cells whose look changed

interface PuzzleRoomSpec {
  build(rng: AleaRNG, room: PuzzleRoom, depth: number, tiles: Uint8Array, width: number): BuiltRoom;
  solve(built: BuiltRoom): Direction[] | null; // the shortest moves; their length is the difficulty
  // band, step and tiles unchanged
}

/** Breadth-first search over a room's states through the theme's own step, for themes to reuse. */
searchRoom(built, step, key: (state) => string, cap?): Direction[] | null
hasPuzzle(theme): boolean
```

Each `puzzles/<theme>.ts` file default-exports a function that returns its spec (`export default function createIcePuzzle(): PuzzleRoomSpec`). The registry calls these on first use. `registerPuzzle` stays for tests and stubs. A room is solved when the walker stands on `room.exit`. The generator guarantees a puzzle room exactly two doorway cells, one beside `entry` and one beside `exit` (its corridors are one cell wide where they meet it), so `step` starts from `entry` and only the two doorways lead in or out.

`expectPuzzleContract` is the default export of `test/overworld/dungeon/puzzles/contract.ts` (oxlint's `prefer-default-export`), so a theme node writes `import expectPuzzleContract from './contract'`.

## Affected nodes

dungeon-gimmicks, dungeon-gimmicks-floor, dungeon-gimmicks-links, dungeon-gimmicks-blocks, dungeon-board, dungeon-walking, and the kinds that use themes (Victory Road, lairs, hideouts, the Summit).

## Workaround in place

dungeon-floors built the proposed shape. `PuzzleTheme`, the registry and the Plain theme are in `src/overworld/dungeon/puzzles/`. `FloorTile` and `Direction` live in `src/data/overworld/dungeon-floors.ts`, and `floor.ts` re-exports them, so theme files import them without a cycle.

## Decision

Accepted on 2026-11-28 after two review rounds; folded into v2.

---

# Change request: painter files (v2 to v3), from dungeon-board

Status: accepted. Raised 2026-11-28 by dungeon-board; accepted the same day after two review rounds and folded into v3.

## What is wrong

v2 says painters "are registered in `src/canvas/dungeon/painters.ts` by the puzzle-room node", and the dungeon-board brief has `painters.ts` load `painters/*.ts` by eager glob. A painter file that calls `registerPainter` at import runs while the glob inside `painters.ts` is still evaluating, so the registry's `Map` does not exist yet. That is the same cycle the theme files avoid by default-exporting a factory.

## Proposed shape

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

## Affected nodes

dungeon-gimmicks, dungeon-gimmicks-floor, dungeon-gimmicks-links, dungeon-gimmicks-blocks.

## Workaround in place

dungeon-board built the proposed shape. The `painters/` folder does not exist yet; the glob reads it as empty.

---

# Change request: Victory Road's theme order (from dungeon-gimmicks, 2026-11-28)

## What is asked

`src/data/overworld/dungeon-floors.ts` has no table of puzzle themes by kind, so there is no line where Victory Road's order goes. The brief asks dungeon-gimmicks to list its themes there, and the file belongs to dungeon-floors. Asked for, for dungeon-victory-road to land:

```ts
// src/data/overworld/dungeon-floors.ts
/** Victory Road's puzzle theme on each of its floors, floor 1 first */
export const VICTORY_ROAD_THEMES: readonly PuzzleTheme[] = [
  PuzzleTheme.Boulders, // floor 1
  PuzzleTheme.Ledges,   // floor 2
  PuzzleTheme.Gates,    // floor 3
];
```

`PuzzleTheme` is a const enum in `src/overworld/dungeon/puzzles/index.ts`, which takes only types from this file, so the import adds no cycle at run time. dungeon-victory-road passes the floor's entry as `FloorRequest.theme`.

## Affected nodes

dungeon-victory-road (reads the order), dungeon-floors (owns the file).

## Workaround in place

None needed. The three themes are registered by the glob, and any `FloorRequest` naming them gets their rooms. The demo at `/demo/board` passes them by hand.

## Also noted: the shared search sits outside `puzzles/`

The brief owns `src/overworld/dungeon/puzzles/grid-search.ts`, but the contract says that folder holds no helper files, and the registry's glob calls `default()` on every file in it, so a helper there throws. The search is at `src/overworld/dungeon/grid-search.ts` instead. dungeon-gimmicks-floor (ice) should import it from there.

## Floor rule (moved)

The floor rule from the dungeon-gimmicks review (puzzle doorways apart, a redraw when a room misses its band, the exit-doorway check) is in [dungeon-floor.change-request.md](dungeon-floor.change-request.md).

## Decision

Accepted, 2026-11-28: dungeon-victory-road adds `VICTORY_ROAD_THEMES` to `src/data/overworld/dungeon-floors.ts` (added to its brief). The shared search stays at `src/overworld/dungeon/grid-search.ts`; dungeon-gimmicks-floor imports it from there. No contract change.

# Change request: dungeon-puzzle v3 to v4

From dungeon-summit, 2026-11-29. Status: accepted (folded into the contract), 2026-11-29.

## Problem

The Summit draws its four floor themes from every registered theme. The registry answers `hasPuzzle(theme)` for one theme at a time but cannot list what it holds, so a caller would have to keep its own list of theme numbers.

## Change

```ts
// src/overworld/dungeon/puzzles/index.ts
getPuzzleThemes(): PuzzleTheme[] // every registered theme, Plain included, lowest first
```

- It loads the theme files as the other calls do, so a theme joins the list as its file lands.
- `drawSummitThemes(seedKey, getPuzzleThemes())` in `src/data/overworld/dungeon-summit.ts` leaves Plain out and shuffles the rest.

## Affected nodes

dungeon-summit. Any kind that draws from every theme.

## Contract tests

`test/overworld/dungeon/summit/plan.test.ts`: the list holds Plain and Victory Road's three, each answers `hasPuzzle`, and it is sorted.
