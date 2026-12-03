# Outcome: puzzle-ramps

## Built

Phase 1 replaced the ledge generator with a graph-built ramp room (commit 04c3acaf5). Phase 2 made it 3D and finished the node.

Generator (`src/overworld/dungeon/puzzles/ledges.ts`):
- Slots are cut with a two-cell void between them (`GAP`), and a ramp is now two cells long, hopped whole in one move (the hop rule `moveLedges` is kept, extended over every cell of the ramp).
- A decoy always leaves toward the exit when it can, so the true chain is not the only ramp that points forward.
- No two ramps join the same pair of pieces: the direct straight-back fallback is gone, so a straight-back ramp never stands beside a chain ramp.
- Room size is now 23 to 25 by 17 to 19 cells (the shorter size could not hold a chain of 6 with ramps this long).
- Search is held to one shared budget per room (`ROOM_BUDGET`), so a bad pair of doorways ends fast.
- Reward: a reward platform holds a stash on a cell off every walk. `PuzzleRoomSpec.stashes` is new, and `floor.ts` turns each into a real `FloorStash` (`branch: false`), opened by facing it with the existing claim path (`claimDungeonStash`). No painted coin.

3D, in both renderers, through the board's own level machinery:
- Used: `BoardGround.level` (void cells lie `LEDGE_DROP` = 3 levels down, ramp cells rise by fractions of a level), the terrace cliff painting for the plank edges, and the heightfield of `board-scene.ts` for the laid-back WebGL board. The canvas fallback (`chunk-view`) lifts each cell by `level * TERRACE_LIFT`, so it shows the same drop and rise with no new drawing code.
- Added: `BoardGround.corner` and `CellLook.corner` (optional): the height of a cell's top left corner in levels, where the board's rule (lowest of the four cells) is not it. The rule would sink a narrow plank's edge into the void. The ledge rooms name their corners: planks stay at one level, a point with void on all four sides lies at the bottom, ramp points rise `RAMP_RISE` (0.5) toward the way they are crossed. `board-scene.ts` reads it in `sunken`.
- The void's skirts slope from the plank edge to the floor of the chasm. There are no separate posts or beams: planks show their thickness through the cliff face the level step gets, and the chasm is dark (the void mark shadows toward each walkway).
- Flat board and phone: no standing geometry. Ramp marks are bolder (a broad chevron with a bright edge on every ramp cell), planks keep a dark edge toward the void, and the void is a dark deep field.

## Tests

- `ledges.test.ts` rewritten: 30 seeds per depth for solvable rooms, no softlock (every reached cell still reaches the exit), every decoy returning, no two ramps on one pair, chain length growing with depth, one walkable level (plank, ramp or void only), reward reachable, the board's chasm, ramps and a stash per reward, and the real Victory Road floors in band. Passes (7).
- Build time over 3000 rooms of random doorway pairs: average about 1 ms, worst under 25 ms after warm-up (limit 50 ms).
- `walls.test.ts` theme 9 3.2 s, `stairs.test.ts` theme 9 3.5 s, `puzzle-state.test.ts` theme 9 0.3 s: normal (other themes take up to 25 s in walls).
- `pnpm typecheck` clean. `oxlint` on touched files exit 0. `oxfmt` run.

## Digests

Ledges (theme 9): `afaa36ce58abc139` -> `24078c55f2feff2c`. Every other digest in `floor-digests.test.ts` is unchanged (15 of 16 passed before the update).

## Renders

`renders/after3d-1.png` to `after3d-4.png` (windows k=4, 43, 17, 6) at 1440x900 with no brightness filter, and `after3d-phone.png` at 390x844 (window 43). The rooms are larger than one screen on the laid-back board, so each shows the room from its middle. The reward stash was not seen in the shots.

## For the maintainer

- The chasm is near-black. Say if it should be lighter.
- The scratch tools (`vitest.ramps.ts`, `ramps.run.ts`) were removed from the repo.
