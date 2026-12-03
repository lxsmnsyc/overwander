# Log: puzzle-ledges-mainline

## Phase 1 (2026-12-03): generator and 4 samples

Design. One ground level. A lip is a one-way edge: walking into it the way it faces hops over it onto the ground beyond (two cells in one move); every other way into it is shut, and it is never stood on. Rock bands (2 thick, laid from a rim) and lips together shape the room. Lips face the way down (the doorway's side toward the exit) or sideways, never back. A search sets, moves and removes bands and lip segments until the room has: the exit out of reach on foot (a lip must be hopped), a tempting drop on a straight line to the exit that lands at least 4 moves farther from it than the cell it left, a shortest way at least 8 moves longer than the straight distance that strays at least 3 from the exit before it comes down a lip, and no cell reachable from the entry that cannot still reach the exit. Then each band and segment the brief does not need is pruned.

Drawing. The overworld has no hop ledge, only terrace cliffs, so the lip is a new painter (`src/canvas/dungeon/painters/ledges.ts`) in the cliff's tones: lit top, lit edge, shaded face (hanging over the ground beyond when it faces south), shadow past it, and a chevron pointing the way down. Cells stay flat. The hop itself is the existing ledge hop (`motion.ts`, unchanged).

Found on the way: `loadPainters` in `src/canvas/dungeon/painters.ts` threw on `flight.ts` and `stairs.ts` (helper files with no default export), stopping registration after `doors`, so every painter from `gates` on (Ledge included) drew as the magenta unknown tile. Now such files are skipped.

Samples (windows of `pnpm dungeon:open league 1 <1796256000000 + k>`, Victory Road floor 1, 1440x900, player at the entry):

1. k=18, 9x9, IN top left, OUT bottom left. Straight down hits a row of three south lips; hopping one lands in a pocket above the rock band (its only way out is back round the open end, 8 moves worse). The rock band runs from the left rim to the right-hand pair of south lips, so the only way down is: loop right along the top, walk down the right side, hop the right lip, then walk back west along the bottom.
2. k=53, 9x9, IN bottom right, OUT top right. Straight up the right column a row of north lips drops (rises) you into a pocket under a rock cap; walking back is 4 worse. The real way goes left along the bottom, hops the west lips, climbs the left column and runs east along the top.
3. k=37, 8x9, IN left, OUT right. Straight east, a column of east lips lands in a pocket between two rock masses (8 worse). The real way climbs the left column, runs across the top and hops the east column at the top right, then walks down to OUT.
4. k=35, 9x8, IN bottom right, OUT bottom left. Straight west is cut by a rock block; the straight-looking drop over the row of south lips lands beside it in a pocket (10 worse). The real way hops the north lips at the right, runs along row 3 and the west lip, down the left side.

Images: `renders/sample-<n>-game.png` and `sample-<n>-diagram.png` (blue solution, orange tempting way, red the short drop, purple the walk back).

Not done: tests (`test/overworld/dungeon/puzzles/ledges.test.ts` still targets the pit model and fails to type-check), digests, tuning success rate (about 1 in 9 rooms reach the full brief in 30 rounds; floors redraw otherwise, the best layout is kept), doorways on adjacent sides, the Ledges demo room, `docs` and the comment in `motion.ts`.
