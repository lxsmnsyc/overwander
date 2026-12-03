# Log: puzzle-ramps

## Phase 1 (2026-12-03): generator and 4 samples

### What was built

- `src/overworld/dungeon/puzzles/ledges.ts` is rewritten as a graph-built generator (the one-way-lips search is gone). Same theme id, `PuzzleTheme.Ledges`. The room is one level: plank pieces over void, joined by one-way ramps.
- Two tiles are new, appended to `FloorTile`: `Void = 26` (the walker cannot enter it) and `Plank = 27` (what is walked). `Ledge` stays the ramp tile. The theme now has its own size, 15 to 17 by 11 to 13 cells, so a floor holds one ledge room on its main path; a lattice of 4 to 6 slots a side needs the space.
- Floor rules: the ramp and hop rule is reused as it was. Walking into a ramp the way it faces carries the walker over it onto the plank beyond in one move (`moveLedges`, the same two-cell hop `motion.ts` already plays); every other way into it is shut. What changed is that void now plays the part rock played, and the rule reads `Void` (and `Wall`) as shut. `motion.ts` is untouched.
- Drawing: `src/canvas/dungeon/painters/ledges.ts` now makes cell marks (laid into the floor, under the walker) in place of the lip overlay. Planks are boards with a dark edge, a lit lip and a shadow wherever they border void, a reward platform carries a gold coin; the void is dark with faint braces far down; a ramp has a rail down each side, boards that lighten toward the end it rises to, and a bold chevron pointing that way. Colours come from the dungeon look's stair palette (warmed toward wood), so each kind has its own.
- `src/canvas/dungeon/board-floor.ts` (outside the node's paths, a 6 line hook): asks `readLedgeLooks(floor)` for each cell and lays `findLedgeMark`. `src/data/overworld/dungeon-floors.ts` (also outside): the two enum members.
- `test/overworld/dungeon/puzzles/render.run.ts` has colours for the two tiles. `test/overworld/dungeon/puzzles/ramps.run.ts` and `vitest.ramps.ts` (root) are the scratch tool that drew the diagrams and checked the rooms; both go when the node finishes.

### The graph construction

1. The room is cut into a lattice: 3 to 6 columns and rows of slots 2 to 4 cells across, with a one-cell gap between slots. The cut is drawn again until both doorways stand inside slots.
2. The chain is grown one piece at a time from the entry slot to the exit slot, exactly `K` ramps long (`K = min(6, 3 + depth)`, more only when the doorways are farther apart on the lattice; never fewer than 3). Moves that would leave the exit out of reach are skipped, and the walk bends more often than not.
3. The moment a chain piece stands it is given a way back: a decoy branch of 0 to 4 new slots (each joined to the next by a ramp) that ends on a chain piece before it, or on an existing branch slot whose own way back is before it. The decoy never leads ahead. Failing that, the piece gets a ramp straight back beside the one that leads on to it. A dead end takes the last piece away and tries another slot, held to 3000 placements.
4. After the chain stands, extra decoys are added at random where slots are left. Branch slots remember where they return to, so branches share funnels.
5. Each used slot becomes a piece: a platform (2 to 3 cells, 3 by 3 for a reward) or a bare plank path, with planks joining its ramp landings. Entry and exit pieces are always platforms. The last new slot of some branches is a reward platform (a coin; the room holds the reward as a mark only, it is not a pickup yet).
6. No search loop and no score: generation is the walk above. A room whose doorways are too far apart for any chain is left bare void round the entry, with no solution, so the floor is drawn again as for any room that misses its band.

Checked on 200 real floors (Victory Road floor 1, windows 0 to 199 where a ledge room came out): in every one the exit is reachable, no cell reachable from the entry is stranded (the exit piece aside), and the shortest solution crosses the chain's ramps in order, 1 to K, and nothing else. The room alone builds in about 1.2 ms on average; a floor draw about 15 ms; worst single room about 90 ms (a slow lattice draw). The 50 ms floor budget needs a look in phase 2.

### The samples

Windows of `pnpm dungeon:open league 1 <1796256000000 + k>` (Victory Road floor 1, generation 2), 1440x900, headless, the player stood on the plank nearest the room's middle so the camera frames the whole room (set through `__dungeon.store.walk` in the page), canvases lifted with `brightness(1.35)`. `renders/sample-<n>-game.png` is the real game with its UI, `renders/sample-<n>-diagram.png` the top-down diagram: blue numbered ramps are the true chain, orange D ramps are decoys, purple are ramps inside a branch and its return, gold R is a reward platform, IN and OUT are the doorways.

1. k=6, 17x12, chain of 3 (west, north, east). Ramp 1 goes west from the start piece, 2 north, 3 east onto the exit piece. D1 on piece 1 faces east and is a ramp straight back to the start, lying beside ramp 1 (the pair at the start). D2 (piece 2, west) goes through b4 and the reward platform b5 and returns to piece 1. D3 (piece 2, north) winds b6, b7, b8, b9, b4, b5 and returns to piece 1. So a wrong ramp costs one piece or all the way back to piece 1, never the exit.
2. k=4, 16x12, chain of 4 (east, east, east, north). D1 (piece 1, north) and D2 (piece 2, north) funnel through b5 to b8 and return to the start. D3 (piece 3, west) is a ramp straight back to piece 2. D4 leaves the start west through b11, b12 and the reward platform b13, joins the same funnel and returns to the start. D5 (exit piece, north) reaches a second reward platform b14 and returns to the start.
3. k=43, 17x13, chain of 5 (west, west, west, west, north). D1 to D3 (north from pieces 1, 2, 3) enter b6 and b7 and return to the start, D2 and D3 passing the reward platforms b8 and b9. D4 (piece 4, east) is a ramp straight back to piece 3. The exit piece is on the far left, the chain runs along the bottom, and every decoy rises into the top rows.
4. k=17, 16x12, chain of 6 (east, east, east, north, east, north). Seven decoys: D1, D2, D4, D7 funnel through b7 to b12 and b8 back to the start; D3 and D5 (pieces 3 and 5) wind b13, b14, b15 to the reward platform b16 and return to piece 2; D6 (piece 1, south) goes through b18 and b19 back to the start.

Seen and weighed: the rooms read as a wooden scaffold over a dark void, and every ramp shows its way. Weaknesses to judge: (a) decoys often rise away from the exit, so the straight line of chain ramps can be obvious (the first step of a decoy is biased toward the exit, but the free slots decide); (b) a ramp straight back (D1 in sample 1) lies right beside the chain ramp and reads as an up and down pair; (c) a bare plank piece can be one cell wide, narrower than the walker's sprite looks, though it walks fine; (d) the left or top of some rooms is empty void because slots go unused.

### Not done

- Tests: `test/overworld/dungeon/puzzles/ledges.test.ts` still targets the lip model and no longer type-checks (it imports `isLedgePuzzle` and `measureLedgeRoom`, which are gone, and builds a `LedgeRoom` without the new fields). Phase 2 rewrites it.
- Digests (`floor-digests.test.ts`), the Ledges demo room (`demo.tsx` still reads `lips`, which stays), `docs`, the comment in `motion.ts`.
- The reward is a mark, not a stash the walker can collect.
- Bare-room fallback for far-apart doorways (about 10 percent of random rim pairs, rarer on real floors): the floor is drawn again. Phase 2 should measure how often a real floor needs that.
