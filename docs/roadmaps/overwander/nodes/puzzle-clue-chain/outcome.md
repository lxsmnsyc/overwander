# Outcome: puzzle-clue-chain

## Built

- **Theme.** `PuzzleTheme.Clues = 11` (`src/overworld/dungeon/puzzles/clues.ts`), a floor-level wing with size `[10, 12, 9, 10]` for its clue rooms. Lairs list it: `LAIR_THEMES` is `[1, 7, 8, 11]`, and `ice.test.ts` and `lair/plan.test.ts` are updated. Lair floors drawn for existing seeds change, as for any new theme.
- **Floor.** Sealed rooms, no corridors. The entry room is a lobby with one pad into clue room 1. Clue rooms form a chain of 3 rooms at depth 0 up to 7 at depth 7 (`3 + ceil(depth / 2)`). The last right exit lands in the stairs room. Every clue room has four exits, a pad on the middle of each side. A landing is in the middle of the target room, or one cell in from a dead end's back pad.
- **Clue.** Rocks stand as `FloorTile.Stone` tiles in the room: 12 for north, 3 east, 6 south, 9 west. They keep one floor cell clear of the room's sides and stand off the lines from the middle to each pad, so none touches a wall or blocks an exit. They stand apart with no two touching, unless no draw fits that way. The board draws them as loose boulders (`board-floor.ts`, `findClueRocks`).
- **Landings.** An exit lands the walker one cell inside the pad on the opposite side of the next room (take east, arrive beside the west pad), as if walking out of a passage. That pad is still one of the room's four exits by the rule, so stepping back is not a free undo. A wrong exit lands on the chain's start cell: where the lobby's pad lands, just inside the opposite side of clue room 1. A dead end's back pad lands one cell inside the pad the walker left the clue room by. Arrival cells are on the pad's line, which no rock stands on, and none is a pad or a foe's cell.
- **Exits.** The right exit goes to the next room. The opposite exit goes to the room's own dead end (a stash or fight room), whose only pad leads back. The two side exits put the walker in the middle of clue room 1.
- **Dead ends.** Contract v10 adds `PuzzleWingSpec.deadEnds?(depth)`. `drawWing` draws that many dead ends: the room fights, then stash rooms for the rest. The clue theme asks for one per clue room. Themes without it draw as before.
- **Render tool.** `render.run.ts` draws rocks, labels each exit with where it leads (room number, `OUT`, `stash`, `fight`, `back`) and writes `clues-depth3.png` beside `clues.png`.

## Per depth (50 seeds, depths 0 to 7)

| depth | clue rooms | dead ends | room fights | rooms on floor | moves (avg, range) |
| --- | --- | --- | --- | --- | --- |
| 0 | 3 | 3 | 2.0 | 8.0 | 27.4 (15 to 39) |
| 1 | 4 | 4 | 2.0 | 10.0 | 34.7 (17 to 45) |
| 2 | 4 | 4 | 2.0 | 10.0 | 33.5 (19 to 43) |
| 3 | 5 | 5 | 2.0 | 12.0 | 40.0 (25 to 55) |
| 4 | 5 | 5 | 2.0 | 12.0 | 38.4 (24 to 53) |
| 5 | 6 | 6 | 2.0 | 14.0 | 45.6 (26 to 64) |
| 6 | 6 | 6 | 2.0 | 14.0 | 43.8 (21 to 62) |
| 7 | 7 | 7 | 2.0 | 16.0 | 51.9 (33 to 72) |

Band is `[3 * (chain + 1), 24 * (chain + 1)]` moves. Digest for theme 11 in `floor-digests.test.ts` is `7c946aa89cc994cf`.

## Assertions (`clues.test.ts`, 12 tests, 400 floors)

- `expectWingContract` passes at 50 seeds per depth, including seeds with trainer ends.
- The fallback is pinned at zero: 400 of 400 floors are wings.
- Rock count equals the right exit's clock number in every room, and every rock is inside the margin and off the cross lines.
- Every clue room has exactly 4 pad exits, and a walk from the room's middle through `step` reaches all 4, so no rock shuts one.
- The right exit goes to the next room. The opposite exit goes to a stash or fight room whose only pad leads back. Exactly 2 exits per room return to the middle of clue room 1.
- Every landing is a plain floor cell and none holds a foe. From the landing beside each of a room's four pads, a walk reaches all four pads. Wrong exits land on the chain's start cell. A dead end hangs behind every opposite exit: dead ends on the floor equal the clue rooms.
- Leaving out any one right-exit pad cuts the stairs room from the entry room, for every clue room on every floor.
- The right exit's share per direction is between 0.2 and 0.3 of all rooms.
- The solution replays to the stairs and sits in the band.

## Not met, stated plainly

- **The first room is the first clue room, not the entry room.** Entry and dead-end rooms are plain-sized (5 to 9 by 5 to 7), too small for twelve rocks, so the entry is a one-pad lobby that the walker never returns to. Wrong exits return to clue room 1.
- Floors have 8 rooms at depth 0 up to 16 at depth 7. They all fit: no floor fell back.
- The board's boulder rocks and pad marks are untried in a browser. The renders are SVG top views.
- 50 seeds per depth, as asked, not the brief's 200. `expectPuzzleContract` (room level) is not called: the theme's room-level build is an empty room.
