# Log: dungeon-elite-four

- Branch `feat/dungeon-elite-four` cut from `feat/league` (`8d1228771`).
- Region means a town's region: one town per region, one `EliteFour` lot per town, so one League tower per region. Its league is a fixture of the lot (`findLotLeague`, drawn from the chunk seed, the biome's elite seats and the cell), so the badge case, the Hall of Fame and the Victory Road record never change hands.
- The lock check had to know the gate: `DungeonLockCheck` gains the entrance key. Change request v7 to v8 written.
- Floor indices: 0 to 2 are Victory Road (a placeholder ace on the stairs), 3 to 6 a member each with two trainers, 7 the Champion alone. That is the Gold table's 885k: eight aces, four members, one Champion.
- The landing is floor index 3, where every climb starts (`registerDungeonStart`).
- Kind file loader: `entrances.ts` globs `kinds/*.ts` for a `createEntrance` export. `run-floor.ts` is untouched.
- Import cycle: `chunk.ts` loads `entrances.ts`, which loads the kind file, which loads `src/data/overworld/dungeon-elite-four.ts` before `src/data/overworld/dungeon.ts` has run. `LANDING_FLOOR = VICTORY_ROAD_FLOORS` read undefined. Now the literal 3, pinned equal by the unit test.
- Stale vitest cache: `node_modules/.vitest-cache` kept the transformed `run-floor.ts` with an empty `kinds/` glob, so `getRunFloorKinds()` answered `[]` after the kind file was added. `pnpm exec vitest run --clearCache` fixed it.
- The Champion lot: dropped from `TOWN_LANDMARKS`, and its charter entry kept as a null slot so its draw is still taken and the second gym's chance reads the same draw. `chunk.ts` builds the wild pool from everything a town does not hold, so `RETIRED_LANDMARKS` keeps the Champion out of the open country.
- Fingerprints moved: first generation `32166a42` to `3df9017b`, second `c3f8dc87` to `30d134d0`.
- Counters: `Foe.EliteFour` moves with each member's mark in `onFoeWon`, `Foe.Champion` with the title in `onCleared`. Both once per tower and window, under `dungeon_paid` markers.
- Retired: `getEliteStops`, `getChampionStops` and the elite and champion dressing in `chunk-snapshot.ts`; the board's and the teaser's glow for those lots; the interact gate lines; `stops.ts` stages, fights and pays no stop at a cell that is no stop's.
- A gate cell draws nobody standing on it (`personOn` in chunk-view), since the plain trainer's sheet stood in on the `EliteFour` lot.
- Review round 1: the retired slot's trade is drawn after the filler trades, so only the former Champion lot changes (checked over 1118 towns against `feat/league`). Server registrations moved to `src/server/dungeon-kinds.ts`, loaded by a call from each registry, since an import side effect would run before the registry's map exists. The stricter entrance rule would break the dungeon-fights db suite, so change request v8 states it as a rule for kind nodes.
