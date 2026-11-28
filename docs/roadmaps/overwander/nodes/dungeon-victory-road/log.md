# Log: dungeon-victory-road

- Branch `feat/dungeon-victory-road` from `feat/league`.
- `kinds/victory-road.ts` is not created. `run-floor.ts` calls the default export of every file in `kinds/` and throws for two files of one kind, and the road is floors 0 to 2 of `DungeonKind.EliteFour`. The road's drawing is in `kinds/elite-four.ts`, and its plan in `src/data/overworld/dungeon-victory-road.ts`.
- `VICTORY_ROAD_THEMES` is written as the numbers 2, 9 and 3 with a type-only `PuzzleTheme` import. oxc does not inline const enums across files (checked with `transformWithOxc`), and the theme files load `dungeon-floors.ts` while `puzzles/index.ts` is still loading, so reading `PuzzleTheme.Boulders` at module level could meet an undeclared enum. A test pins the numbers to the names.
- Stashes: `generateFloor` has no option to leave them out, and `floor.ts` is not this node's. The road's draw returns the floor with `stashes: []`, so the board shows none and `claimDungeonStash` refuses any id.
- The record: `advanceDungeonRun` has no kind hook. The road is written in `onFoeWon` when the guard on floor index 2 is beaten, as a `dungeon_clears` row under `${towerKey}:road`. The sweep does not touch `dungeon_clears`.
- The start choice ("may still choose floor 1") needs a new `openDungeonRun` argument. Raised as dungeon-run v8 to v9 in `contracts/dungeon-run.change-request.md`. Not built.
- `test/game/dungeon/run-floor.test.ts` compared floors with `toEqual`, which fails for any floor with puzzles because each draw makes a fresh `solved` closure. The comparison now leaves `solved` out.
- `test/db/dungeon-elite-four.test.ts` and `test/overworld/dungeon/elite-four/plan.test.ts` pinned the placeholder (an ace alone, start at the landing). They now give the road in setup and expect the road's foes.

## Round 2 (orchestrator accepted dungeon-run v8 to v9)

- `onClimbed` on `DungeonKindSpec`, called by `advanceDungeonRun`. The road is now written on the climb from floor 3 onto the landing. A db test beats floor 3's stairs ace, loses before climbing, and finds no road.
- `openDungeonRun(..., from?: 'start')` with `RUN_START`, and `readDungeonStart`. The League gate's window offers "Start from floor 1" and "Start at the landing" when the start floor is above 0.
- `FloorRequest.branchEnds: 'trainers'` in `floor.ts` and `plan.ts`: no more branches than room fights, each ending in a trainer, no stash, key or lock. Written up as dungeon-floor v3 to v4. Over 8 seeds a floor, every road floor had 1 or 2 branch rooms, each with a trainer.
- `flows.ts` calls `store.open(ref, party)` with two arguments unless the start is asked for, so the existing flows test's `toHaveBeenLastCalledWith(REF, party)` holds.
