# Outcome: league-approach-rework

## Built

- **Elevation.** `readApproachLevels(floor)` (`src/overworld/dungeon/approach.ts`) gives each row's terrace level: halls are flat, every flight row stands `STEP_RISE` (1) level over the row south of it, so a flight's top row is level with the hall it climbs into, each hall stands higher than the last, and the Champion's hall and the Summit's legend's hall are highest. The board reads it in `board-floor.ts`: `level` is the row's level (rock one more), flight cells are `seam` (a face with a way through, drawn as a slope, never a cliff), and the rock either side rises with the flight so its sides are cliff faces. Both renderers read `ground.level` and `ground.seam`, so WebGL and the 2D fallback share it. Walking needed no change: the walk rules ignore levels, and the shared walk (`held-walk.ts`, `walking.ts`) steps flight cells like any floor.
- **Lengths.** Elite Four links 10, Champion 14, Summit 20 (`src/data/overworld/dungeon-approaches.ts`). A test keeps the order and the minimum of 10.
- **Entrance.** The way in is the south end of the first hall, on the middle column, facing north, for the League and the Summit's foyer. No stair mark is drawn on it.
- **Carpet.** `CARPET_WIDTH` (3) columns on the entrance's column, from the entrance row up through every flight to the Champion's seat (`readFlightRunner` in `src/canvas/dungeon/runner.ts`). Floors without flights keep the old runner. The Summit has no carpet in its look.
- Seals, member sight, legacy run mapping and hall looks unchanged. The first member now stands in front of the entrance facing north, so he no longer sees the entry cell (test changed).

## Digests changed

Only the two hand-built floors in `floor-digests.test.ts`: League `c276e751cc135e6e` to `255a562b54bccb78`, Summit last floor `0cf2f2646e96169b` to `25e67e12c39629a5`. The 14 theme digests for every other kind pass unchanged.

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
