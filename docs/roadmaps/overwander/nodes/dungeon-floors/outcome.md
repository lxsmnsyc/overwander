# Outcome: dungeon-floors

## Built

- `src/overworld/dungeon/floor.ts`: the types of the dungeon-floor contract (`FloorRequest`, `FoeSpec`, `Floor`, `FloorRoom`, `FloorFoe`, `FloorStash`, `FloorPuzzle`, `FloorDoor`, `FloorDoorKind`, `Rect`) and:
  - `generateFloor(request)`: pure, seeded with `AleaRNG` from `${seedKey}:${floor}:${attempt}`. Draws up to `FLOOR_TRIES` (12) times, each first with odd room sizes and one-cell corridors, then in whole blocks; returns the first draw that passes `checkFloor`, else a plain maze.
  - `ladderFloor(request)`: a 13x13 floor holding one 9x9 room (role `guard`). The entry is at the foot, the guard before the stairs at the head, and up to 2 room fights to the sides. A `boss` takes the stairs' cell and `stairs` is null.
  - Re-exports `FloorTile`, `Direction`, `moveCell`, `isTile`, `turnBack` from `src/data/overworld/dungeon-floors.ts`.
- `src/overworld/dungeon/plan.ts` (`planFloor`): the path plan over the partition's leaves. The main path has 4 to 6 rooms on floors 0 and 1, 6 to 8 on 2 and 3, and 8 to 10 deeper. Gate puzzles sit on it (1 early, 2 deeper, never side by side), with the guard room last. Side branches end in a stash, a trainer or a key. On floors 2 and up, one branch puzzle (gate false) guards a stash room. Each floor has 1 or 2 loops (direct, or a detour through a free room), never round a gate and never into the guard room.
- `src/overworld/dungeon/layout.ts`: `partitionFloor` (binary partition in blocks), `findNeighbours`, `placeRoom` (rooms 5x5 to 9x7, puzzle rooms 8x7 to 11x9), `rollInt`, `shuffle`.
- `src/overworld/dungeon/corridors.ts`: `BlockGrid`, `routeCorridor` (search over block and heading: straight style pays 8 per bend, wandering pays 1 plus per-block noise), `carveCorridor` (two cells wide, or one along a line), `Corridor` and `Doorway`.
- `src/overworld/dungeon/contents.ts` (`placeContents`): the entry is the first room's centre. The stairs take the guard room's corner farthest from its doorway, with the guard in front, facing the doorway. Up to 2 room fights (`room` and `horde` together) go to trainer branch ends first, then to plain path rooms. A `room` foe stands at its room's doorway and faces down the corridor; its sight is the straight run of corridor cells, at most `SIGHT_MAX` (4). A `horde` stands in the room's centre with sight 0. Stashes and keys sit in the far corner of their dead-end room. Locks (`Door` tile) and cut, smash and surf blocks (`Block` tile) cover the middle block of a branch's corridor.
- `src/overworld/dungeon/solver.ts`: `checkFloor(floor)` walks from the entry to the goal with every door at its default, picking up keys. Each puzzle room is crossed only as a link from `entry` to `exit` once its theme's `solve` passes, at the cost of the solution's length. It also fails a floor whose rock is not paired, or whose gate puzzle can be walked round. `hasPairedWalls(tiles, width, height)` and `getFloorGoal(floor)` (the stairs, or the boss on the last floor) live here too.
- `src/overworld/dungeon/puzzles/index.ts`: `PuzzleTheme`, `PuzzleState`, `PuzzleRoom`, `BuiltRoom`, `PuzzleStep`, `PuzzleRoomSpec`, `registerPuzzle`, `getPuzzle`, `hasPuzzle`, and `searchRoom` (a breadth-first search over a room's states through `step`, for themes to reuse). Themes load by `import.meta.glob('./*.ts', { eager: true })`.
- `src/overworld/dungeon/puzzles/plain.ts`: `PuzzleTheme.Plain`, an empty room. `solve` is the walk from entry to exit, band `[0, 400]`.
- `src/data/overworld/dungeon-floors.ts`: `FloorTile`, `Direction`, the cell helpers, `FloorKind` and `LAIR_KIND`, `FLOOR_TRIES`, `SIGHT_MAX`, `ROOM_FIGHTS_MAX`, the room and leaf sizes, `getFloorShape(floor)`, `getCorridorStyle(kind)`.
- `test/dungeon/fixture-floors.ts`: `ladderFixture()` (via `ladderFloor`) and `corridorFixture()` (hand-built: two 5x5 rooms joined by a one-cell corridor, a `room` foe at the second room's doorway with sight 4, one stash, the stairs).
- Tests: `test/overworld/dungeon/floor.contract.test.ts`, `fallback.test.ts`, `plan.test.ts` (path bands per depth, loops, straight against wandering bends), `solver.test.ts` (hand-built floors `checkFloor` must reject, one per rule), `puzzles/plain.test.ts`, and `puzzles/contract.ts` (default export `expectPuzzleContract(spec)`).
- `walkFloor(floor)` in `solver.ts`: the solver walk's distance to every cell, -1 where it does not reach.
- One `guard` and one `boss` at most per floor, in every generator; extras are dropped.
- Change requests: `contracts/dungeon-floor.change-request.md`, `contracts/dungeon-puzzle.change-request.md`.

## Deviations

- Contract shapes adjusted as written in the two change requests:
  - `build` takes a `PuzzleRoom` (the rect plus its `entry` and `exit` cells).
  - `solve` returns the moves, not a count.
  - `FloorPuzzle` carries `built`.
  - `FloorRequest` has an optional `style`, and `stairs` is null when a `boss` is in `foes`.
  - Hordes count toward the 2 room fights.
  - Theme files default-export a factory instead of calling `registerPuzzle`.
  - `expectPuzzleContract` is a default export.
- `FloorTile` and `Direction` are defined in `src/data/overworld/dungeon-floors.ts` and re-exported from `floor.ts`, so the contract's import path still works. The reason: oxlint `import/no-cycle`.
- `FloorRequest.kind` is `FloorKind` (a number), standing in for `DungeonKind`, which dungeon-runs has not added yet.
- No file outside the owned paths was touched, apart from the two change requests.

## Stubs left

- `FloorKind` and `LAIR_KIND` in `src/data/overworld/dungeon-floors.ts` stand in for `DungeonKind`. When dungeon-runs lands `src/model/dungeon-record.ts`, retype `FloorRequest.kind` and `getCorridorStyle` to it.
- A floor whose theme is not registered yet is built with `Plain` rooms (`hasPuzzle` check in `drawFloor`), until the puzzle-room nodes land.

## Gotchas

- Every file in `src/overworld/dungeon/puzzles/` other than `index.ts` must default-export `() => PuzzleRoomSpec`. A helper file there breaks the registry; put helpers elsewhere.
- Puzzle themes write into the whole floor's `tiles` inside their rect only, and must keep rock as 2x2 blocks. `checkFloor` rejects a floor whose rock is not paired, and the draw is redone.
- A puzzle room has exactly two doorway cells: its corridors are one cell wide where they meet it, so the rim just outside its rect holds two open cells, one beside `room.entry` and one beside `room.exit`. The contract test checks this on every seed. Corridors elsewhere may be two wide.
- Every corridor opens only into its own two rooms, so the room graph in the cells is the plan's graph.
- `checkFloor` never walks inside a puzzle room: it crosses only through the `entry` to `exit` link, and only forward.
- Foe sight is the cells straight ahead from `cell` along `facing`, for `sight` cells. It never covers the entry or another foe; the contract test checks this on every seed.
- Floor sizes vary per draw: the floor is cropped to its used blocks plus 2 cells of rock, and width and height are always even.
- Import `FloorTile` from `floor.ts` or the data file. Compare tile bytes with `isTile(tiles, cell, tile)`: oxlint flags `tiles[c] === FloorTile.X` as an unsafe enum comparison.
- Module-level code in the dungeon files must not read enums from a file that sits in an import cycle with it. The data file has no imports, so it is safe.

## Proposed learnings

- Lay out anything with paired rock on a 2x2 block grid, so the pairing holds by construction and finer cuts are tried and checked after | the paired-wall rule fails easily on free cell layouts | src/overworld/dungeon | yes (`hasPairedWalls` in the contract test)
- Registries loaded by an eager `import.meta.glob` take factories, not side-effect registration | the globbed module evaluates before the registry's own bindings | src/overworld/dungeon/puzzles | yes (`plain.test.ts` reads the theme through the glob)

## Verification

- `pnpm exec vitest run test/overworld/dungeon`: 5 files, 22 tests pass (about 12 s). Covers 500 seeds at each of 8 depths, half hideout (straight) and half lair (wandering), one in five without a theme. Each floor passes `checkFloor` and the paired-rock check. No foe stands in another's sight, and none sees the entry. Foe ids are unique, with at most 2 room fights. Floors are equal byte for byte for the same input. Each floor has 1 or 2 loops, every key and lock is reached by the walk, and each puzzle room has exactly two doorway cells. Fewer than 2% may be mazes; 5 of 4000 were in a scratch count. The main path stays in its depth band (4 to 6, 6 to 8, 8 to 10) over 300 plans a depth. Wandering routes bend more than twice as often as straight ones. Each `checkFloor` rule has a hand-built floor it must reject (a gate with a way round, a lock with its key behind it, a block on the main path, one unpaired rock cell, unreachable stairs), and deleting the gate check, the lock check or the `closed` gate each fails a test (checked by mutation). An unsolvable stub theme gives the maze, which passes `checkFloor`. Generation runs with `Math.random` and `Date.now` stubbed to throw. A source scan finds no Solid, component, `server-only` or clock imports. The Plain theme passes `expectPuzzleContract`.
- `pnpm typecheck`: pass.
- `rtk proxy pnpm exec oxlint src test`: exit 0, no findings in the node's files.
- The full `pnpm test` was not run (the reviewer runs it).

## Size

- Estimated L, actual L. About 2150 source lines against an estimate of 1000 with tests. The block grid, corridor routing and crop added more than expected, but no split was needed.
- Risk estimated medium, measured low. Nothing outside the node's own folder uses this code yet, and it is pure and fully seeded.
