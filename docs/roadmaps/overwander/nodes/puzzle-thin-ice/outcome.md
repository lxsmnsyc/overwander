# Outcome: puzzle-thin-ice

## Built

- **Thin ice replaces the cracked floor.** `PuzzleTheme.Cracked` (7) keeps its id, `FloorTile.Cracked` is the thin ice tile, and the lair themes are unchanged. Files: `src/overworld/dungeon/puzzles/cracked.ts`, `src/canvas/dungeon/painters/cracked.ts`, `test/overworld/dungeon/puzzles/cracked.test.ts`.
- **Mainline rules** (Sootopolis Gym, checked against the strategy doc's list): a tile cracks when the walker steps off it; a step onto a cracked tile is a fall (`hasFallen`, read by the store as before, so the run drops a floor); the exit doorway holds the walker until every thin ice tile has cracked, the tile just left included. A blocked step changes nothing, so nothing cracks.
- **A room is a list.** A dense path runs from the entry (head) to the exit (tail) through the open cells of a rectangle of the room, each cell once; every cell off the path is rock. Rock comes first: 2x2 blocks are laid at random in the rectangle (never on a doorway, free to touch or overlap, so they make pillars, notches and ragged edges) until the room, cut rows and columns counted, is 10 to 30% rock, and the path is then drawn round them with `drawMaskedPath`. A room whose masks all fail is drawn over the whole rectangle (`drawDensePath`), then with long runs allowed. Rock in 2x2 blocks keeps the paired-wall rule; a test checks `hasPairedWalls` on every sample. The entry and every other path cell is thin ice; the exit cell is plain floor. A path over the straight-run limit is drawn again (limit `getDenseStraight(w, h)`, one more on floors above depth 4). The path is kept on `BuiltRoom.extra` as `ThinIce { path, total }`, and `solve` follows it. A room laid by hand (no `extra`) is solved by `searchRoom` over the walker's cell and broken tiles, capped at 60,000 states.
- **Parity.** A path covering a whole rectangle between two cells needs the chessboard colouring to agree. When the room's doorways rule the whole room out, the room cuts one or two rows or columns (never one holding a doorway) and those cells become rock, which the room's outer rock pairs.
- **Wrong turns.** A step from a cell of the list to a cell further down it (not the exit) is a wrong turn when it strands a tile. `findStrandingTurns(path, width, limit)` proves it from what the cells left must look like to be walked once (they join in one piece; a cell with one neighbour left is where the walk starts, so it is beside the walker, and only one is). The proof is sound, not complete, so a count is a floor. A list needs at least 3 such turns or it is drawn again; samples hold 20 to 50.
- **Size.** `size: [9, 13, 9, 13]`, one room per floor on the main path (49 to 169 cells before rock). The theme's `band` is the same at every depth (about 29 to 168 moves), since the layout draws the size and a solution is always one move per open tile.
- **Board.** `board-floor.ts` (shared, edited): `readBrokenTiles` also lists the exit doorways of thin ice rooms that are still shut (every room's but the walker's own, once its tiles have cracked), and the board lays `findCrackedMark('sealed')` on them. The painter has three looks: whole (pale blue pane with a fine crack), broken (dark water hole, lit edge) and sealed (dark plate with a bar). The render tool draws the route from `solve`, which now visits every tile.
- **`puzzle-tree.ts`**: `canCoverBetween` is exported (it was private), for the parity cuts. New `drawMaskedPath(rng, w, h, open, start, end, options)` covers the cells of a rectangle that `open` marks. Null unless the open cells join, no cell but an end has one neighbour, and the chessboard colouring balances between the ends (2x2 blocks keep it). The path is grown from `start` by extending onto free cells and rotating the tail, then the `drawDensePath` backbite mixing and steering (now one shared `settlePath`) shape it. `drawDensePath` draws the same as before.
- **Digest.** The floor digest for theme 7 in `floor-digests.test.ts` changed to `9bd9bf7b8bfdc1c5`; no other theme's did. `dungeon-floors.ts` is not edited.

## Tests

`cracked.test.ts`, 13 tests, 4 s:

- the contract over 50 seeds per depth (not 200: each room is a long walk);
- the hand room (a tile holds once, then drops), the exit shut until the last tile and `changed` naming the exit when it opens;
- 50 seeds per depth: path joins the doorways, each cell once, every other cell rock, thin ice count, no straight run past the limit, at least 3 wrong turns each proved;
- the solution replayed: no fall, the exit stood on only after the last move with every tile broken, and held one tile short;
- **no state is cut off from both ways out**: in 4 by 4 and 4 by 5 rooms every state is walked through `step` (a cap of 100,000, far above what they reach). Each reachable state either can still finish or has a broken tile beside it (a fall); the start is the one state that needs neither. Some states cannot finish (the wrong turns), and each turn `findStrandingTurns` names lands on one of them, which checks the proof against the exhaustive walk;
- rooms of the real size: 100 random non-falling walks of up to 300 steps from after each of 4 wrong turns, in 10 rooms; none reaches the exit, and each ends beside a broken tile;
- lair floors draw with thin ice rooms that solve and pass `checkFloor`;
- the game rules (`stepFloor`): in from the corridor, a step off the entry and back drops the walker, the whole list is walked, and the exit doorway leads out;
- the painter's three looks.

## For you: contract v6 changes

I did not edit `contracts/`. Proposed additions to [dungeon-puzzle](../../contracts/dungeon-puzzle.md):

- `ThinIce`, `readThinIce`, `countThinIce`, `isExitOpen(built, broken)`, `findStrandingTurns(path, width, limit?)`, `readCrackedState`, `hasFallen` exported from `puzzles/cracked.ts`; `hasCrackedTrap` is gone.
- `CrackedState { broken, fell }` is unchanged, so the store and its fixtures keep working. `FloorPuzzle.built.extra` for theme 7 is `ThinIce | null`.
- `canCoverBetween(w, h, start, end)` exported from `puzzle-tree.ts`.
- The cracked theme's `size` is `[9, 13, 9, 13]` and its `band` ignores depth.
- A theme's state may be walked without a state cap when each state after the first has a way out by its own structure (here, the cracked tile the walker came from). `contract.ts` needed no change: `expectPuzzleContract` is enough for the contract, and the "every state finishes or falls" check lives in `cracked.test.ts` because `expectWingContract` is for wings and its `reachBack` goal is only the exit.

## Open

- A tile the walker has left looks whole again once the walker is out of the room, and its exit looks shut: the board reads the room's state only while the walker stands in it (as for the old cracked floor).
- A wrong turn is proved to strand, but the room does not say so until the walker finds no way on; the way out is the fall.
- The rest of the full state space is not walked in rooms of the real size (self-avoiding walks over 100 cells); the invariant rests on the structural argument and the small-room walk.
- Depth does not change the room (its size comes from the layout): only the straight-run limit differs, by one, above depth 4.

## Renders

Depths 0, 3, 6, 7 from `RENDER_DEPTHS=0,3,6,7 pnpm puzzles:render`: depth 0 is 9 by 11 (81 cells), depth 3 is 11 by 12 (132 cells), depth 6 is 13 by 13 (169 cells), depth 7 is 12 by 9 (108 cells). Each route covers every open tile; rock share of the samples: depth 0 about 18% (two cut columns, no pillar since the cut already passes 10%), depth 3 about 12% (one 2x2 pillar and a cut column), depth 6 about 17%, depth 7 about 17%. Over 300 sampled rooms the share ran 8 to 34%, median 18%.
