# Outcome: dungeon-endless-stair

## Built

- `db/migrations/0014_dungeon_stair.sql`: `stair_best` (generation, player, best, reached_at; the board's index on best descending, then reached_at) and `stair_milestones` (generation, player, floor, reached_at; `floor % 8 = 0`). No foreign keys.
- `src/data/overworld/dungeon-stair.ts` (pure):
  - Floors are counted from 1 here, so a run on `run.floor` stands on floor `run.floor + 1`.
  - The floor-to-level rule, in one place: `getStairLevels(partyTop, floor)`. The top of the band is the run party's highest level, minus `STAIR_START_UNDER` (5), plus `STAIR_LEVEL_STEP` (1) per floor above the first. The band is 3 levels wide (`STAIR_LEVEL_SPREAD`), held inside 1 and the level cap.
  - `countStairParty(partySize, floor)`: the foe fields as many as the party, one more every 16 floors, up to six.
  - Milestones: `isStairMilestone`, `getStairMilestone(floor)` (a Bottle Cap through floor 40, a Golden Bottle Cap from 48, `2500 * floor` gold), `isStairHealFloor`.
  - `listStairFoes()`: one guard, label `stair-ace`. `holdsLegendMark(awards)`: any `LEGEND_HONORS` award. The gate: `STAIR_CHANCE` 1/40, `STAIR_GATE_LABEL` `'stair'`. `STAIR_BOARD_LIMIT` 100, `StairBoard`, `StairBoardEntry`.
- `src/overworld/dungeon/kinds/stair.ts`:
  - Every floor is a `ladderFloor` with one ace before the stairs and no top.
  - `createEntrance()`: one standalone site per surface chunk (label `stair`, chance 1/40), none underground, style `GateStyle.EndlessStair`.
  - The gate's look: trim `#2a8c9c`, `createPointCap('#cdeaee')`, `createIconEmblem('stair')` (stairs climbing with an arrow). **Proposed, awaiting the maintainer's approval.** The look is kept in `registerStairGateStyle` in this file and the `stair` entry of `EMBLEM_PATHS` only.
- `src/overworld/dungeon/entrances.ts`: `GATE_ORDER` and `listGateKinds()`. A kind left out of the list (a test's own plan) is placed after the listed ones, by number.
- `src/canvas/gate/registry.ts`: `GateStyle.EndlessStair = 5`. `src/canvas/gate/emblems.ts`: the `stair` icon, with the given paths.
- `src/canvas/dungeon/look.ts`: each Stair floor's ace wears a coat of the Ace class drawn from the floor's seed (`drawSummitAce`, `getSummitAceSheet`).
- `src/server/dungeon-stair.ts`, `registerEndlessStair()` called by `loadDungeonKinds()`:
  - `roster`: the floor ace's party out of their class's pool, seeded by `${run.id}:${foe.id}`, so each climb meets a fresh party. `describeFoe`: the class's name in the board's coat, from `getFoeSheet`.
  - `levels`: the run party's highest level into `getStairLevels`.
  - `onFoeWon`: on an 8th floor, `healRunParty` sets every party catch to full health with `statuses` 0, fainted ones included. Resolves `{ healed: true }`. It runs once per foe per run, so once per 8th floor.
  - `onClimbed`: raises `stair_best` only when the floor is higher. On a milestone floor, it inserts the `stair_milestones` row first. That row is the whole claim. It then grants the cap (`grantStacksIn`) and the gold, boosted by `context.boostGold('stair:milestone:<floor>', ...)` (Luck Incense, Amulet Coin), through `moveGoldIn(..., 'stair-milestone')` on the climb's transaction, and resolves the prize.
  - `readStairBoard(uid)`: the top 100, ordered by best descending then reached_at (the board index's order), ranked `rank() over (order by best desc, reached_at)`, so the earlier reach ranks higher and two reaches at one moment share a rank. It also answers the reader's own best and rank.
  - `registerDungeonLock`: open only with a legend's mark.
- `src/auth/dungeon-stair.ts`: `readStairBoard()` (`requireReader`, `readOnly`).
- `src/server/dungeon-party.ts` (new): `readRunPlayer` and `healRunParty`, shared by the kind modules. The trail heals through `healRunParty`, and the trail, the Summit and the League tower read the run's player through it, in place of four copies.
- `src/server/dungeon-registry.ts`: the `levels` hook. `onClimbed` takes a `DungeonClearContext` and may resolve a `DungeonClearPrize`.
- `src/server/dungeon-fights.ts`: a kind with `levels` gets its band from the party rows' levels (`readPartyLevels`).
- `src/server/dungeons.ts` and `src/auth/dungeon.ts`: `advanceDungeonRun` reads the buddy before the climb's transaction and hands `onClimbed` the clear context. It answers `DungeonClearAnswer`, with `prize` when the climb paid, and bumps `GoldEarned` after the commit.
- The browser:
  - `src/game/dungeon/store.ts`: a climb's prize becomes a `milestone` notice. A `healed` notice's partner may be null.
  - `run.ts`: the milestone's cap and gold join the tally. The Stair's heal is said like the trail's.
  - `flows.ts`: `stair_heal` and `describeMilestone`.
  - `entry.ts`: `DungeonEntry.stair` holds the leaderboard. A failed read lists nobody.
  - `forms.tsx`: the entrance shows `StairLeaderboard`, and a barred open says `entry_barred_stair`.
  - `stair-board.tsx`: the rules line, the player's own best and rank, and the board, paged at `LIST_PAGE` through `createPager`.
  - Text in en, ja and es: `entry_barred_stair`, `stair_rules`, `stair_own`, `stair_own_none`, `stair_board_title`, `stair_board_empty`, `stair_board_floor`, `stair_heal`, `stair_milestone`.
- Docs: "The Endless Stair" in `docs/mechanics/npc-league.md`, and "Endless Stair milestones" in `docs/mechanics/item-sources.md`.
- Tests:
  - `test/overworld/dungeon/stair/plan.test.ts` (11) and the helper `gates.ts`.
  - `test/db/dungeon-stair.test.ts` (11).
  - `test/components/dungeon/stair-board.ssr.test.tsx` (3), one case each in `test/game/dungeon/store.test.ts`, `test/components/dungeon/run.test.ts` and `flows.test.ts`.

## What window 0 means

- Every Stair run is keyed at window 0, so its seed key is `${key}:0`, and a gate's floors and aces are the same on every climb. Only the parties are drawn per run.
- The Stair never clears, so its gate is never Cleared. It shows Locked or Open only.
- A failed or left run reopens at floor 1 at any time. An idle run is ended by the sweep's idle rule only, never by a window.
- A per-window marker would pay once forever, so the Stair keeps per-window purses at nothing (`DUNGEON_PURSES` already did). Its milestones are keyed per account, whichever gate they were climbed at. So is the best floor.

## Deviations

- The milestone marker is the brief's `stair_milestones` row, not a `dungeon_paid` row. It stays the once-per-account claim, inside the hook's transaction.
- Pay goes through `grantStacksIn` and `moveGoldIn`, the transaction forms of `grantItem` and `grantGold`, so the claim and the pay commit together.
- The level rule reads the party's highest level, not its mean (review round 1). With the mean, one level 100 and five level-1 fillers give a mean of about 17, so the carry could sweep to about floor 80 and collect about 1.1M gold and the caps. The rest of the rule is unchanged.
- Milestone gold is boosted by the buddy (Luck Incense, Amulet Coin), as every purse is (review round 1).
- No growth past the level cap: a party at 100 meets 100 from floor 6, and only the party size rises after. Held for the maintainer.
- The best floor is written on each climb. A climb that never left floor 1 has no row, so it is not on the board.
- The Stair reuses the Summit's ace draw (`drawSummitAce`, `getSummitAceSheet`) for its aces' class and coat.
- `stair_milestones` carries `reached_at` beside the brief's columns.
- Files outside owned and shared paths:
  - `src/server/dungeon-kinds.ts` (the registration), `dungeon-registry.ts`, `dungeon-fights.ts` and `dungeons.ts` (the `levels` hook and the climb's prize).
  - `src/auth/dungeon.ts` (the climb's answer type).
  - `src/canvas/gate/registry.ts` and `emblems.ts` (the style), and `src/canvas/dungeon/look.ts` (the aces' coats).
  - `src/game/dungeon/store.ts` and `entry.ts`.
  - `src/components/overworld/dungeon/flows.ts`, `forms.tsx`, `run.ts` and `words.ts`.
  - `docs/mechanics/npc-league.md` and `item-sources.md`.
  - `contracts/dungeon-run.change-request.md`.
  - `test/overworld/generation-fingerprint.test.ts` (the digests), `test/db/dungeon-runs.test.ts` and `test/db/dungeon-gate-states.test.ts` (a real Stair gate in place of a made-up key).
- Contract change, open: dungeon-run v11 to v12 in `contracts/dungeon-run.change-request.md`. It covers the `levels` hook, `onClimbed`'s prize, `advanceDungeonRun` answering `DungeonClearAnswer`, the `milestone` notice and the null-partner heal.
- Generation: counted over 4096 surface chunks of the fingerprint seed (64 by 64 round the origin).
  - Gates: 64 Stair (1.6%), 73 trail, 72 Summit, 44 League. The trail and Summit counts are as before.
  - Stair gates are placed last (`GATE_ORDER`).
  - The rolled-world digests keep their values. The placed-gate digests moved: first generation `9d1cb4ad` to `be4d671d`, second `99482f16` to `bb0ff337`. Caves hold none.
  - Gates are now placed in the order kinds were added, through the append-only `GATE_ORDER` in `src/overworld/dungeon/entrances.ts` (Summit, Companion Trail, Endless Stair; a new kind goes at the end), no longer by kind number. Before this, the Stair (kind 6) was placed before the trail (7) and the Summit (8). Over 64 by 64 round the origin that moved three trail and Summit gates and removed one Summit gate. That broke dungeon-run v5's rule that a kind added later never moves another kind's gates.
  - With `GATE_ORDER`, every trail and Summit gate cell is the same as on `batch/overwander`: 13 over the fingerprint area and 278 over 64 by 64 round the origin, both generations. No trail gate moved either: in those stretches no Summit gate takes a trail's cell. The placed-gate digests stay `be4d671d` and `bb0ff337`, the values pinned once the Stair's gates were added.

## Stubs left

- No screenshots: the brief asks for none.
- The scaling has no play behind it. A party at level 100 meets level 100 from floor 6 on, and from then the only rise is the party size every 16 floors. Growth past the cap waits on the maintainer.

## Gotchas

- A new kind file needs `pnpm exec vitest run --clearCache` once.
- A kind auth file with one export must default-export it (`prefer-default-export`).

## Proposed learnings

- A windowless kind keys its once-only prizes per account, not per window | at window 0, a per-window marker is a forever marker for one gate, while the Stair's milestones belong to the account across gates | src/server/dungeon-stair.ts | yes (db "pays floor 8 once per account")

## Verification

- `pnpm exec vitest run test/overworld/dungeon/stair`: 1 file, 11 passed, exit 0.
- `pnpm test:db test/db/dungeon-stair`: 8 passed, exit 0 (11 after review round 1).
- check-touched against `batch/overwander`, first run: typecheck 0, related tests 94 files and 957 tests exit 0. The db tests failed 2 of 104: `dungeon-runs` and `dungeon-gate-states` opened a Stair at a made-up key, which the Stair's entrance check now refuses. Both now open at a real Stair gate.
- Second run: typecheck 0, related tests 94 files and 957 tests exit 0, db tests 8 files and 104 tests exit 0. oxlint found three errors in the new db test (an inline type import, two unsafe assertions), fixed. Then a `--no-tests` run gave typecheck 0 and oxlint 0, and the db test passed again (8).
- `test/overworld/generation-fingerprint.test.ts` passes with its old rolled-world digests and the new placed-gate digests.

- Review round 1, check-touched: a first run failed typecheck on four unused imports left by the shared helpers. After the fix: script exit 0, typecheck 0, oxlint 0, related tests 95 files and 963 tests exit 0, db tests 8 files and 107 tests exit 0.
- Gate order round, check-touched: script exit 0, typecheck 0, oxlint 0, related tests 95 files and 964 tests exit 0, db tests 8 files and 107 tests exit 0.

## Size

- Estimated L, actual M to L: about 550 source lines and 520 test lines.
- Risk estimated medium, measured medium. The climb's answer type and the fights' level path changed for every kind. A kind with no `levels` hook, or a climb hook that resolves nothing, takes the old path.
