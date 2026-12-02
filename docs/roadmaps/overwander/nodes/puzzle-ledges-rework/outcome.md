# Outcome: puzzle-ledges-rework

## Built

- **Generator.** `src/overworld/dungeon/puzzles/ledges.ts` no longer digs one trench. A layout is grown from a flat room by reshaping it one rectangle at a time (a pit one or two levels down, ground raised back, a ramp removed), keeping a change when the room is still fair and no further from the brief. Every pit gets a ramp on a face that rims it. Lowered cells stay two cells from each doorway. Once the room meets the brief the search goes on for 300 more steps taking away ledges and ramps, so it reads as a few terraces instead of noise. No rock is laid, so the room has no thin island for `mendWalls` to touch.
- **What a room must do** (`measureLedgeRoom`, `isLedgePuzzle`, exported): the shortest way is at least twice the entry-to-exit Manhattan distance; at least one drop on it lands farther from the exit than it left (away first); at least one drop off it lands nearer the exit but at least 4 moves farther from it by the solver (a tempting dead end that costs a walk back). A layout where some reachable cell cannot get back to either doorway is thrown away (`isOpenGrid`), so a dead end is always walkable out of.
- Fallback: when 80 grown layouts miss, the best one is kept; a room with no fair layout at all is the flat room, as before.
- The theme's `step`, `solve`, `band`, `readLedgeGround`, `listLedgeMoves` and the ledge hop animation are unchanged.

## Tests

`test/overworld/dungeon/puzzles/ledges.test.ts`: new case over 4 room shapes (11x7 and 8x7 across, 9x9 and 10x8 down) x 8 depths x 30 seeds: solvable, solver length equals the measure, twice the straight distance, away drop, dead-end drop, every reachable cell leads to a doorway, `findThinIslands` empty. The contract test runs 40 seeds per depth instead of 200 (each room is searched for, about 20 ms). `test/overworld/dungeon` and `test/game/dungeon` pass.

## Digests changed

`test/overworld/dungeon/floor-digests.test.ts`: theme 9 (Ledges) only; `dbffefdd2d9c1772` to `a653a731391a52bb`.

## Renders

`renders/before.png` and `renders/after.png`: depths 0, 2, 4, 6 of `pnpm puzzles:render` with `RENDER_DEPTHS=0,2,4,6` (the tool draws the solver's route). Before: the route hugs the ramp row, 12 to 16 moves. After: 14 to 21 moves, each route drops, climbs and drops again, with side pits that come back. Not yet shown to the maintainer.

## For the maintainer

- Depth no longer changes the room's shape, only its band; difficulty is the same at every depth.
- Rooms with doorways off the middle or on adjacent sides are not in the sample; they use the same search and fall back to the best layout found.
- Floors of existing runs change for the Ledges theme.
