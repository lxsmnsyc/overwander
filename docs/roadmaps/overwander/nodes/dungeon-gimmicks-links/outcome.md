# Outcome: dungeon-gimmicks-links

The three hideout themes are built and registered: Pads, Conveyors and Barriers.

- Pads (`puzzles/pads.ts`): 2x2 rock bands cut the room until the doorways stand on different islands, then 4 to 8 pads are dropped on open cells (never beside each other or a doorway), each linked to one other pad. A step onto a pad lands on its far pad, and landing sets nothing off (step off and on to use that pad). Band `[6 + (depth >> 2), 20 + 3 * depth]`.
- Conveyors (`puzzles/conveyors.ts`): rock, then 4 or more straight lanes of `Arrow` tiles, each arrow's way kept on `built.extra.arrows`. A step onto an arrow carries the walker along the arrows (each cell sends them on its own way, chaining lanes) until the next cell is not an arrow or is rock; a ring of arrows stops where it closes. Band `[7 + (depth >> 2), 18 + 3 * depth]`.
- Barriers (`puzzles/barriers.ts`): rock, lines of barriers (one cell thick, each line set A or B) and 2 or 3 switches. State is `{ open: 0 | 1 }` on `extra`, A open at the start. A switch flips the open set. `settleBarrierState` puts a walker standing in a barrier that shuts on the entry doorway (a flip can only come from a switch, so it never fires in play; it is pinned in a test). Band `[9 + (depth >> 1), 24 + 3 * depth]`.
- Every room is kept only when: the shortest way is in the band; it needs the theme (a pad is always needed since the doorways are on different islands, the shortest way rides a lane, it flips a switch); a wrong choice exists (`searchRegret` in `grid-search.ts`: one move adds at least 4 steps to the way still to go for pads and conveyors, 3 for barriers); and from either doorway no state is a trap. Tests pin all of it over 200 seeds at depths 0 to 7, reading `step` itself (`test/overworld/dungeon/puzzles/pads-walk.ts`), not the theme's own search.
- New tiles `BarrierA = 15`, `BarrierB = 16`, `Toggle = 17`: the boulder rooms already own `Switch` and `Barrier` (two painters for one tile throw), so the barrier rooms have their own. `Pad` and `Arrow` were already in the enum.
- Painters (`painters/pads.ts`, `conveyors.ts`, `barriers.ts`) are floor marks like ice, drawn pixel by pixel in code and laid by `board-floor.ts` (`findPuzzleMark`). A barrier mark follows the open set of the walker's room.
- The walk: a jump (pad landing, belt ride) writes `arrival` (facing, follower's cell) on the state's `extra`. `stepFloor` in `src/game/dungeon/rules.ts` reads it with `readArrival` (`grid-search.ts`), so the walker faces the way they landed and the trail partner's `behind` is the cell beside the landing or the last cell of the ride, not the far cell the walker left. Pinned in the pads and conveyors tests.
- `HIDEOUT_THEMES = [4, 5, 6]` in `src/data/overworld/dungeon-floors.ts`, pinned to the enum names in the pads test.

Design choices:
- Spinners (the "conveyors and spinners" of the strategy page) are not built: the brief's steps name lanes only. Lane arrows chain, which gives the bends.
- "Last free doorway cell" is read as the entry doorway.
- The summit's pool now includes these three themes, which is intended.
- No hideout kind generates floors yet, so `HIDEOUT_THEMES` is only the list (as `LAIR_THEMES` was).
