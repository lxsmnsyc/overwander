# Outcome: puzzle-ledges-mainline

## Built

- **Room model** (`src/overworld/dungeon/puzzles/ledges.ts`, rewritten): one ground level; a lip is a one-way edge, hopped (two cells, one move) when walked into the way it faces, shut every other way, never stood on. Rock bands (2 thick, laid from the room's rim) and lip segments are searched for until the room has: the exit out of reach on foot, a tempting drop on a straight line to the exit that lands at least 4 moves worse (read along the way down), a shortest way at least 5 moves longer than the straight distance, a loop of at least 3 away from the exit followed by a drop, and no reachable cell that cannot reach the exit. Parts the brief does not need are pruned.
- **No north lips.** Facings are the way down and both sides, minus north; an exit-north room gets east and west lips alone.
- **Lip look** (`src/canvas/dungeon/painters/ledges.ts`): lit top, lit edge, shaded face (hanging over the ground beyond when it faces south), shadow past it, chevron pointing the way down. Cells stay flat; the existing hop (`motion.ts`) is unchanged. The overworld has no hop ledge, so this is new.
- **Painter registry fix** (`src/canvas/dungeon/painters.ts`, outside the node's paths): `loadPainters` threw on the helper files `flight.ts` and `stairs.ts`, stopping registration after `doors`, so Gates, Ice, Ledge, Pads and Stones painters were missing and drew as the magenta unknown tile. Files without a factory are now skipped.
- Cleaned the trench code out of `board-floor.ts`, the stale comment in `rules.ts`, the Ledges demo score (`demo.tsx`) and the puzzle render tool (`render.run.ts`).

## Tests

- `test/overworld/dungeon/puzzles/ledges.test.ts` (rewritten, 7 tests, about 130 s): contract; hand room (hop, no climb back, never stood on, east lip shut from the east); 4 room shapes (east, west, south, north exits) x 8 depths x 30 seeds: solvable, solver length equals the measure, exit needs a lip, tempting drop, loop and drop after it, no stranded cell, no north lip, paired rock, no thin island; exit-north rooms hold east and west lips only; the board reads each lip with its facing; real Victory Road floors stay in band with lips (at least 85 of 90 draw a puzzle).
- `test/canvas/dungeon/painters.test.ts` (new): every painter file with a factory registers its tiles and none draws as the unknown tile, helper files are skipped, the Ledge tile is painted.
- Ran: `test/overworld/dungeon`, `test/game/dungeon`, `test/canvas/dungeon` (all pass; the three theme 9 cases in `walls`, `stairs` and `puzzle-state` failed once on timeout under a parallel run and pass alone, see below). `pnpm typecheck` clean, `oxlint` exit 0 on touched files, `oxfmt` run.

## Digests changed

`test/overworld/dungeon/floor-digests.test.ts`, theme 9 (Ledges) only: `95df7280d57e33ac` to `afaa36ce58abc139`. (The rework outcome listed `a653a731391a52bb`; the file held `95df7280d57e33ac` before this node.) Every other theme's digest is unchanged: the file's other 15 tests pass untouched.

## Renders (`renders/`, all viewed)

- `sample-1..4-game.png` and `-diagram.png`: the phase 1 samples (old generator), diagrams mark IN, OUT, the tempting way, the short drop, the walk back and the solution loop.
- `exit-north-desktop-game.png`: an exit-north room after the change, real game with UI, 1440x900: east and west lips only.
- `phone-game.png`: a room at 390x844 (flat board), lips and chevrons read.

## Not done and for the maintainer

- The maintainer has not approved the samples (box left unticked in the brief).
- About half of real rooms (doors off the middle, adjacent sides, corner columns) keep a best-effort layout without the tempting drop. A constructive generator would fix that.
- Generation is slower (about 0.3 s a floor); the theme 9 cases of `walls`, `stairs` and `puzzle-state` take 100 to 180 s against a 180 s timeout and failed once when run in parallel with the whole dungeon suite. Raising their timeout, or a faster search, is needed.
- Existing runs on Victory Road floor 1 see different rooms.

## Dropped

The maintainer did not approve the samples and dropped the ledge puzzle on 2026-12-03. `puzzle-ledges-drop` removes it. Only the `loadPainters` fix from this node stays.
