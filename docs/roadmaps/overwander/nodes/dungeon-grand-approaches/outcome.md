# Outcome: dungeon-grand-approaches

## Built

- **Lengths (chosen from the renders).** Summit 20 cells, Champion 12, between Elite Four rooms 6; every flight is 5 cells wide (`src/data/overworld/dungeon-approaches.ts`). At 6 a link reads as a short flight between halls, at 12 the Champion's climb fills about a screen and a half, and at 20 the Summit's runs off the top of the desktop frame, so the order Summit > Champion > link is visible at a glance and not only in the numbers. A test checks the order.
- **Summit.** Floor 4 is a foyer (9x5, the way in set into its top row), the 20-cell flight, then the legend's hall (9x7) with the legend on the seat in its top row. Floors 0 to 3 are unchanged, and the floor count stays 5.
- **League.** Floors 0 to 2 (Victory Road) are unchanged. Floor 3 (the landing) is now the whole League on one floor, `TOWER_FLOORS` is 4: five 9x7 halls from the south up, the four members' in order and the Champion's, joined by three 6-cell flights and one 12-cell flight. No stairs (the Champion is the boss, so the floor is the top). Each member stands in the middle of their hall facing north, and sees the whole top three rows of the hall (`wide` on `FloorFoe`, a band 9 cells across), so there is no way to the seal that skips them.
- **How the stairs close and open.** A flight's foot is a row of `seal` doors (`FloorDoorKind` `'seal'`, tile `Door`, `pair` = the member's foe id). The walker's rules (`isDoorOpen` in `src/game/dungeon/rules.ts`) open it once the server says that foe is beaten. The board draws a gold gate of bars over the steps of those cells (`painters/flight.ts`) and stops drawing it when the member is beaten. The solver treats seals as open (the walk beats the guard). The server does not check the order of fights: it checks only that the boss is beaten for a clear, as before.
- **Staircases.** `Floor.flights` (optional, so every other floor's digest is untouched) lists the rectangles. They are plain floor cells under a mark per cell (`findFlightMark`, left rail, middle, right rail, four steps to a cell) in the look's stair palette, drawn through `BoardGround.mark`, so WebGL and the 2D fallback share it. The rock either side is two cells at least and paired (`checkFloor` and `findThinIslands` run over both floors in a test).
- **Per-room looks.** `getFoeMember(tower, foeId)` and `getRoomMember(tower, room)` replace `getFloorMember`: foe ids are `${floor}:${room}:0`, so the room names the member (the Champion is room 4). `FloorLook.halls` holds one skin per hall and `readSkinAt` picks by row, changing at the middle of each flight, so each hall keeps its type-coloured look and the Champion's keeps the ivory and gold. The server's roster, battle row and member mark read the member off the foe id. `CHAMPION_FLOOR` is gone (`CHAMPION_ROOM`, `MEMBER_ROOMS` replace it).
- **Demo.** `/demo/board` Dungeon select gained the League floor at five spots and "Summit last floor, long stairs" (`DemoFloor.SummitStairs`); the League and Summit entries go through the real `drawRunFloor`.

## Old runs

`src/overworld/dungeon/legacy.ts` (`mapLegacyRun`) is applied in the server's one run-row reader (`readRunRow`), so no row is rewritten and nothing is backfilled. A stored League run on old floor 4 to 7 lands on floor 3 with the members before it beaten: old floor `3 + n` held member `n`, so members `3:0:0` to `3:(n-1):0` are added to `beaten`, and the foe the old floor had beaten (`f:0:0`) becomes `3:n:0` (the old Champion floor 7 becomes room 4, `3:4:0`). Old floor 3 is already the new floor 3 and its first member's id is unchanged. Beaten ids are kept by a union, so reading a row again (after the server wrote the new ids back) changes nothing. The Summit keeps floor index 4; only the legend's id moves from `4:0:0` to `4:1:0`. The mapped player stands at the League floor's entry with the opened flights behind them. Tests: `test/overworld/dungeon/legacy.test.ts`.

## Digests changed

None of the existing ones. `floor-digests.test.ts` hashes `generateFloor`, which this node does not touch; all 14 theme digests still pass for every kind, League and Summit included. Two digests were added for the new hand-built floors (the League floor and the Summit's last floor, over two seeds each).

## Tests and checks

- New: `test/overworld/dungeon/approach.test.ts` (length order and width, `checkFloor` and no thin wall over 20 seeds each, the Summit walk to the legend, each League flight shut until the member before is beaten and the Champion's seat reached only after all four, wide sight), `legacy.test.ts` (old index mapping), skins tests for halls and `readSkinAt`.
- Updated: `elite-four/plan.test.ts`, `victory-road/floors.test.ts`, `canvas/dungeon/skins.test.ts`, the two `test/db` League files (typecheck only: they need the test database and were not run, and their member and climb flow was rewritten for one floor).
- `pnpm typecheck` exit 0, oxlint exit 0 on the touched folders and files, oxfmt on every touched file. Vitest over `test/overworld/dungeon`, `test/game/dungeon`, `test/canvas/dungeon`, `test/dungeon`, `test/components/dungeon` and `test/model/dungeon-record.fake.test.ts` passes.

## Renders

`renders/`: `before-*` are the old ladder halls (League first and fourth member, the Champion, the generic Summit floor, since the old Summit's last floor has no demo entry) and `after-*` the new floors, desktop (laid back, WebGL) and phone (upright), by day: League first hall with the sealed stairs, a link between members, the foot of the Champion's stairs, the Champion's hall, and the Summit's long stairs. The 2D fallback was not re-rendered (it shares `terrainCell` and the mark path).

## For the maintainer

- The lengths are one file to change.
- Renders approved by the maintainer: not yet.
- The server does not enforce the order of the four fights (the seals do, in the client). A modified client could fight the Champion first. A clear still needs the Champion beaten.
- A League run mid-climb on an old floor is read as if standing at the League floor's entry, with its earlier members beaten.
- The carpet is now one runner along the whole floor's middle, under the flights' steps.
- A seal bump says nothing (the gate is the message); there is no new text, so no translations.
