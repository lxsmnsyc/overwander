# Outcome: dungeon-elite-four

## Built

- `src/data/overworld/dungeon-elite-four.ts` (pure):
  - The plan: `TOWER_FLOORS` 8, `LANDING_FLOOR` 3 (floor 4), `CHAMPION_FLOOR` 7, `LADDER_TRAINERS` 2, `TRAINER_PARTY_SIZE` 4.
  - Foe labels: `ACE_LABEL`, `MEMBER_LABEL`, `CHAMPION_LABEL`.
  - Leagues: `getTowerLeague(league)` gives `{ league, members, champion, badges }`, with the members in `LEAGUE_HONORS` order. `listTowerLeagues()` lists them.
  - `findLotLeague(chunkSeed, biome, cell)`: the league of a lot, a fixture drawn from the biome's elite seats.
  - `getFloorMember(tower, floor)` names the member of a ladder floor.
  - Parties: `createMemberParty` (five from the pool, the signature last), `createTrainerParty` (four from the member's pool), `createChampionParty` (the named six).
  - The Hall of Fame shape: `HallOfFameEntry` (`nickname`, `clearedAt`, no account id), `HALL_OF_FAME_LIMIT` 20.
- `src/overworld/dungeon/kinds/elite-four.ts`:
  - The floors: every floor is a `ladderFloor`. Floors 0 to 2 are a placeholder, an ace on the stairs. Floors 3 to 6 hold the member as guard and two ace trainers in the room. Floor 7 holds the Champion alone as boss.
  - `createEntrance()` resolves every `EliteFour` lot as `DungeonKind.EliteFour`, with style `GateStyle.LeagueGate`. It registers the gate's look: trim `#c79a2c`, `createPointCap('#e0b03a')`, `createIconEmblem('league')`.
- `src/overworld/dungeon/entrances.ts`:
  - The shared loader: it globs `kinds/*.ts` for `createEntrance` and registers each before the seal, on the first registration, read or placement.
  - `KindEntrance` and `hasDungeonEntrance(kind)`.
  - `resetDungeonEntrances()` also forgets the kind files.
- `src/server/dungeon-elite-four.ts`:
  - `registerEliteFour()`, called once by `loadDungeonKinds()` in `src/server/dungeon-kinds.ts`. The fights, the gates and the start floor call the loader before they read. The registries live in `src/server/dungeon-registry.ts`, so the kind module imports no module that loads it.
  - `registerDungeonKind(EliteFour)`: the rosters by label. `onFoeWon` pays a member's mark and bumps `Foe.EliteFour`. `onCleared` pays the Champion's title and bumps `Foe.Champion`. Each is paid once per tower and window, under a `dungeon_paid` marker, written on the hook's transaction.
  - `registerDungeonLock`: the gate is open only with the whole badge case of that tower's league (`holdsTowerBadges`).
  - `registerDungeonStart` with `readTowerStartFloor()`, which answers `LANDING_FLOOR`.
  - `findKeyTower(key)` and `readHallOfFame(key, now)`.
- `src/server/dungeons.ts`:
  - `registerDungeonStart(kind, start)`: the open writes the kind's start floor.
  - `openDungeonRun` throws `invalid` when the kind resolves entrances and `findDungeonEntrance(getWorld(), gate)` is null.
  - The lock check is handed the key.
- `src/server/dungeon-gates.ts`: `DungeonLockCheck` takes `(account, key)`. `isDungeonBarred` takes `key`.
- `src/auth/dungeon.ts`: `readHallOfFame(ref)`, checked by `TOKEN` and `DUNGEON_GATE`, then `requireReader` and `readOnly`.
- `src/game/dungeon/entry.ts`: a League entry carries `fame`. A failed read lists nobody.
- `src/components/overworld/dungeon/forms.tsx`: the entrance form lists the Hall of Fame, paged, or says `fame_empty`. The text is in en, ja and es.
- The Champion lot leaves the towns (`src/overworld/town.ts`):
  - It is dropped from `TOWN_LANDMARKS`. Its `CHARTER` entry is a null slot, so its draw is still taken. Its lot goes to the trades, drawn after the filler trades, so no other lot changes.
  - `RETIRED_LANDMARKS` keeps it out of the wild pool in `chunk.ts`.
- The old single fights are retired:
  - `stops.ts` stages, fights and pays a stop only on `STOP_LANDMARKS` cells (Team Rocket, Trainer, GymLeader, FrontierBrain). Stored rows elsewhere stay readable and untouched.
  - The elite and champion branches of `stagedParty`, `enterStop` and `awardFor` are gone.
  - `ChunkSnapshot.getEliteStops`, `getChampionStops` and the elite and champion dressing are removed.
  - The board's and the teaser's glow for those lots is gone, and so are the interact lines for the elite and champion gates.
  - A gate cell draws no person (`personOn` in chunk-view).
  - Dead code removed: `eliteGate`, `championGate` and the elite and champion challengers (`challengers.ts`); `getEliteMember`, `getChampion`, `getLegend` and `LEGEND_CHANCE` (`chunk-snapshot.ts`); the elite and champion branches and the `legend` parameter of `stopPartyLevels`, `stopGoldBand`, `rollStopLoot` and `stopOutfit`; `ELITE_LOOT_ODDS`, `CHAMPION_LOOT_ODDS` and `LEGEND_LOOT_ODDS`; `EliteFour` and `Champion` in `FIGHT_LANDMARKS`. The legend data (`legends.ts`, `legends.yaml`) stays for dungeon-summit.
- Docs: `docs/mechanics/npc-league.md` and `docs/mechanics/world.md` describe the tower. It pays badges, marks, Champion titles and gold, and no item stash. Legends move to the Summit.
- `test/dungeon/fake-runs.ts`: the `entrance` option (an open where none stands throws `invalid`) and the `startFloor` option.
- Tests: `test/overworld/dungeon/elite-four/plan.test.ts` (8), its helper `towers.ts`, and `test/db/dungeon-elite-four.test.ts` (9).

## Deviations

- The contract changes are in `contracts/dungeon-run.change-request.md`, "v7 to v8", status open. They cover the key on the lock check, `registerDungeonStart`, `createEntrance`/`KindEntrance` and `hasDungeonEntrance`.
- The entrance check applies only to kinds that resolve entrances. Refusing a kind with a roster but no resolver would break the dungeon-fights db suite, which registers a Hideout roster and opens at made-up keys. Change request v8 states the rule instead: a kind node registers its entrance resolver no later than its roster.
- `Foe.EliteFour` moves in `onFoeWon`, with each member's mark, as the single fights counted each member. `Foe.Champion` moves in `onCleared`. The brief put both in `onCleared`.
- `onCleared` pays no gold. The fight settle already pays the Gold table's bands: ace 25k to 60k, member 50k to 110k, Champion 150k to 300k. Every climb starts at or below the landing, so a Champion win is always at the top of a full climb.
- A region is a town's region, one League tower per region. Its league is fixed for the lot.
- Acceptance asked for `generation-fingerprint.test.ts` to pass untouched. The updated brief asks for its digests to move. They moved: first generation `32166a42` to `3df9017b`, second `c3f8dc87` to `30d134d0`. Over 1118 towns compared with `feat/league`, only the former Champion lot changes: it keeps its cell and becomes a Market or a Wandering NPC. Every other lot keeps its cell and kind.

## Stubs left

- Floors 0 to 2 are a placeholder, and `readTowerStartFloor` answers the landing. dungeon-victory-road replaces both, through `registerDungeonStart`.
- The member's mark and the title are not toasted. `DungeonFightResult` carries no award. The orchestrator tracks it as a follow-up.
- `COLORS.elite`, `COLORS.champion` and the call-out branches in `src/canvas/overworld/scenery.ts` are left: a League gate cell still takes the elite call-out colour.

## Gotchas

- Stale vitest cache: `node_modules/.vitest-cache` kept a `run-floor.ts` transform with an empty `kinds/` glob. A new kind file is not seen until `pnpm exec vitest run --clearCache`.
- Import cycle: `chunk.ts` loads `entrances.ts`, which loads the kind files, which load their data. Those data run before `src/data/overworld/dungeon.ts` has, so a kind file's data must not read values from it at module level. `LANDING_FLOOR` is the literal 3, pinned equal to `VICTORY_ROAD_FLOORS` by a test.
- Tests that need a world with nothing registered call `resetDungeonEntrances()` first. The League resolver loads on its own otherwise.
- Surface digests moved in `entrances.test.ts` and `tera-sites.test.ts` too. Cave digests did not move.

## Proposed learnings

- A kind file's module-level data must not read `src/data/overworld/dungeon.ts` | the chunk modules load kind files before that module has run, so its constants read undefined | src/overworld/dungeon/kinds | yes (the plan test pins `LANDING_FLOOR`)

## Verification

- `pnpm exec vitest run test/overworld/dungeon/elite-four`: 8 passed, exit 0.
- `pnpm test:db test/db/dungeon-elite-four`: 9 passed, exit 0.
- check-touched after review round 1: script exit 0.
  - typecheck exit 0 and oxlint exit 0;
  - related unit tests: 85 files, 854 tests, exit 0;
  - db tests (dungeon-elite-four, dungeon-runs, dungeon-fights, dungeon-gate-states): 4 files, 64 tests, exit 0.
- `test/overworld/generation-fingerprint.test.ts` passes with the new digests.

## Size

- Estimated L, actual L: about 600 source lines and 520 test lines.
- Risk estimated medium-high, measured medium. Generation moved by one lot per town, and the change is pinned by the digests. The stop and board changes only remove branches.
