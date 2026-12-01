# Outcome: puzzle-currents

The conveyor puzzle drawn as water.

## Built

- **Rules.** The room is a field of moving water, as a conveyor room is a field of arrows. Each `Current` cell has a flow direction. A step onto a current carries the walker cell by cell the way each cell flows (the next cell takes hold and sends them its own way) until the next cell is rock or the rim, or they enter a `Sandbar` or a doorway. The walker cannot steer during a ride. Footing is only sandbars and doorways, and a step onto footing is one cell. Rock stands in the water as an obstacle that ends a ride. There is no calm water and there are no spinners.
- **Tiles and theme.** `PuzzleTheme.Currents = 12`, `FloorTile.Current = 24`, `FloorTile.Sandbar = 25`. Each current's way is kept on `built.extra.currents` (cell, then direction), as conveyors keep theirs on `arrows`; both read through `readLaneDirection`. Size `[17, 20, 17, 20]`. Contract v11. Every existing lair seed draws its floor themes again.
- **Shared with conveyors.** All of it lives in `conveyors.ts`, run in a `ConveyorStyle` (`CONVEYORS_STYLE`, `CURRENTS_STYLE`): the grid, the ride, the searches (shortest way, ways counted, traps, regret), the list drawing, field fill, loop breaking, shortcut closing, trap mending and the island guard. A style names the tiles and `extra` key, how many legs a ride bends through, the longest leg, the stop share, whether spinners exist, and `wanderMax`. `currents.ts` is the spec, calling `buildConveyorRoom` with the currents style. The conveyors floor digest and the conveyors tests are unchanged.
- **What differs.** Rides bend through 2 to 4 legs of up to 12 cells (conveyors: 1 to 3 legs of up to 10), so a ride spans a good part of the room and the room reads as streams with a few sandbars between them. Sandbars are 6% of loose cells at the start. Rides on the solution follow `3 + floor(depth / 2)` as conveyors do (at least 3). `readWanderRate` works out exactly the share of random walks of twice the list's moves that reach the exit, and a layout over 20% is drawn again.
- **Board.** `painters/currents.ts` lays a current as blue water with foam chevrons pointing the way it flows and no bank, and a sandbar as a sand bank in the water. Rock is the board's wall.
- **Render tool.** `render.run.ts` draws the chevrons and the ride route numbered; for currents it also writes `depth3.png` and `overview.png`.

## Measured

- Random walks of twice the shortest way reaching the exit: 13.7% on average at depths 3, 5 and 7 (conveyors: 35%).
- Layouts drawn per room: 4 to 12 at depth 0 and 1 (avg), up to about 215 at depth 7, with a cap of 900 and a fewer-ride fallback.
- A depth 3 sample takes 5 moves, all rides, of 15 to 20 cells each.

## The assertions (all over 50 seeds per depth 0 to 7)

One shortest way, inside the band, from either doorway. At least 3 rides from depth 3, each averaging at least 4 current cells. No walk of single steps between sandbars joins the doorways and no island passes `ISLAND_MAX`. Regret at least `CONVEYORS_REGRET`, no state cut off from both doorways, no ride without end. No plain floor in the field, sandbars between 4% and 25%. Every current cell the route crosses is load-bearing (made a sandbar or rock, the ride no longer lands where the way needs it). Random walks stay under the cap. `expectPuzzleContract` passes. The floor digest for theme 12 is updated.
