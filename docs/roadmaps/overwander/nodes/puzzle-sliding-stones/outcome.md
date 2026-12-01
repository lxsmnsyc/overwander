# Outcome: puzzle-sliding-stones

## Built

- **Rules** (Chargestone Cave, Platinum Veilstone). The walker walks into a stone and it slides until the next cell is rock, the rim, a doorway or another stone, or an open hole, which it falls into and fills: the stone is gone and the hole is floor. The walker cannot cross an open hole or push a stone that cannot move. State is the walker's cell, the stones and the filled holes (`PuzzleState.extra` is `{ stones, filled }`, `built.extra` is `{ holes }`); it lives in `FloorWalk.puzzle`, so leaving the room resets it.
- **Tiles and theme.** `PuzzleTheme.Stones = 10`, `FloorTile.Stone = 22` (where a stone starts) and `FloorTile.Hole = 23`, appended. Size `[15, 18, 15, 18]`, one room per floor. Contract bumped to v9.
- **Structure.** A rock wall runs across the whole room between the doorways, along the longer way between them (the other way when that leaves no room), 2 to 4 cells short of the far rim. Its only gap is a passage of holes in one row, as thick as the stones are many (2). A room holds exactly as many stones as holes, and a stone falls in only along the passage's row, so each stone must first be brought onto that row. Open holes cut the room: without a push, walking over floor never reaches the exit (asserted over 400 rooms).
- **Drawn solution first.** Each stone's last slide runs along the passage's row from a resting cell; the slide before stops on that row against a 2x2 rock block laid just past the stop; earlier slides (0 to 2 more, more at depth) stop against blocks of their own, never on a cell an earlier slide crossed. A stone's start may lie on a later stone's slide, which makes an order. Decoy blocks (5 + depth) add wrong stops. The room is then searched by pushes (node = stone layout and the cell the walker arrived on, Dijkstra by walking cost, cap 24,000 nodes): it must solve, sit in its band, hold no state cut off from both doorways (searched from both), and its obvious push must not start a shortest way. Up to 120 layouts are drawn; the last resort is a bare room.
- **Obvious push.** The first stone the walker reaches (nearest by walking), pushed along the axis toward the nearest hole.
- **Summit pool.** `drawSummitThemes` draws from `getPuzzleThemes()`, so Stones joins the Summit pool by registering; no edit was needed (the Summit's draws for existing seeds change, as for any new theme).
- **Victory Road.** `VICTORY_ROAD_FIRST = [Boulders, Stones]` in `dungeon-floors.ts`; `getRoadTheme(floor, seedKey)` draws floor 1 by `${seedKey}:road-first`, and `elite-four.ts` passes the run's seed. `VICTORY_ROAD_THEMES` is unchanged (floor 1 stays Boulders for a caller with no seed).
- **Board.** `painters/stones.ts` registers the two tiles; `board-floor.ts` draws a hole as the boulder rooms' pit mark (open or filled) and a stone as the loose boulder decoration, from the walker's state. `Hole` joins the solid sets in `rules.ts` and `solver.ts`.
- **Render tool.** `render.run.ts` draws stones, holes and the route with the pushes numbered.

## Per depth (50 seeds, 17 by 17 room, doorways at the middles of opposite sides)

| depth | stones | holes | pushes | walking moves | states avg / max | some first push strands | obvious push strands | landing depth |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 2 | 2 | 4.6 | 46.0 | 674 / 2721 | 50/50 | 37/50 | 2 to 4 |
| 1 | 2 | 2 | 4.6 | 46.0 | 668 / 1551 | 50/50 | 33/50 | 2 to 4 |
| 2 | 2 | 2 | 4.6 | 48.4 | 649 / 1358 | 50/50 | 34/50 | 2 to 4 |
| 3 | 2 | 2 | 6.5 | 57.8 | 1222 / 5582 | 50/50 | 33/50 | 2 to 4 |
| 4 | 2 | 2 | 6.6 | 58.0 | 1169 / 5215 | 50/50 | 39/50 | 2 to 4 |
| 5 | 2 | 2 | 6.7 | 60.6 | 1038 / 5676 | 50/50 | 29/50 | 2 to 4 |
| 6 | 2 | 2 | 6.6 | 59.2 | 979 / 5048 | 50/50 | 34/50 | 2 to 4 |
| 7 | 2 | 2 | 8.1 | 69.7 | 1557 / 6723 | 50/50 | 24/50 | 2 to 4 |

Band is `[30 + 2 * depth, 120 + 10 * depth]` moves. Digest for theme 10 in `floor-digests.test.ts` is `5bad366c705d984e`.

## The three assertions

1. **Holes cut the room.** Over 400 rooms, no walk over floor without a push reaches the exit.
2. **Every stone and hole matters.** Stones equal holes in every room, the shortest way fills every hole and ends on the exit, and removing either stone leaves the room unsolvable (80 rooms checked). Every hole is on the route; no decoy holes.
3. **The obvious push is wrong.** In all 400 rooms it is not the start of a shortest way (kept as a draw rule), and in 263 of 400 it leaves the room unsolvable. Some push available at the start leaves the room unsolvable in 400 of 400 rooms.

## Tests

`stones.test.ts` (11 tests, about 15 s): the contract over 50 seeds per depth; a push sliding to rock, to another stone and into a hole (hand rooms); the cut, the stone and hole count and removing a stone; no state shut off and 2 stones slid from depth 3; the obvious push; the landing is 2 to 4 deep; the fallback never used (tries under 120 for 400 draws); Victory Road floors in band; `floors.test.ts` pins the first-floor draw.

## Not met, stated plainly

- Two stones at every depth. Three stones in one open arena reached 15,000 to 20,000 nodes and drew too rarely, so depth rises through chain length (pushes 4.5 to 7.7) and walking, not stone count. The brief said 2 to 5.
- A room has one wall, and the landing past it is 2 to 4 cells deep (maintainer's change; the stones' side is most of the room). With doorways at random rim cells the landing is deeper than 4 in 125 of 445 drawn rooms (28%), when an exit sits nearer the wall than the far rim. The band was not changed: walking did not drop.
- Rooms drawn with doorways at random rim cells (not the contract's opposite middles) fall back to the bare room in about 2 to 13% of draws when the doorways leave no room for the wall; in a floor that is a redraw. Real Victory Road floors in the test passed the 80% puzzled bar.
- No decoy holes, so "a hole that shuts a wrong slide" is not exercised.
- Stones draw as the loose boulder and holes as the pit mark; the board is untried in a browser.
- Renders are for the maintainer's approval; the brief's 200 seeds per depth is 50 here, as asked.
