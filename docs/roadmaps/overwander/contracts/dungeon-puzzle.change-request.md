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
