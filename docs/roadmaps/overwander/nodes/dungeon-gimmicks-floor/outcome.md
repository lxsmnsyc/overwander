# Outcome: dungeon-gimmicks-floor

The three lair themes are built and registered: Ice, Cracked and Dark.

- Ice (`puzzles/ice.ts`): the room is ice with 2x2 rocks scattered on it and the two doorway cells left bare. A step onto ice slides on until the next cell is rock or the rim. The search runs over where each slide stops (`grid-search.ts`), a layout is kept when it is in its band and no stop is a trap from either doorway. Band: `[3 + (depth >> 2), 14 + 4 * depth]`.
- Cracked (`puzzles/cracked.ts`): the room is nearly all cracked floor with 2x2 rock; only the two doorways and at most two single cells are sound. `step` breaks a tile as the walker steps off it and marks the walker fallen on a second step onto it (`hasFallen`, `readCrackedState`). A layout is kept when (a) the exit is reached from the entry without falling, (b) a trap exists (`hasCrackedTrap`: a state reachable without falling, from which no open cell joins the walker to the exit, found by a search over the cell and the set of broken tiles that stops at 3000 states and then redraws), and (c) the shortest way is in the band `[6 + (depth >> 2), 12 + 2 * depth]`. The solver is a plain shortest walk over cells, since a shortest way never revisits a cell. Tests pin (a), (b) and (c) over 200 seeds per depth 0 to 7.
- Dark (`puzzles/dark.ts`): a plain room with rock, drawn as `Dark` tiles. The build places no stairs of its own: the stairs are the floor's, and the room's band minimum of 6 moves (twice and a bit the radius of 2) keeps the way on past what the dark shows from the entry, so the doorways are always beyond radius 2 of each other. `getSightRadius(party)` answers 2, or 5 with Illuminate, a species that can learn Flash, or the Explorer Kit held. The solver uses no light. Band: `[6, 24 + 6 * depth]`.
- Painters: ice and cracked are floor marks (`findIceMark`, `findCrackedMark`), laid by `board-floor.ts` under walls, rocks and people. Dark paints a black mask by the board's own light at each cell. `getFloorLook(kind, floor, sight)` takes the sight radius (default 2).
- `LAIR_THEMES = [1, 7, 8]` in `src/data/overworld/dungeon-floors.ts` (the lair theme list).
- New server function `dropDungeonRun(runId)` (`src/server/dungeons.ts`, wrapper in `src/auth/dungeon.ts`): floor minus one, never below 0, run and party lock kept, nothing paid, no foe un-beaten (the guards of the floor fallen to are added). Change request "dungeon-run v15 to v16" appended to `contracts/dungeon-run.change-request.md`.

Design choices:
- The brief names no lair kind or floor list, so `LAIR_THEMES` is only the list; no lair generates floors yet.
- The summit draws its themes from every registered theme, so these three now join its pool.

Gaps closed after review:
- A fall says so (a `fell` notice, worded in en, es and ja), and a refused drop is said once and retried on the next step. The party's sight is read only on a floor with a dark room. The fall is wired: `step()` in `src/game/dungeon/store.ts` runs `fall()` when the walker stands fallen in a Cracked room. It calls `dropDungeonRun`, says `refused` with `action: 'fall'` (worded by the generic refused line), and enters the run's floor from its entry. On floor 0 the run is unchanged and the floor restarts at its entry. Store tests cover both.
- The party's sight is read: `readPartySight` (`src/components/overworld/dungeon/party.ts`) reads the locked party through `getCaughtBatched` after the learn sets load, and `FloorCanvas` passes `getSightRadius` to `getFloorLook` through a `createLoad` keyed on the party, 2 until it lands. `SightMember` now carries `abilities` and `items` arrays, and the Flash check waits on `isLearnSetsReady()`.
- The Summit's pool now includes Ice, Cracked and Dark, as `docs/strategy/dungeons.md` intends. Summit runs drawn before this change get different themes, which is acceptable while the Summit is unreleased.

Checks: see the report. A stale Vitest module cache (`node_modules/.vitest-cache`) kept the puzzle registry's glob from seeing new files; it was deleted once.
