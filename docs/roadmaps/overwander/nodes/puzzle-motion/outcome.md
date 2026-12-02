# Outcome: puzzle-motion

## Built

- **Cause.** The rules resolve a move as one step and the board drew the walker and every piece from the final cells, so an ice slide snapped (the chunk view snaps any jump past about 2.8 cells), a boulder jumped, and a warp, a crack and a barrier flip had no cue. `review.md` has the theme by theme read.
- **Motion layer.** `src/game/dungeon/motion.ts`: `readMotion(before, after, way)` reads what a step passed through off the two walks (ice cells, `readRidePath` for belts and currents, the line a pushed boulder or stone took, the pad ends, the tile that broke, the barrier set that flipped, a ledge's two-cell hop), and `createMotionPlayer` shows it beat by beat on timers. The rules and `FloorWalk` are unchanged and stay the truth.
- **Store and held walk.** `store.motion` (the view) and `store.moving()`; `store.step` refuses while a forced move plays. `hold.ts` waits for it before its next step and drops a press or a pressed cell that arrives meanwhile. `FloorWalk.kept` and `readRoomState` still work: the board reads them as before.
- **Board.** `readFloorBoard` takes the view: the walker on the shown cell, a pushed piece on its shown cell (and not yet on the rules' cell), a cracking tile whole, the follower a cell behind a carry. The chunk view has a `pose` prop: `slide` and `hop` hold the standing frame, `push` plays the walk with a lean of 7 percent of the sprite's height, `hop` also lifts the sprite in a sine arc (shadow stays).
- **Effects.** `src/canvas/dungeon/effects.ts` on the overlay: pad flash at both ends, a crack then dust for thin ice (the tile stays whole until it gives way), a barrier rising or lowering.
- **Paces.** Carry 150 ms a cell (faster than the 250 ms walk; slower would not snap, faster would), push lead 110 ms then 140 ms a cell for a stone, hop 340 ms, warp 300 ms between the ends.
- **Demo.** `/demo/board` Dungeon select gets ice, thin ice, warp pad, conveyor, current, barrier and sliding stone rooms.

## Interpretation

- A piece moves cell by cell (scenery hops between cells at the push pace), not by sub-cell offset: the board's scenery is keyed by cell and moving it between cells would be a chunk-view change. The walker is eased by the view.
- The charsets have no push frames, so a push is the walk cycle plus a lean.
- Boulder pits and switches still change their mark when the rules change, not when the boulder lands.

## Files outside the owned paths

`src/game/dungeon/` (motion, store, hold), `src/components/overworld/dungeon/` (Layer, FloorCanvas, demo), `src/canvas/overworld/chunk-view/index.ts` (the `pose` prop and draw offsets).

## Tests

`test/game/dungeon/motion.test.ts` (fake timers): the shown cell of an ice slide between frames, one cell a pace; a pushed boulder (arrives on the cell, leaves at 110 ms) and a stone cell by cell; pad flashes at both ends; a crack stays whole then breaks; a store refuses steps and presses while carried and the held walk goes on after. `test/game/dungeon` and `test/canvas/dungeon` pass (92 tests). `pnpm typecheck` and oxlint (no errors) on touched folders pass.

## Renders

`renders/*.gif` for ice, boulder, stone, conveyor, current, pad, cracked, barrier, ledge: about 3 s each, recorded from `/demo/board` (Playwright video cut to GIF). The walker is small on the desktop board, so the pose is hard to judge there; the board scroll, boulder hop, crack and pad flash read. I looked at contact sheets of ice, boulder and cracked only.

## For the maintainer

Not shown to the maintainer: `review.md` was written and built in one run, and the recordings are unreviewed by them.
