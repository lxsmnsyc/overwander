# Outcome: dungeon-gimmicks

## Built

- `src/overworld/dungeon/grid-search.ts`: the search the puzzle themes share, and room helpers.
  - `searchGrid({ start, expand, isGoal, isOut?, cap?, whole? })` searches numbered states breadth first. It answers the shortest length and its path, or null past `SEARCH_CAP` (60,000 states).
  - With `whole`, it walks every state and answers `open`: whether every state can still reach a goal or an `isOut` state (a doorway).
  - `expandSteps`, `readDirections`, `turnDirection` and `hasKeys` (reads a room's `extra` without a cast).
  - `enterByExit(built)`: the room entered by its exit doorway, which every theme checks as well as the entry.
  - Room helpers: `getRoomIndex`, `getRoomCell`, `stepInRoom`, `clearRoom`, `findDoorwayGuard`, `placeRockBlock`, `scatterRock`, `saveRoom`, `restoreRoom`, `rollBelow`, `findRoomNeighbours`.
- `src/overworld/dungeon/puzzles/boulders.ts` (`PuzzleTheme.Boulders`, tiles Boulder, Pit, Switch, Barrier).
  - The exit is shut by holes, or by barriers that open while every switch is held, one on each open cell beside the exit. Rock shields cover rim cells so a room needs at most two boulders.
  - Built backwards: boulders start on their goals with the walker at the exit, and random pulls (85% of the time a pull is there) move them off. A walk that leaves a boulder on its goal is walked again, up to 30 times. The search measures each layout and throws out one that is unsolvable, out of band or able to shut the walker in.
  - `moveBoulders` is the one rule on packed states. `step`, `solve` and the searches all call it.
  - A layout is kept only when a search by pushes shows every state can still reach a doorway, entered by either doorway, so pushes never shut the walker in. Leaving and coming back rebuilds the room.
  - `assertRoomPacks` throws for a room whose cells do not pack into 7 bits beside the empty mark (`w * h >= 127`); the largest puzzle room is 11x9.
  - Exports `readBoulderRoom`, `readBoulderState`, `isBarrierShut`, `checkBoulderRoom` and `assertRoomPacks`.
- `src/overworld/dungeon/puzzles/ledges.ts` (`PuzzleTheme.Ledges`, tile Ledge).
  - A trench a level down (`levels`, room-indexed, -1) crosses the room between the doorways. Both rims are ledges, hopped down two cells and never climbed. Ramps on the far rim are the only way up.
  - Doorways close on both axes get a basin with a ramp instead.
  - Rock blocks are scattered off the rims.
  - Every layout is checked so each reachable cell leads to the exit or back to the entry, entered by either doorway.
  - `readLedgeGround(floor)` gives the board each cell's level and the ramps.
- `src/overworld/dungeon/puzzles/gates.ts` (`PuzzleTheme.Gates`, tile Gate at the post).
  - One or two walls of 2x2-paired rock cross the room. Each wall has one or two 3-cell gaps, and each gap holds a turnstile.
  - A turnstile's arms always include the two along the wall, and half the time a third across it.
  - A push from the side turns the gate a quarter turn. The turn is refused if any arm would land on or sweep through rock, a doorway or another gate, or land where the walker steps. (An arm can sweep through the walker's own cell only by landing on the cell they step into, so the landing check covers it and there is no separate sweep check.)
  - A layout is kept when the exit cannot be reached with the gates held still, and every state can reach a doorway, entered by either doorway. One whole search gives both the length and the check.
  - Exports `readGateRoom`, `readGateState`, `findArmCells` and `checkGateRoom`.
- Painters (`src/canvas/dungeon/painters/`):
  - `boulders.ts`: draws nothing over the board. `findBoulderMark` makes the 16-pixel floor marks `board-floor.ts` lays into the ground: a dug pit (dark inside, lit far wall, bright near lip, an edge that fades into the floor), the broken stone of a filled hole, an amber switch plate that sinks and turns green under a boulder, and a floor slot that glows with a grid of light while the barrier is shut.
  - `gates.ts`: a stone post with a brass cap and wooden arms a third of a cell wide, reaching the far edge of each covered cell. Each piece is a box with a contact shadow, a dark rim and camera-facing sides shaded from the viewer's left. Heights go through `boardView().rise`, so flat on the boxes have no rise.
  - `ledges.ts`: `Ledge` draws nothing.
- Raised features go through the terrain path (shared `src/canvas/dungeon/board-floor.ts`):
  - `level` returns the ledge rooms' levels at half a level each (`LEDGE_DROP`), so trench rims are the sheet's cliffs at half a wall's height. The trench floor is another country's earth (the volcano's), blended at its edge. `seam` marks ramps, which the board draws as slopes.
  - `FloorBoard.decorations` stands each boulder as the board's scenery where the walker's state puts it, so it sorts behind walls and people and takes the board's light.
  - `ground.mark` lays each hole, switch and barrier into the floor through the terrain cell, under walls and scenery and inside its own cell. `ground.marks` names their state, so the board repaints its floor when one changes.
  - `FloorCanvas.tsx` passes it to `ChunkCanvas`.
- `Decoration.LooseBoulder` (14): one picture (`boulder-brown`, which stands out from the pale floor), so a pushed boulder keeps its look. Rolled nowhere. Names in en, ja and es.
- `/demo/board`: "Boulder rooms", "Ledge rooms" and "Gate rooms" are Victory Road floors 1 to 3. Each is drawn once a page, from up to 24 seeds, stopping at the first room that shows its theme fully. The walker stands on the cell nearest that room's middle that the entry doorway reaches through the theme's own step. The old hand-placed boulders are gone.
- Tests (owned):
  - `test/overworld/dungeon/puzzles/boulders.test.ts` (11)
  - `ledges.test.ts` (6)
  - `gates.test.ts` (14)
  - Each file checks every room of real `generateFloor` Victory Road floors (depths 0 to 2, 30 seeds) against the band, with its pieces in it.

## Shared files changed

- `src/canvas/dungeon/board-floor.ts`: ledge levels, ramps as seams, trench earth, boulders as scenery, and floor marks for holes, switches and barriers.
- `src/components/overworld/dungeon/FloorCanvas.tsx`: passes the boulders to `ChunkCanvas` as `decorations`.
- `src/components/overworld/dungeon/demo.tsx`: the three Victory Road puzzle floors, cached and framed on their best room.
- `src/data/ids/decorations.ts`, `src/data/ids/names.ts`, `src/data/schema/names.json` (regenerated with `pnpm id-names`), `src/data/overworld/decorations.yaml` and `src/data/text/{en,ja,es}/decorations.yaml`: `Decoration.LooseBoulder`.
- `src/data/overworld/dungeon-floors.ts` and `src/overworld/dungeon/floor.ts`: `PUZZLE_DOORS_APART` (5) and `isPuzzleDoorApart`, and `drawFloor` draws again when a puzzle room's doorways are closer or its solution misses its band. In `contracts/dungeon-floor.change-request.md`.
- `src/canvas/overworld/terrain-cell.ts` (`CellLook.mark`), `src/overworld/board/ground.ts` (`CellMark`, `BoardGround.mark` and `marks`) and `src/canvas/overworld/chunk-view/index.ts` (passes `mark` on, and puts `marks` in the ground's window key): a mark laid into a cell's ground in both renderers. All optional, so every other board is unchanged.
- `.claude/skills/terraces/SKILL.md`: one line on the half-level ledge drop. There is no `.agents` mirror of that skill.

## Deviations

- The search is `src/overworld/dungeon/grid-search.ts`, not `puzzles/grid-search.ts`. A file in `puzzles/` is loaded as a theme, and its `default()` is called. The change request says so.
- The theme order is not listed in `dungeon-floors.ts`, because that file has no per-kind table. The change request asks dungeon-floors for `VICTORY_ROAD_THEMES`.
- Theme files export named readers beside their default factory, which the painters and `board-floor.ts` import. The registry ignores them.
- The `Boulder` and `Ledge` painters draw nothing. The terrain and scenery draw those, as the maintainer asked.
- Ledge levels are negative inside a room (the corridors stay 0). Floors without ledges are drawn as before.
- A ledge drops half a terrace level on the board, not a whole one, so it does not read as another rock wall. The trench is drawn in another country's earth.
- A trench runs across the camera's view whenever the doorways allow it.

## Stubs left

- No kind requests these themes yet. dungeon-victory-road passes them per floor.
- The empty room stays as each theme's last resort. On real floors it no longer turns up in 40 seeds a depth. If one did, `generateFloor` would draw the floor again when it missed its band. An empty room that happens to land in its band would still be kept; the real-floor tests would catch it.

## Gotchas

- `searchGrid` with `whole` stores every edge. Keep a theme's states small, for example by searching by pushes rather than by steps, as boulders do.
- A boulder room's searches go through one packed move rule written out for two boulders. Raising `BOULDERS_MAX` means rewriting `moveBoulders` and `packGrid`.
- A new file under `puzzles/` or `painters/` needs `pnpm exec vitest run --clearCache` once before its glob sees it.

## Proposed learnings

- A file in a globbed registry folder that has no default export breaks the registry at load | `puzzles/grid-search.ts` would throw in `loadThemes` | src/overworld/dungeon/puzzles/index.ts | no

## Verification

- Brief verify, `pnpm exec vitest run test/overworld/dungeon/puzzles/boulders test/overworld/dungeon/puzzles/ledges test/overworld/dungeon/puzzles/gates`: 3 files, 18 tests, exit 0, about 30 s.
- Real floors after the review fixes (40 seeds per depth): every room in band, none empty, as given in the reply.
- check-touched against `feat/league` (16 TypeScript files): typecheck exit 0, oxlint exit 0 (one warning already there in `FloorCanvas.tsx`), related tests exit 0 (272 of 325 files, 5,709 tests). No related db tests. The same run after the readability fixes (15 files) passed with the same counts.
- Shots in `shots/`, Desktop (laid back) and Tablet upright (flat), WebGL and the canvas fallback, day:
  - `boulders-*`: two boulders standing as scenery, and the two holes shutting the exit beside them.
  - `ledges-*`: the dark trench, its near rim a half-height cliff, its far rim a lip with a ramp gap.
  - `gates-*`: two turnstiles in the gaps of a rock wall.
  - `close-up-gate-laid-back-webgl.png`, `close-up-ledge-laid-back-webgl.png`, `close-up-hole-flat-webgl.png` and `close-up-hole-laid-back-webgl.png`: 3x, no smoothing. The holes lie in the floor under the walls beside them.

## Size

- Estimated L, actual L: about 2,000 source lines, 600 test lines.
- Risk: low to medium. The shared changes are `board-floor.ts` (levels, seams, scenery), which change nothing on a floor without ledge or boulder rooms, and an unrolled decoration kind.
