# Outcome: dungeon-puzzle-state

## Built

- **Cause.** `stepWalker` in `src/game/dungeon/rules.ts` built a room's state from `built.start.extra` on every entry, and the doorway exit in `stepInPuzzle` dropped it (`puzzle: null` in `standOn`). So a room left and walked back into, most often from the exit side after crossing, was reset: pushed boulders, filled pits, held switches, turned gates were back as built. The board drew every room but the walker's own as built too (`src/canvas/dungeon/board-floor.ts`, `painters/gates.ts`).
- **Fix.** `FloorWalk` has a new `kept` map (room index to `PuzzleState`). Leaving a room by a doorway stores its state there; entering takes the kept `extra` (the walker's cell is the doorway they came in by). `readRoomState(walk, index)` gives the walker's own state in the room they stand in, else the kept one, else null (as built). It works for every theme at once, since all keep their pieces in `PuzzleState.extra`: boulders, sliding stones, switches and barriers, gates, spinners, cracked floor, and the rest.
- **Floor visit only.** `createFloorWalk` starts with no kept rooms, and the store makes a fresh walk on every `enter` (open, resume, climb, fall), so leaving by the stairs and returning starts the floor afresh. Nothing is added to the run record or the database.
- **Drawing.** The board's boulder, stone, cracked, barrier, spinner and gate reads now go through `readRoomState`, so a room left shows as it was left. `PaintedCell` gets `roomState(index)`. Thin ice now shows every room's broken tiles and seals each room's exit by its own state, not only the walker's.
- `store.route` and `hold.ts` are unchanged and work: route walks spread the kept map through `stepFloor`.

## Tests

- New `test/game/dungeon/puzzle-state.test.ts`: for every registered theme, 4 seeds by depths 0, 2, 4, 6: walk the solution forward out of the exit, back in at the exit (state equals what was left), back to the start through the room, forward again to the exit. Plus a test that a new `createFloorWalk` keeps no room and enters it as built.
- Updated three tests that asserted the old reset: `rules.test.ts`, `store.test.ts`, `boulders.test.ts`.
- `test/game/dungeon`, `test/overworld/dungeon` and `test/canvas` pass; `pnpm typecheck` and oxlint (exit 0) on touched files pass.

## For the maintainer

- The back walk through a room that moves no piece is asserted for ice, plain, boulders, dark and stones. Gates, belts, thin ice, ledges and currents have no such walk, with the room as built or as kept (a gate turns when touched, belts and currents carry on, ice breaks, a ledge drops one way). The test asserts keeping never closed a way the room as built had, and that the kept room is intact on re-entry.
- Floor-level wing themes (barriers, pads, clues wings) never leave their room, so their state was already kept in the walker; the test skips them.
- A player who walks back and pushes pieces around can still spoil a room themselves, as inside a room before.
