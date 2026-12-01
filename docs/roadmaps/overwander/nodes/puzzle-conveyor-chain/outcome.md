# Outcome: puzzle-conveyor-chain

## Built

- **Rules** (Rocket Hideout spin tiles). The room is a field of arrows, as an ice room is a field of ice. A step onto an arrow throws the walker: they are carried cell by cell the way each arrow points (the next arrow takes hold and sends them its own way) until the next cell is rock or the rim, or they enter a stop tile or a doorway, which end the ride. The walker cannot steer during a ride. Plain floor in a ride is passed over (only the two doorways are plain floor in a drawn room). A step onto a stop or a doorway is one cell. Only stops and doorways are footing, so a walker can only step between stops that touch. A spinner turns a quarter clockwise on each landing and then throws as an arrow does; the turns stay on `PuzzleState.extra.turns`. A ride that never ends stops where `w * h * 2` cells have run (`Ride.looped`); no drawn room holds one.
- **New tile `FloorTile.Stop = 21`** (the only edit to `src/data/overworld/dungeon-floors.ts`, one line, append-only). Painter: rust plate with a pale square (`findStopMark`, `readStopPixel`); `board-floor.ts` (shared, edited) lays the mark. The brief said "the room's open floor is the stops"; with arrows as the floor, stops are the stands, as rocks are in an ice room.
- **A room is drawn as ice is** (`ice.ts`'s method): the solution first, as a list of rides from the entry to the exit, in a 15 to 20 cell room (`size: [15, 20, 15, 20]`, one room per floor). Each ride is a throw from a stop onto an arrow beside it (the arrow may point any way), 1 to 3 legs of 3 to 10 arrow cells along its way (a bend is an arrow with the new direction), and a stop where it lands (a block of rock just past it in 3 of 10 draws). `3 + depth/2` rides (plus 0 or 1). The last ride is fitted to the exit: straight along the exit's line, or across it and turned onto it by an arrow. Cells of one ride are never another's. No footing: every move of the list is a throw. Some bends are spinners (about half the rooms from depth 1, one or two), set to point the listed way on the first landing.
- **The rest is a field.** A few rock blocks, then every other cell is a stop (7% of them) or an arrow pointing a random way that is not into rock or off the rim. Each loop of arrows with no stop is broken by turning one of its cells into a stop (`fillField`). That leaves stops at 14 to 17% of the room and arrows 78 to 80%, rock 4 to 6%.
- **One shortest way.** `readGrid` searches the walker's cell and spinner turns (at most 6,400 states) and counts shortest ways. `editLoose` closes shortcuts and second ways the way ice's `closeShortcuts` does: each round it tries `EDIT_TRIES` changes to loose cells (an arrow's way, an arrow into a stop, a stop into an arrow) and keeps the one that rates the way best (`rateWay`: the list's length with no second way of it). A layout the edits cannot close is drawn again. Route cells are never changed.
- **No trap, no endless ride.** From either doorway no reachable state is cut off from both doorways (`readConveyorRoom`). `mendConveyorTraps` mends traps by the same loose-cell changes, near the cells they stand on, keeping the list the one shortest way. Any ride that never ends (`loops` from either doorway, and `hasArrowLoop` for a loop of arrows with no stop, checked after every change) rejects the room. Changes to loose cells never point an arrow into rock or off the rim, so a ride never ends standing on an arrow, and loop breaking never touches the route's cells. `CONVEYORS_REGRET` is 3: some wrong throw adds 3 or more steps to the way still to go.
- **No walking round.** The stops are 14 to 17% of the room, scattered, so single steps join only small groups: islands (stops joined by single steps, with the doorways) hold at most 8 cells in the samples, and no island holds both doorways (`isIslandsSmall`, limit `ISLAND_MAX` 12). Every move between islands is a ride.
- **Tempting wrong throws.** Every stand of the route has 1 to 3 arrows beside it whose rides land somewhere else. In the depth 3 render sample, from IN a throw east lands on a stop 2 cells along, 3 moves worse than the way.
- **Draws and the fallback.** Up to 900 lists are drawn, none needed more than 300 in the samples, so no room is eased. The list may be one ride shorter after 300 draws and two after 600 (never under 3 rides); the band is `[max(3, rides - 2), rides + 1]` in moves. The last resort is a bare room (no arrow, solves by walking, outside the band); the tests pin that it never fires over the sampled seeds.
- **Render tool.** `render.run.ts` draws a conveyor route ride by ride along the cells passed (`readRidePath`, bends and all), numbers each landing, and marks stops with a small square.
- **Removed:** `isLaneRidden`; the earlier islands-of-rock machinery.

## Per depth (50 samples each, 15 to 20 cell rooms)

| depth | rides = moves | rooms with spinners | stops | arrows | rock |
| --- | --- | --- | --- | --- | --- |
| 0 | 3.4 | 0 | 17.1% | 78.2% | 4.1% |
| 1 | 3.4 | 22 | 17.0% | 78.2% | 4.1% |
| 2 | 4.3 | 28 | 16.2% | 78.7% | 4.4% |
| 3 | 4.3 | 27 | 15.6% | 79.0% | 4.8% |
| 4 | 5.3 | 30 | 15.0% | 78.6% | 5.8% |
| 5 | 5.3 | 34 | 14.4% | 79.7% | 5.2% |
| 6 | 6.2 | 26 | 14.0% | 79.5% | 6.0% |
| 7 | 6.2 | 25 | 14.5% | 78.9% | 5.8% |

Shares are of the whole room including the doorways (spinners count as arrows); the first row's min to max range is dropped, since the shares moved by under 0.3 points after the review fixes. Biggest island in any sample: 8 cells. Floor digest for theme 5 in `floor-digests.test.ts` is `29e89f988cbeb958`; no other theme's changed.

## Tests

`conveyors.test.ts`, 17 tests, about 25 s:

- the contract over 50 seeds per depth 0 to 7 (not 200);
- hand rooms (rows of text): a ride over floor to rock, to a stop, to the rim, to a doorway; a chain of two arrows with the arrival handed to the walk; a ring of arrows; a spinner on two visits; the store path (`stepFloor`);
- a pocket of rock whose only way out is the arrow into it: `readConveyorRoom` finds the trap and `mendConveyorTraps` clears it;
- 400 sampled rooms: shortest way in the band, the only one of its length, at least 3 throws, no run of plain steps past 3, a wrong arrow beside a stand, no walk of single steps joins the doorways and no island over 12 cells, regret at least 3, no trap from either doorway, and a spinner room's way turns a spinner;
- 400 sampled rooms: stops 8 to 25% and arrows over 55% of the room, no ride that never ends;
- the fallback never fires and no draw needed an easing;
- every state of 40 rooms walked through `step` (`walkRoom`): same length, no trap, regret.

## For you: contract changes

I did not edit `contracts/`. Proposed for [dungeon-puzzle](../../contracts/dungeon-puzzle.md):

- `FloorTile.Stop = 21`, drawn by the conveyors painter. Any theme may use it as a tile a ride ends on.
- The conveyors theme: `size: [15, 20, 15, 20]`, `tiles: [Arrow, Spinner, Stop]`, `band(depth)` is `[max(3, 3 + depth/2 - 2), 3 + depth/2 + 1]`.
- Exports from `puzzles/conveyors.ts`: `drawConveyorRoom`, `drawConveyorLayout`, `readConveyorGrid`, `readConveyorRoom`, `readGrid`, `mendConveyorTraps(rng, grid, loose, length | null)`, `createConveyorGrid`, `readRidePath`, `getConveyorRides`, `findIslands`, `isIslandsSmall`, `ISLAND_MAX`, the kind constants, and the unchanged `readArrowDirection`, `readSpinnerFacing`, `readSpinnerTurns`, `hasSpinners`, `findConveyorRegret`. `isLaneRidden` is gone.

## Open

- Rides of a drawn room never cross plain floor, so that part of the rule is only exercised by hand rooms.
- Wrong throws land on a stop within a few cells, so the cost of one is 1 to 3 moves; a bigger penalty would need the field to lead farther.
- Stops are drawn as a plate and arrows as small triangles; the board is untried in a browser (only rules, store path and render were checked).
