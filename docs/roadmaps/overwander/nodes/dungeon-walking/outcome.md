# Outcome: dungeon-walking

## Built

- `src/game/dungeon/rules.ts`, pure:
  - `createFloorWalk(floor)`: the walker on the floor's entry, facing north.
  - `stepFloor(walk, direction, openings)` handles the floor outside puzzle rooms. Rock, pits, boulders and barriers stop a step. A lock opens once its key cell is walked over. A cut, smash or surf block opens when `openings.fieldMoves` has its kind. A ledge is walked as floor, as the solver does, until the data carries a direction. An unbeaten foe stands in the way, and an unbeaten horde is contact (the step is held). A puzzle room is entered only at its `entry` or `exit` cell and starts from `built.start.extra`. Inside a room every step is the theme's `step` (Plain for a theme not registered). A refused step from a doorway toward the corridor leaves the room and drops its state, so re-entry resets it.
  - `findFoesSeeing(floor, cell, openings, keys)`: each foe looks along `facing` for `sight` cells. Wall, boulder, barrier and gate cut the line, and so do a door or block while shut. Beaten foes and hordes see nobody.
  - Helpers: `findNextCell` (no wrap, -1 off the grid), `findPuzzleAt`, `findDoorAt`, `findFoeAt`, `findStashAt`, `isTierBeaten`, `hasBoss`.
- `src/game/dungeon/store.ts`, `createDungeonStore(deps)`:
  - Stores: `walk: Store<DungeonWalk | null>` (run, floor, cell, facing, the current puzzle room's state, picked-up keys, `beaten`, `claimed`, `engaged`, `fighting`, `fieldMoves`) and `busy`.
  - Actions: `enter(run)`, `open(ref, party, partner?)` (null once inside, or `'cleared' | 'locked' | 'busy'`), `resume(ref)`, `step(direction)` (returns `moved` and the theme's `changed` cells), `reach()` (challenge the foe or open the stash ahead), `leave()`, `fought(result)`.
  - Deps: `fieldMoves?(run)` (read once in `enter`), `engage(foe, spotted)` (the engage form, resolves whether the fight is taken), `fight(battle)`, `found(items)`, `notify(notice)` and `closed(run)`. Notices are data (`refused`, `guarded`, `taken`, `failed`), so the board words them.
  - Stepping into sight engages once per visit. A horde engages on contact. A stash is claimed on its cell. The stairs climb on their cell: the store refuses locally while a guard stands, then the server decides. A won fight that downs the last boss on a floor with no stairs calls `clearDungeonRun`. A lost fight, a clear or a leave closes the layer.
  - A foe is marked beaten only from the server: a `fought` run's `beaten` list, or a `'beaten'` answer from `startDungeonFight`. A stash is marked claimed only from a prize or `'taken'`.
- `src/game/dungeon/entry.ts`, `readDungeonEntry(ref)`: `'resume'` for an active run, `'cleared'` for a gate cleared this window, `'open'` otherwise, read from `readDungeonRun`.
- `src/overworld/dungeon/run-floor.ts` (pure, shared by browser and server): `registerRunFloor(kind, draw)`, `drawRunFloor(run)` (the plain floor with one guard by default), `getRunFloorKinds()`, `getRunFloorVersion()`. Kind floors load from `src/overworld/dungeon/kinds/*.ts` by eager glob, each default-exporting a `() => RunFloorSpec` factory; no kind file exists yet. The store draws every floor through it.
- `src/server/dungeons.ts`: `getRunFloor` is a cache over `drawRunFloor`, dropped when a registration moves the version. `registerDungeonFloors` is now `registerDungeonStash(kind, roll)` and keeps only the stash roll. Its caller in `test/db/dungeon-runs.test.ts` registers the floor with `registerRunFloor` and the stash with `registerDungeonStash`.
- `contracts/dungeon-run.change-request.md`: v4, status open, for `registerRunFloor`, `drawRunFloor`, the `kinds/` glob and `registerDungeonStash`.
- `src/game/overworld/interact.ts` (shared): `Opening.Dungeon = 8` with `{ spot, entry: DungeonEntry }`. An optional `InteractDeps.dungeonAt(chunk, cell)` is asked first for any landmark cell. Left out, nothing changes.
- `src/game/session/types.ts` (shared): `ActiveBattle.dungeon?: { run: string; foe: string }`.
- Tests in `test/game/dungeon/`:
  - `rules.test.ts`: walking the fixtures, rows that do not wrap, foes in the way, horde contact, ledges as floor, locks and keys, blocks, a puzzle room reset on re-entry and entered only at a doorway, sight along the corridor, sight blocked by a wall, sight through a door only once open, beaten foes and hordes, the ladder guard.
  - `generated.test.ts`: 50 seeds at each of 8 depths, hideout and lair, Plain or no theme. A search from the entry over `stepFloor`, every foe beaten and no field move, crossing puzzle rooms by replaying the theme's `solve`, reaches `getFloorGoal` on every floor. Letting the walker into a puzzle room only at its exit fails it.
  - `run-floor.test.ts`: `drawRunFloor` deep-equals `getRunFloor` for every kind over 3 seeds and 3 floors, and the server follows a kind registered after it kept a floor.
  - `store.test.ts`, against the fake runs: open and refusal, a trainer engaging once and never twice, a fight holding the walk until settled, a lost fight closing the run, a horde on contact, stairs refused until the guard is beaten and then the next floor's entry, a stash claimed once, a puzzle room reset, a reload restoring the floor entry, a reload after climbing to floor 1 and winning a fight there (floor 1, its entry, `beaten` from `run.beaten`), field moves read once per run, leaving. Also a world `createBoardWalk` held by the open run: its x, y and saves are unchanged by walking a floor.
  - `entrance.test.ts`: `interact.ts` opens the entry with resume and cleared, and leaves a landmark no dungeon claims alone.
  - Shared helpers in `floors.ts`.

## Deviations

- `src/auth/dungeon-walk.ts` is not written. The four wrappers it was to hold (`startDungeonFight`, `advanceDungeonRun`, `claimDungeonStash`, `leaveDungeonRun`) are already in `src/auth/dungeon.ts` with their server bodies, and the store imports them from there.
- `foesSeeing` is named `findFoesSeeing` (ts-style: a verb first).
- The dungeon-run contract change for shared floors is in the v4 change request (decided by the orchestrator in review round 1).

## Stubs left

- `dungeonAt` is a dep of `interact.ts`, not an import: dungeon-entrances' `src/overworld/dungeon/entrances.ts` does not exist yet. Whoever wires the board passes `dungeonAt` once it lands.
- Kind floors: each kind node adds `src/overworld/dungeon/kinds/<kind>.ts`; browser and server then draw the same floor with nothing else to wire.
- `fieldMoves` defaults to none. dungeon-gimmicks-blocks is the node that passes `(run) => canClearBlock(run.party, ...)` for cut, smash and surf blocks (branch rooms only).
- No step pace in the store: the board times steps, as the world walk does with `STEP_PACE`.

## Gotchas

- dungeon-board: read `walk` once per frame. Every change is a new `DungeonWalk` object. `step()` returns the puzzle's `changed` cells for redraws. The store touches no world state. Gate the world walk with `engaged: () => dungeon.walk.get() != null`: the world-position test proves that board wiring, so the saved world position stays at the entrance.
- dungeon-board: word `'taken'` neutrally. It means the stash was had this window, by this player in an earlier run or by this claim racing another.
- dungeon-fights: `fighting` stays set until `fought` or `leave`, so dungeon-fights owns the path that settles a fight or clears it. Until `fought` is called, the walk is held.
- dungeon-board: the engage prompt is the `engage` dep. Open the form there and resolve true or false. Show `busy` while a call is out. `notify` carries refusals and `{ kind: 'failed', error }` for `describeFailure`.
- dungeon-fights: the battle screen gets `ActiveBattle.dungeon`. After `settleDungeonFight`, hand the result to `store.fought(result)`. The store then clears on the last boss itself.
- Sight engages once per visit even when the player declines, so a declined trainer can be walked past. It is still challenged with `reach()` facing it. Climbing or re-entering resets `engaged`.
- Kind files in `src/overworld/dungeon/kinds/` must default-export `() => RunFloorSpec`; a helper file there breaks the registry, as in `puzzles/`.
- A key is picked up by walking onto its cell; picked keys are browser state and are lost on reload, like puzzle state.

## Proposed learnings

- A browser layer that must derive the same thing as the server needs the deriving function in shared code, not a server-only registry | `registerDungeonFloors` was server-only, so the browser could not draw a kind's floor | src/overworld/dungeon/run-floor.ts | yes (`run-floor.test.ts`)

## Verification

- `pnpm exec vitest run test/game/dungeon`: 5 files, 34 tests pass.
- `pnpm exec vitest run test/game/overworld/interact.test.ts`: passes with the `interact.ts` change.
- check-touched.sh: exit 0 (typecheck 0, oxlint 0 on 14 touched files, 16 related test files with 120 tests pass, `test/db/dungeon-runs.test.ts` 23 pass).
- No file in `src/game/dungeon/` imports Solid or a component; oxlint enforces it and exits 0.

## Size

- Estimated L, actual L: about 850 source lines and 1000 test lines.
- Risk: low. `getRunFloor` now reads the shared registry, which draws the same default floor as before (the db suite passes unchanged in behaviour). Nothing reaches the store or the new `Opening` until dungeon-board mounts it and the entrances pass `dungeonAt`. The two shared files gain an optional field each. Reverts alone, no stored data.
