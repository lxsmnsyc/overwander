# Log: dungeon-summit

- Branch `feat/dungeon-summit` from `feat/league`.
- The legend seat was already gone: dungeon-elite-four removed `getLegend`, `LEGEND_CHANCE` and the legend branches of `stops.ts`, `chunk-snapshot.ts` and `challengers.ts`. Nothing left to retire in the shared files. The step is covered by a test instead (`champion-lot.test.ts`).
- Rarity: over 3600 chunks round the origin a Battle Frontier facility stands in 2.75% (first generation) and 2.1% (second). `SUMMIT_CHANCE` is 1/40. Placement fails where no cell is free, so about 1.4% of chunks hold a Summit (29 of 2048 surface chunks in the fingerprint stretches).
- Generation: a dump of every landmark and decoration over 4096 chunks (both generations, both layers), with and without the Summit's plan, differs in 29 chunks, each by one added `DungeonGate` cell. Nothing else moves. The fingerprint digests moved on purpose: first generation `3df9017b` to `9c3737e8`, second `30d134d0` to `08ee67bc`. Cave digests did not move.
- `tera-sites.test.ts` hashes every landmark. It now leaves out `DungeonGate` cells, which are placed after the rolls, and its digests stay as pinned. That proves the rolled landmarks did not move.
- Themes: the puzzle registry has no list call. `SUMMIT_THEME_POOL` is every theme number but Plain (1 to 9), filtered by `hasPuzzle` at draw time and shuffled by the run's seed key. Today three are registered, so floor 4 takes Plain rooms. Written as numbers, as `VICTORY_ROAD_THEMES` is, for the same load-order reason. A test pins them to the enum.
- The legend roll is keyed on the seed key (`${key}:${windowAt}`), so the kind file, the server and the board all reach it from the run, and the entrance from the ref and the window.
- The board stands the legend in their own sheet: `getFoeSheet` in `src/canvas/dungeon/look.ts` reads the seed key back off `floor.id`.
- Aces: `stageDungeonFoe` gave Summit aces the ace band (60 to 80). The brief asks for the legend band, so `src/overworld/dungeon/fights/index.ts` stages them at `LEGEND_PARTY_LEVELS` with the ace outfit. Their party is a region's Ace class pool, five each, picked by the foe's seed, in `src/server/dungeon-summit.ts` (the trainer pools import the lair data at module level, so they stay off the kind file's import chain).
- The mark: granted once per account. Each clear pays under a `dungeon_paid` marker per Summit and window. A later window's clear of the same legend adds a win on the shelf and keeps the first `earned_at`. `Foe.Champion` counts each, as the legend in the Champion's seat did.
- Gold needed no code: `DUNGEON_PURSES[Summit]` already pays aces 25k to 60k and the legend 250k to 500k, once per window, through the fight settle.
- Entrance window: a Summit shows "{name} waits at the top this window." and a barred open says "Only a Champion may climb." (en, ja, es). Changed `forms.tsx` and `words.ts`, outside owned paths.
- First run of the kind's tests saw no Summit until `pnpm exec vitest run --clearCache`, as the elite-four gotcha says.
- db test: deleting `dungeon_runs` between two opens left `caught.dungeon_run` set, so the second open answered `'locked'`. The test frees the party too.

## Round 2 (coordinator: named foes, theme list, docs)

- `describeFoe(run, foe, floor)` on `DungeonKindSpec`; `startDungeonFight` writes its name and sheet on the battle row. `describeAceFoe` in `fights/index.ts` names an ace for the Ace class wearing the board's sheet. The Summit answers the legend, the tower its Champion and members. Written as dungeon-run v9 to v10.
- `getPuzzleThemes()` in `puzzles/index.ts` replaces the hard-coded 1 to 9. Written as dungeon-puzzle v3 to v4.
- The Summit section in `docs/mechanics/npc-league.md` replaces "The legends".

## Round 3 (review round 1)

- The fingerprint's landmark loop skips `PLACED_LANDMARKS`: the old surface digests `3df9017b` and `30d134d0` came back unchanged. A new case pins the placed gates on their own.
- `findKeyTower` moved to `src/overworld/dungeon/towers.ts` (re-exported by the server module). In the kind file it broke the load order: `current.ts` loaded the world while `fields.ts` was still loading. `getFoeSheet` reads the tower's member and Champion sheets off the floor's key, and the Summit's aces off their drawn class. Both `describeFoe` hooks take their sheet from it.
- `drawSummitAce(seed)` draws the class once; name, party pool and sheet follow it. Every Ace class has its own sheets (frlg, hgss, oras, dppt, b2w2, xy), so the Summit aces are not limited to hgss.
- `describeAceFoe` answers null without a match. `ACE_CLASSES` is the one sorted Ace list, in `trainers/classes.ts`.
- `findSummitSeat` and `isSummitEntry` live in `src/game/dungeon/entry.ts`; the form only words them.
- db: two racing `clearDungeonRunAndReward` calls pay the mark and the counter once and no extra gold.
