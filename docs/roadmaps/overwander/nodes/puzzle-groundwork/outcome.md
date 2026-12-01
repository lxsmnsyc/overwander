# Outcome: puzzle-groundwork

## Built

- **Room size per theme.** `PuzzleRoomSpec.size?: RoomSize` (`[minW, maxW, minH, maxH]`, type in `layout.ts`), read through `getPuzzleSize(spec)`, which falls back to `PUZZLE_ROOM`. A sized theme gets one puzzle room per floor, a gate on the main path. `partitionAround` in `layout.ts` takes out a leaf for the largest room plus a block of rock before the partition; `planFloor` (options `puzzleSize`, `reserved`) forces the path through it and adds no branch puzzle. `canHoldPuzzle` and `placeRoom` take the size. A 16 to 20 by 15 to 20 stand-in gets rooms in range on floors 1, 3 and 5.
- **Floor-level variant, `wing`.** `PuzzleRoomSpec.wing?: PuzzleWingSpec` with `rooms(depth)` and `build(rng, wing, depth, tiles, width)`. `drawWing` in `floor.ts` lays out sealed rooms with no corridors: room 0 entry, room 1 exit (stairs), the theme's `puzzle` rooms, a `fight` dead end per room fight and `stash` dead ends. Foes and stashes are placed first and listed in each `WingRoom.keep`. The floor holds one gate puzzle whose `built.room` is the `PuzzleWing` (rectangle = whole floor, `entry` = floor entry, `exit` = stairs or boss cell), so `checkFloor`, `solve` and `step` work unchanged. `isWing(room)` tells a wing from a room.
- **Builders**, `src/overworld/dungeon/puzzle-tree.ts`: `drawTree(rng, { spine, branches?, leaves? })` (exit is the last spine node and always a leaf; `leaves` nodes never get children), `drawList(count)`, `isLeaf`, `drawDensePath(rng, w, h, start, end, { straight?, tries? })` (every cell of the rectangle once, by backbite moves; null when the chessboard colouring rules the ends out), `getDenseStraight(w, h)`, `measureStraightRun(path)`.
- **Render tool.** `pnpm puzzles:render <dir>` writes `<dir>/<theme>.png` per registered theme plus `test-sized.png` and `test-wing.png`: depths 0, 3 and 6 side by side, route in green (jumps and rides dashed), IN/OUT, arrows, spinners, pads with dashed link curves, boulders, boulder barriers, gate arms, ledge levels and ramps, barrier A/B, switches, cracked tiles, and for wings the foes (T, H, G, B) and stashes. Files: `scripts/dungeon/render-puzzles.ts`, `vitest.render.ts`, `test/overworld/dungeon/puzzles/render.run.ts`. Not part of `pnpm test`.
- **Walker and store.** `createFloorWalk` starts inside the wing; the theme's `step` drives moves across it; a move onto an unbeaten foe is held, and a horde, room fight or guard engages (`contact`); the partner trail stands behind the walker; the stairs and stashes fire inside a wing (`isWingAt`). A rules test walks the stand-in wing from the entry to the stairs through `stepFloor`, meeting a room fight on the way.
- **Wing room sizes.** A wing theme with `size` gets a leaf kept whole per theme room (`partitionAround(..., count)`). `registerPuzzle` and the registry throw on a size past the first floor (56 by 44 cells). `expectWingContract` throws when a floor fell back to the maze, and when its state walk passes 100,000 states.
- **Tests.** `test/overworld/dungeon/floor-digests.test.ts` (66 floors pinned before the change, unchanged after), `test/overworld/dungeon/puzzle-tree.test.ts`, `test/overworld/dungeon/puzzles/groundwork.test.ts`, stand-ins in `test/overworld/dungeon/puzzles/fixture-themes.ts` (theme numbers 100 and 101; the wing has rooms of 15 to 18 cells a side). `contract.ts` gains `expectWingContract(spec, seeds = 40)`, and `expectPuzzleContract` draws rooms in the theme's own size range (same draws as before for unsized themes).

## Contract v5

[dungeon-puzzle](../../contracts/dungeon-puzzle.md): `size` and `wing` on `PuzzleRoomSpec`; `WingRole`, `WingRoom`, `PuzzleWing`, `PuzzleWingSpec`, `getPuzzleSize`, `isWing`; the builders; `expectWingContract`; the render command. Existing themes unchanged.

## For the theme nodes

- A big room: set `size: [15, 20, 15, 20]` (say) on the spec. Rooms are still built by `build` between two doorways. Search caps are the theme's own.
- A floor-level theme: add `wing: { rooms, build }`. Build the room graph with `drawTree` (entry room as root, exit room at the spine's end, stash and fight rooms as `leaves`), lay the theme's moves on each edge, leave every `keep` cell plain, put pad pairs or similar in `built.extra`. Check it with `expectWingContract(spec)`. `createWingTestPuzzle` in `fixture-themes.ts` is a 150-line example.
- Thin ice: `drawDensePath` on the room (or a rectangle inside it) gives the path; cells off it become rock.
- Show rooms: `pnpm puzzles:render /some/dir`.

## Open

- A sized theme gets one room per floor; more would need more reserved leaves.
- `drawDensePath` covers a full rectangle, not an arbitrary region mask; "thin corridor" is measured as the longest straight run.
- Wing rooms other than `puzzle` take `PLAIN_ROOM` sizes; wing floors are sparse on the deeper, larger floor shapes.
- A sized wing fits two or three rooms of 20 cells a side on the first floor; more, and the floor falls back to the maze (the contract test says so).
- The board and painters draw a whole-floor puzzle untried in a browser; only the rules and store paths are tested.

## Checks

`check-touched.sh batch/overwander --no-db` after review round 1: typecheck exit 0, oxlint exit 0 (17 touched TS files), related tests 118 files, 1113 tests passed.
