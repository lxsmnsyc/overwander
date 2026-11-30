# Outcome: puzzle-pads-wing

## Built

- **Pads is a floor-level `wing` theme.** `src/overworld/dungeon/puzzles/pads.ts` lays sealed rooms with no corridors, joined only by pairs of pads (a pad in each room of the pair, both ways). The rooms are the nodes of a `drawTree` rooted at the entry room: the spine runs entry, some puzzle rooms, stairs room; the other puzzle rooms hang off any node but the stairs room; the stash and fight rooms are dead-end leaves. The stairs room has exactly one pad, so one chain of pairs reaches it and no other pair does. This fixes the old complaint that several pads led straight to the exit.
- **More rooms.** `rooms(depth)` is the spine rooms (0 at depth 0, 1 at depths 1 and 2, 2 at 3 and 4, 3 at 5 and 6, 4 at 7) plus `1 + (depth >> 1)` side rooms. The way takes spine rooms + 1 pads, so at least 3 pads from depth 3.
- **Dead ends.** A side room with nothing under it adopts a dead end where the tree allows. The tree is redrawn (40 tries) until no room holds more pads than it fits and at least two rooms off the way are dead ends.
- **Pads in a room** stand off every kept cell and its neighbours, at least 4 steps apart where the room allows (then 3, then 2), and leave the plain cells of the room in one piece. A room that cannot hold its pads leaves the wing unsolvable and the floor is drawn again.
- **Step, links and painter unchanged.** `step`, `readPadLinks`, the `links` extra and the pad mark are as before. Removed: the island layout, `PADS_REGRET`, `findPadRegret`, the room-level search. `build` is an open room, there only because the spec requires it.
- **Band** is `[spine rooms + 1, 80 * (spine rooms + 2)]`.
- **Tests** (`test/overworld/dungeon/puzzles/pads.test.ts`): `expectWingContract(spec, 200)` and `expectPuzzleContract` (room-level build), a tree test over 200 seeds per depth 0 to 7 (one pair into the stairs room, one fewer pair than rooms, at least two dead ends, at least 3 pads on the way from depth 3, pads of a room not adjacent), plus the kept hand-room, landing and hideout tests.
- **Shared files touched.** `floor-digests.test.ts`: the Pads digest (`'4'`) changed, since every Pads floor is now a wing. `render.run.ts`: `RENDER_DEPTHS=0,3,6,7` picks the depths drawn (default 0, 3, 6); pad links off the solution chain are drawn thin and faint. `dungeon-floors.ts` untouched.

## Open

- Wing rooms other than puzzle rooms take `PLAIN_ROOM` (5 to 9 by 5 to 7), so rooms are modest; no `size` is set, to keep one leaf per room and the floor shape's limits.
- A side room with no dead end under it is an empty decoy that only leads back.
- The maintainer approved the layouts from the depth 0, 3, 6 and 7 render.
