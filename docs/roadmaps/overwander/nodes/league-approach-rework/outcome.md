# Outcome: league-approach-rework

## Built

- **Elevation.** `readApproachLevels(floor)` (`src/overworld/dungeon/approach.ts`) gives each row's terrace level: halls are flat, every flight row stands `STEP_RISE` (1) level over the row south of it, so a flight's top row is level with the hall it climbs into, each hall stands higher than the last, and the Champion's hall and the Summit's legend's hall are highest. The board reads it in `board-floor.ts`: `level` is the row's level (rock one more), flight cells are `seam` (a face with a way through, drawn as a slope, never a cliff), and the rock either side rises with the flight so its sides are cliff faces. Both renderers read `ground.level` and `ground.seam`, so WebGL and the 2D fallback share it. Walking needed no change: the walk rules ignore levels, and the shared walk (`held-walk.ts`, `walking.ts`) steps flight cells like any floor.
- **Lengths.** Elite Four links 10, Champion 14, Summit 20 (`src/data/overworld/dungeon-approaches.ts`). A test keeps the order and the minimum of 10.
- **Entrance.** The way in is the south end of the first hall, on the middle column, facing north, for the League and the Summit's foyer. A doormat (`findMatMark`, three cells wide across the carpet's foot, in the look's stair palette) marks the threshold.
- **Deep halls (layout fix).** `HALL_ROWS` is 8. Each member, the Champion and the legend stand in their hall's top row, in front of the flight or seal, facing south toward the way in (members: sight 3, wide 4, so they see the three rows before them across the hall). At least 5 carpet cells lie between the hall's south edge and them (6 cells in the 8-row hall). The player on the entry cell is not seen; the member spots them three cells before him.
- **Carpet.** `CARPET_WIDTH` (3) columns on the entrance's column, from the entrance row up through every flight to the Champion's seat (`readFlightRunner` in `src/canvas/dungeon/runner.ts`). Floors without flights keep the old runner. The Summit has no carpet in its look.
- Seals, legacy run mapping and hall looks unchanged. Member sight now faces south from the top row (tests rewritten: rows seen, entry unseen, hall depth).

## Digests changed

Only the two hand-built floors in `floor-digests.test.ts`: League `c276e751cc135e6e` to `a93f09e0c698b8ba`, Summit last floor `0cf2f2646e96169b` to `7733b0c7231d6a6f` (after the deep-hall fix). The 14 theme digests for every other kind pass unchanged.

## Tests and checks

- New in `test/overworld/dungeon/approach.test.ts`: length order and minimum 10, entrance position and facing, 3-wide carpet to the last seat, climb levels. Updated `skins.test.ts` (entry is on the carpet), sight test.
- `pnpm typecheck` exit 0, oxlint exit 0 on the touched files, oxfmt clean. Vitest over approach, legacy, elite-four, victory-road, `test/dungeon`, `test/canvas/dungeon`, `test/game/dungeon`, floor-digests: pass. `test/db/dungeon-elite-four.test.ts` and `dungeon-victory-road.test.ts` (db config): 20 passed.
- A wider run of `test/overworld/dungeon` while typecheck ran timed out in the currents and ledges puzzle tests (load, untouched code); not re-run.

## Renders (`renders/`, headless Playwright, 1440x900 and 390x844, real game with its UI via `pnpm dungeon:open`)

`before-*` and `after-*`: league entrance (desktop, phone), league climb and champion (desktop, and phone after), summit entrance and climb (desktop, phone). After also: league hall, league mid, league down (walked back down a flight), summit mid. Viewed: before league entrance/champion desktop, before summit climb desktop, after league entrance/climb/champion/down desktop, after league climb phone, after summit entrance/climb desktop, after summit mid phone. Not viewed: the other before/after frames. Walked up a League flight (members marked beaten in the dev db) and back down on desktop, and up on phone.

## For the maintainer

- One level is two cells tall in the laid-back scene, so a 1-level step row is steep and the flight reads as a tall stair between rock terraces. `STEP_RISE` is one constant if a gentler climb is wanted.
- On a flight the painted steps hide the carpet; the carpet shows in the halls.
- On the flat phone board elevation shows only as the rock's cliff bands beside the flight.
- Renders not yet shown to the maintainer.

## Layout fix renders (`renders/after2-*`, 1440x900 and 390x844)

`after2-league-entrance`, `-hall` (member spots the player three cells out), `-flight`, `-champion`, and `after2-summit-entrance`, `-flight`, `-hall`, desktop and phone. All viewed. The first Summit phone pair showed the Vite dev overlay ("aborted", a dev-server socket message, not the game), so they were retaken with the overlay hidden. The Summit foyer stays 5 rows (no member there). The earlier `after-*` frames show the superseded 7-row layout. Checks rerun: typecheck exit 0, oxlint exit 0 on touched files, related vitest and the two db files (20 tests) pass.
