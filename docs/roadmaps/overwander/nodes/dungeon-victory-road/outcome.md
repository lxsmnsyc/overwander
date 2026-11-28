# Outcome: dungeon-victory-road

## Built

- `src/data/overworld/dungeon-floors.ts`: `VICTORY_ROAD_THEMES`, Boulders, Ledges and Gates for floors 1 to 3.
- `src/data/overworld/dungeon-victory-road.ts` (pure):
  - `ROAD_TRAINERS` 2.
  - `isRoadFloor(floor)`: true for floor indices 0 to 2.
  - `getRoadTheme(floor)`: the floor's entry of `VICTORY_ROAD_THEMES`, or null off the road.
  - `listRoadFoes()`: an ace on the stairs and two in the rooms.
  - `getRoadClearKey(towerKey)`: `${towerKey}:road`, the `dungeon_clears` key of the road at one tower.
- `src/overworld/dungeon/kinds/elite-four.ts`:
  - Floors 0 to 2 are `generateFloor` floors with `theme: getRoadTheme(floor)`, the road's foes and `branchEnds: 'trainers'`.
  - The draw also drops stashes, which only the fallback maze would still have.
  - Floors 3 to 7 are unchanged ladder rooms.
- `src/overworld/dungeon/floor.ts` and `plan.ts` (dungeon-floor v3 to v4, change request open):
  - `FloorRequest.branchEnds?: 'trainers'` and `PlanOptions.trainerEnds`.
  - With it, a floor has no more side branches than room fights, the room behind the branch puzzle included. Each branch room ends in a trainer, with no stash, key or lock. A field-move block may still close one.
  - Without it, the plan draws the same numbers in the same order, so other kinds' floors do not move.
- The climb hook and the start choice (dungeon-run v8 to v9, accepted):
  - `DungeonKindSpec.onClimbed?(run, transaction)` in `src/server/dungeon-registry.ts`, called by `advanceDungeonRun` inside its transaction with the run on its new floor.
  - `DungeonStartFloor` takes `Sql | Tx`.
  - `openDungeonRun(uid, ref, party, partner, now, from?: 'start')` in `src/server/dungeons.ts`, and `readDungeonStart(uid, ref)`.
  - Browser: `openDungeonRun(ref, party, partner?, from?)` and `readDungeonStart(ref)` in `src/auth/dungeon.ts`. `from` is sent as `'start'` or null and checked by `RUN_START` in `src/server/validate.ts`. The read uses `requireReader` and `readOnly`.
- `src/server/dungeon-victory-road.ts`:
  - `recordVictoryRoad(run, tx)`, the tower's `onClimbed`: on the climb onto the landing (new floor index 3), inserts the road's `dungeon_clears` row on the climb's transaction.
  - `hasWalkedVictoryRoad(connection, uid, key)`.
  - `readTowerStartFloor(connection, uid, ref)`: 0 without the road, `LANDING_FLOOR` with it. There is no title check.
- `src/server/dungeon-elite-four.ts`: registers `onClimbed: recordVictoryRoad` and the new `readTowerStartFloor`. `onFoeWon` is `payMemberMark` again.
- The gate's entrance window:
  - `src/game/dungeon/entry.ts`: a League entry carries `start` when the start floor is above 0. A failed read leaves it out.
  - `src/components/overworld/dungeon/forms.tsx`: with `start`, the dock holds "Start from floor 1" and "Start at the landing" (the primary, on the right) in place of "Choose a party". `EntryAnswer` gains `'start'`.
  - `flows.ts` passes `'start'` to `store.open`, and `store.ts` passes it to `openDungeonRun`.
  - Text `entry_landing` and `entry_from_start` in en, ja and es.
- `docs/mechanics/npc-league.md`: the road's themes, aces and trainer-ended branches, where a climb starts, the choice and the restart rule.
- Tests:
  - `test/overworld/dungeon/victory-road/floors.test.ts` (7) and `other-floors.test.ts` (1, a fixed-seed Hideout floor drawn without `branchEnds`, matching `feat/league`).
  - `test/db/dungeon-victory-road.test.ts` (10, with a throwing `onClimbed` that leaves the run on its floor and its `beaten` list kept, and a room fight paid again in the next window).
  - `test/components/dungeon/flows.test.ts`: the `'start'` answer reaches `store.open`, and the two lines in three languages.

## Deviations

- No `src/overworld/dungeon/kinds/victory-road.ts`. `run-floor.ts` calls the default export of every file in `kinds/` and throws for two files of one kind, and the road is floors of `DungeonKind.EliteFour`. The road's draw is in `kinds/elite-four.ts`, and its plan is in the data file.
- `VICTORY_ROAD_THEMES` holds the numbers 2, 9 and 3 under a type-only `PuzzleTheme` import. oxc does not inline const enums across files. The theme files load `dungeon-floors.ts` while `puzzles/index.ts` is still loading, so reading `PuzzleTheme.Boulders` at module level could meet an undeclared enum. `floors.test.ts` pins the numbers to the names.
- `floor.ts` and `plan.ts` belong to dungeon-floors. The orchestrator asked for the change here, and it is written up as dungeon-floor v3 to v4.
- The Gold table total in `docs/strategy/dungeons.md` is left to the orchestrator (nine fights, 225k to 540k).

## Stubs left

- None for this node.

## Gotchas

- A floor with puzzles cannot be compared with `toEqual`: each draw makes a fresh `solved` closure. `test/game/dungeon/run-floor.test.ts` now leaves `solved` out of the comparison.
- Tests that open the tower expecting the landing must give the player the road first: insert a `dungeon_clears` row under `getRoadClearKey(key)`. `test/db/dungeon-elite-four.test.ts` does so in `grantRoad`.
- A branch trainer can stand behind a cut, smash or surf block, so a player without the field move cannot reach that paying fight.
- Road floor foe ids are `${floor}:${room}:${n}` on generated floors, so the guard is not `${floor}:0:0`. Find it by tier.

## Proposed learnings

- Compare drawn floors without `puzzles[].solved` | the closure is new on every draw, so `toEqual` fails on any themed floor | test/ | yes

## Verification

- `pnpm exec vitest run test/overworld/dungeon/victory-road`: 2 files, 8 passed, exit 0.
- `pnpm test:db test/db/dungeon-victory-road`: 10 passed, exit 0.
- check-touched against `feat/league` after the review fixes: script exit 0. Typecheck exit 0, oxlint exit 0, related tests 97 files and 932 tests exit 0, db tests 5 files and 74 tests exit 0.

## Size

- Estimated M, actual M to L: about 300 source lines and 420 test lines, with the climb hook, the start choice and trainer-ended branches.
- Risk estimated medium, measured low. The tower's ladder floors and the fights are unchanged. Only the start floor and floors 0 to 2 move.
