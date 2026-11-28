# Log: dungeon-gimmicks

## 2026-11-28

- Branched `feat/dungeon-gimmicks` from `feat/league`.
- Read the brief, the dungeon-puzzle v3 contract, the dungeon-floor contract and the dungeon-board outcome.
- The brief owns `puzzles/grid-search.ts`, but the registry's glob calls `default()` on every file in `puzzles/`, and the contract says the folder holds no helpers. Put the search at `src/overworld/dungeon/grid-search.ts`.
- `searchGrid` works on numbered states with an `expand` callback, a cap (60,000) and an optional whole-space walk that also answers whether every state can still reach a way out. Themes pack their states into numbers (room index in 7 bits, then their own pieces).
- Boulders, first cut: a per-step whole-space search was 50 ms a room, about 60 s for the contract's 1,600 rooms. Moved the trap check to a search by pushes (each state is the boulder layout and the walker's part of the room, flooded once per layout into typed arrays) and only tried pushes beside boulders: about 10 s. The per-step search still gives the length and the solution.
- Boulders: one move rule on packed numbers (`moveBoulders`), which `step`, `solve` and both searches call, so they cannot drift.
- Boulder pulls: a pull is taken 85% of the times one is possible, 40 + 24 per depth moves. Band `[6 + 1.5 depth, 80 + 10 depth]`; 200 seeds per depth all land in it.
- Shields: rock covers rim cells beside the exit so at most two boulders are needed. Trying shields in either order cut the empty rooms on real floors from 14 of 39 to 6 of 39. The rest have doorways too close or no pull that leaves the goal.
- Gates: arms always include the two along the wall, so each turnstile closes its gap; before that, many rooms could be walked round. Band `[6 + depth / 2, 80 + 10 depth]`.
- Ledges: a trench a level down across the room between the doorways, ledges on both rims, ramps only on the far rim. Doorways close on both axes get a basin instead. Real floors: 0 of 40 rooms flat.
- Drawing: the maintainer wants raised features through the terrain path. The ledge levels and ramps go into the board's `level` and `seam`, so the trench rims are the sheet's cliffs and the ramps are slopes. Boulders go in as the board's scenery (a new `Decoration.LooseBoulder` with one picture, so a pushed boulder keeps its look). The `Boulder` and `Ledge` painters draw nothing. Holes, switches, barriers and gates are painted in code.
- Levels in a ledge room are negative (0 the corridors, -1 the trench), so floors without ledges keep every level as before.
- Demo: `/demo/board` gets Boulder, Ledge and Gate rooms on Victory Road floors 1 to 3, the walker standing in the first room's doorway. The old fake boulders on the puzzle floor are gone.
- Shots taken with Playwright against `pnpm dev`, WebGL (SwiftShader) and the canvas fallback (WebGL off), Desktop and Tablet upright frames. Dev server stopped.
- No Victory Road theme table exists in `dungeon-floors.ts`; appended a change request to `contracts/dungeon-puzzle.change-request.md`.

## 2026-11-28, readable rooms

- Review: the ledge shots showed no trench, the turnstile was a hairline, and the shots were framed on the doorway.
- Ledges: a dump of the demo room showed a trench three columns wide running north to south, and the flat shot did show its rims, so the levels reached the board. Three things hid it. Its rims faced east and west, so laid back they drew as side cliffs, the same picture as the rock walls. The trench floor was the same cave ground as the rest of the room. And the walker stood in the doorway at the room's corner.
- Fixes:
  - A trench runs across the camera's view whenever the doorways allow it, so its near rim's cliff faces the camera.
  - The board lowers a trench half a level (`LEDGE_DROP`), so a ledge stands half as tall as a wall and reads as a lip.
  - The trench floor is the volcano's earth (the mountain's in a volcano look), which the sheet blends at its edge.
- Demo: each puzzle floor is drawn from up to 24 seeds, and the walker stands on the open cell nearest the middle of the best room. The best boulder room has two boulders and the most holes or barriers. The best ledge room has a trench across the view, and the best gate room has the most gates.
- Turnstile redrawn as boxes:
  - a stone post with a brass cap;
  - wooden arms a third of a cell wide, reaching the far edge of the cell each covers, with a dark rim and a contact shadow;
  - sides facing the camera are shaded from the viewer's left, as the gate model is;
  - flat on, the boxes have no rise.
- Retook the 12 shots and added two close-ups, each 3x with no smoothing.

## 2026-11-28, review fixes

- Holes, switches and barriers were painted on the overlay, over walls. The board had no hook for ground marks, so I added one: `CellLook.mark` in `terrain-cell.ts`, the single path both renderers compose a cell through, fed by `BoardGround.mark`. `BoardGround.marks` goes into the chunk view's window key, because the WebGL scene repaints its ground only when that key changes. The marks are 16-pixel pictures in the terrain's own scale, made in `painters/boulders.ts`.
- Real-floor bands: doorways placed a cell or two apart left no room for a puzzle. `drawFloor` now draws again when a puzzle room's doorways are under `PUZZLE_DOORS_APART` (5) apart, or when its solution misses the band.
- Boulder rooms still came out empty when a hole sat in a room corner: it can be pulled out of from one cell only, and the random walk missed it. The pull walk now walks again, up to 30 times.
- Every theme also checks the room entered by its exit doorway (`enterByExit`).
- Gate turns are refused when an arm would sweep through a doorway. A sweep through the walker's cell can only happen by landing on the cell the walker steps into, so it has no case of its own; the test covers the turn as refused.
- Painters take heights from `boardView().rise`. The barrier no longer stands up: it is a floor mark.
- `LooseBoulder` uses `boulder-brown`.
- Demo floors are cached per theme and stop at the first full-scoring room. The walker stands on a cell reached from the entry.

## 2026-11-28, review round 2

- The real-floor band tests now count floors that have puzzle rooms and want 85 of 90. With `solveLedgeRoom` broken to answer null, the ledge test failed ("expected 0 to be greater than or equal to 85"). The break was then reverted.
- The floor rule moved to `contracts/dungeon-floor.change-request.md`, with a pointer left behind in the puzzle change request.
- Dropped `sweep === player` from the gate refusal: an arm sweeps through the walker only by landing on the cell they step into, which the landing check already refuses. Comments and the test name now say so.
- The pit mark test checks for darkness rather than an exact colour.
