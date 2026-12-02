# Outcome: dungeon-wall-minimum

## Built

- **Walls at least 3x3.** `src/overworld/dungeon/walls.ts` holds `findThinIslands` (rock joined side to side that touches neither the grid edge nor other rock, with no 3x3 square in it) and `mendWalls`. Rock joined to the floor's outer rock was already wide enough to draw a flat top, so an island is what draws as a pyramid (a 2x2 block, or a 2-wide strip standing alone). An island inside a puzzle room is widened with the room's plain floor (the 8 cheapest 3x3 squares over it, never over a doorway, the start, a door or a kept cell) or opened to that floor; the first change kept is one whose puzzle still solves inside the depth's band and whose solution still walks to the exit through the theme's own `step` (a theme that keeps cell lists of its own, thin ice for one, fails that walk when a cell on its path is walled). An island between corridors is widened only, with corridor floor outside every room, and only where the open cells keep their number of parts and the corridors their number of runs, so none is cut or joined (the contract test counts loops by those runs). An island with no accepted change returns null, and `generateFloor` draws the floor again as it does for any failed draw. `mendWalls` runs in `drawFloor` after `placeContents` (a block door carved into rock can leave an island; the entry, stairs, foes with their lines of sight, stashes and door cells are never changed) and at the end of `drawWing` (`src/overworld/dungeon/floor.ts`).
- **Wall sides are rock only.** Cause: a wall is a `bare` `wall` cell a level up, ringed by the biome's `face` tile and, on the laid-back board, always the ring's bottom row (`layersAt`, `src/canvas/overworld/terrain-cell.ts`, the `cliffs` step). The bottom row's first 6 pixel rows are the plateau's fill edge (the grass lip, sand rim or snow cap), stretched down the wall's slope with the rock. Inside corners also picked the corner piece, whose tile is mostly plateau. Now a wall cell on the laid-back board (`standing` and `look.role === 'wall'`) always takes the bottom row (`n: true, s: false`) and `Terrain.wall` (`src/canvas/overworld/terrain-tiles.ts`) cuts the 6 lip rows off and stretches the rock rows over them (`WALL_LIP`). Both renderers draw through `terrainCell`, so WebGL (`src/canvas/three/board-scene.ts`) and the 2D canvas fallback (`chunk-view/index.ts`) share it. The flat board and ground cliffs (an overworld terrace, a dungeon ledge) are unchanged: the lip stays on the top edge of the flat ring and on a ledge's cliff. The same rule now applies to cave rock in the overworld, which is the same `bare` wall cell.

## Interpretation

"Wall component" is read as an island (see above). A 2-wide wall between two corridors or rooms is joined to the floor's outer rock and is not touched; the layout builds in 2-cell blocks, so making every wall 3 thick would redraw every floor. Say if the brief meant that.

## Tests

- `test/overworld/dungeon/walls.test.ts`: the island finder on a hand grid, and for `null` plus every registered theme, 8 depths x 30 seeds (240 floors each): no island under 3x3 and `checkFloor` ok; ladder floors too. The existing `test/overworld/dungeon` (341 tests), `test/game/dungeon` and `test/model/dungeon-record.fake.test.ts` pass. The `test/db` dungeon files were not run (they need the database).
- `test/canvas/overworld/terrain-cell.test.ts`: a wall's face lay is the bottom row on all four sides and corners; a ground step and the flat board keep the plain ring.
- Before the change, 6 to 30 of 30 sampled floors per theme had an island (Pads, Barriers and Clues had none). After it, none, and no floor went unsolved. The fallback maze rate in `floor.contract.test.ts` stays under its 2% limit.

## Digests changed

`test/overworld/dungeon/floor-digests.test.ts`: the digest is per theme (six floors), so it shows which themes changed, not which floor. Changed: no theme (null), Plain (0), Ice (1), Boulders (2), Gates (3), Conveyors (5), Cracked (7), Dark (8), Ledges (9), Stones (10), Currents (12). Unchanged: Pads (4), Barriers (6), Clues (11).

## Renders

`docs/roadmaps/overwander/nodes/dungeon-wall-minimum/renders/`: `before-` and `after-` for `grass`, `sand`, `ice`, `cave`, from `/demo/board` (Desktop screen, Ledge rooms). No dungeon look uses a grass, sand or ice rock yet, so the demo's `STONE` look was patched temporarily (not committed) to Temperate Forest, Desert and Glacier for those; cave is the shipped Mountain look. The after shots were taken before the wall mend, so they show the old floor layout with the new face texture; the layout fix is covered by the tests, not by a render. After: the wall faces are rock to the top edge with no lip scallops; the half-height ledge cliff keeps its lip on purpose.

## For the maintainer

- Floors of existing runs change shape for the themes listed above (same seed, different floor), which is the intended cost.
- A new theme that keeps cells of its own in `built.extra` is protected by the solution walk in `isSolvable`, not by the cells it names, so a theme whose solver cannot notice a walled cell could be walled over.
- Checks: `pnpm typecheck`, oxlint (exit 0) and the tests above on touched files.
