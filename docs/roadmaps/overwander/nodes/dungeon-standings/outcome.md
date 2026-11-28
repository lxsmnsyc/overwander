# Outcome: dungeon-standings

## Built

- `src/data/overworld/dungeon-prizes.ts` (pure), the one prize table:
  - `DUNGEON_PRIZES`: one row per built kind (League tower, Summit, Companion Trail, Endless Stair, Battle Frontier). Each row lists its gold reasons, items, egg species and awards (a getter over the experts' yaml).
  - Moved in: `TRAIL_GIFTS` (by partner label), `TrailGift`, `STAIR_CAP`, `STAIR_GOLDEN_CAP`, `GOLDEN_CAP_FROM`, `STAIR_MILESTONE_GOLD`, `getFrontierSymbol`.
  - References: `getMemberMark`, `getChampionTitle`, `getLegendMark`.
  - No Lair row. A comment says dungeon-lairs adds it with the maintainer's horde items. Hideouts have no roster, so no row.
- The kinds pay from the table, exactly what they paid before:
  - `PARTNERS[*].gift` reads `TRAIL_GIFTS`. `TrailPartnerData.label` is `TrailPartnerLabel`.
  - `getStairMilestone` reads the caps and gold from the table.
  - `src/server/dungeon-elite-four.ts`, `dungeon-summit.ts` and `dungeon-frontier.ts` read their awards through the table's getters.
- Award toast:
  - `DungeonFightResult.award` and `DungeonClearPrize.award` (`src/model/dungeon-record.ts`). `DungeonFoeWin.award` (`src/server/dungeon-registry.ts`).
  - `settleDungeonFight` answers the award `onFoeWon` resolved. `clearDungeonRunAndReward` already answers the prize `onCleared` resolved.
  - The League resolves each member's mark from `onFoeWon` and the title from `onCleared`. The Summit resolves the legend's mark and the Frontier the symbol from `onCleared`.
  - An award is named only when it is granted: `grantAwardIn` (`src/server/dungeon-party.ts`) inserts with `returning wins` and answers true for `wins = 1`, as `recordAwardWin` does. A later window pays and counts the win but names nothing.
  - A start that settles a win nobody settled answers its award: on `DungeonFightStart.award`, or `{ beaten, award }` (`DungeonFoeBeatenAward`) in place of `'beaten'`. `isFightStart` narrows a start's answer, and the store and the db tests use it.
  - A clear that grants an award writes `${payKey}:award:${award}` in `dungeon_paid` (`noteClearAwardIn`), so a clear of the same run asked again names it again (`readClearAwardIn`).
  - The browser: an `award` notice (`src/game/dungeon/store.ts`), said by `settleDungeonWalk` and by a close whose prize has an award (`src/components/overworld/dungeon/run.ts`). `describeNotice` words it as the single fights did: the award's name as the title over `toast_award_won`, tone `leaf` (`flows.ts`, `Layer.tsx`). The message exists in en, ja and es already.
- Standings: nothing added. `readDungeonGates` (dungeon-gate-states) already answers Cleared for a gate the player cleared in its current window, and `standGates` draws it on the board. `LandmarkStandings`, `src/server/landmark-standings.ts` and `src/auth/landmark-standings.ts` are unchanged, and `src/server/dungeon-standings.ts` was not written.
- Release text:
  - `.changeset/dungeons-and-their-prizes.md`, minor.
  - `docs/update/dungeons.md`, the release page with a table of what each kind pays, and its row at the top of `docs/update.md`, which the in-game news feed reads.
- Tests:
  - `test/overworld/dungeon/prizes.test.ts` (4): every built kind has a row and no other kind does; every item, egg species and award exists; the awards lists; the partners' gifts and the Stair's caps are the table's.
  - `test/db/dungeon-standings.test.ts` (6): a clear marks only its own entrance; only for the window it counts in; only for its player; a failed run marks nothing; one run of each built kind moves gold only under `dungeon-reward` (`stair-milestone` for the Stair), with the ledger on, and names each award it grants (the League's four marks in floor order then the title, a clear asked again naming it again, a second window's run naming none); a start that settles a member's win answers the mark.
  - One case each in `test/components/dungeon/run.test.ts`, `flows.test.ts` and `test/game/dungeon/store.test.ts`.

## Deviations

- The award rides two fields, not only `DungeonFightResult`. The title, the legend's mark and the symbol are paid by the clear, after the last fight's settle, so they ride `DungeonClearPrize.award`.
- Review item 2 asked a second `clearDungeonRunAndReward` to name no award, and item 3 asked a retried clear to name it again. The second wins: a clear of the same run asked again names the award, and a clear in the next window names none.
- The trail's gift is not toasted: the result dialog already names it.
- The ledger case reads every kind's reasons with real gates, one actor per kind. It costs about 5 s of the db suite.
- The brief's verify names `test/auth/landmark-standings`, which does not exist and was not written, since the standings read did not change.
- Files outside owned and shared paths:
  - `src/data/overworld/dungeon-trail.ts`, `dungeon-stair.ts`, `dungeon-frontier.ts` (constants moved to the table).
  - `src/model/dungeon-record.ts`, `src/server/dungeon-registry.ts`, `dungeon-fights.ts`, `dungeon-elite-four.ts`, `dungeon-summit.ts`, `dungeon-frontier.ts` (the award).
  - `src/game/dungeon/store.ts`, `src/components/overworld/dungeon/run.ts`, `flows.ts`, `Layer.tsx` (the toast).
  - `src/server/dungeon-party.ts` (the award helpers).
  - `test/overworld/dungeon/stair/plan.test.ts` and `frontier/plan.test.ts` (imports of the moved names), `test/components/dungeon/run.test.ts`, `flows.test.ts` and `test/game/dungeon/store.test.ts` (one case each).
  - `test/db/dungeon-fights`, `dungeon-elite-four`, `dungeon-frontier`, `dungeon-stair`, `dungeon-summit`, `dungeon-trail` and `dungeon-victory-road` tests narrow a start with `isFightStart`, since a `'beaten'` start may now be an object.
  - `docs/update.md`, `docs/update/dungeons.md`, `.changeset/dungeons-and-their-prizes.md` (release text).
  - `contracts/dungeon-run.change-request.md`, section "v13 to v14", status open.
- `docs/strategy/dungeons.md` is not deleted: dungeon-lairs, dungeon-hideouts and the gimmick nodes are parked and unmerged.

## Stubs left

- The lairs' horde items are not chosen. dungeon-lairs adds the Lair row with the maintainer's pick.
- The release page covers the built kinds only. Lairs and hideouts join it when they ship.

## Gotchas

- The gold ledger writes only with `ECONOMY_LEDGER=1`. A db test that reads `ledger` sets it and unsets it after.
- `dungeon-prizes.ts` must not import another dungeon data module: the chunk modules load the kind files, and with them the trail and Stair data, before most data has run.

## Verification

- `pnpm exec vitest run test/overworld/dungeon/prizes`: 4 passed, exit 0.
- `pnpm test:db test/db/dungeon-standings`: 6 passed, exit 0.
- check-touched against `batch/overwander`, first round: script exit 0. Typecheck 0, oxlint 0, related tests 107 files and 1012 tests exit 0, db tests 10 files and 122 tests exit 0.
- check-touched after review round 1: script exit 0. Typecheck 0, oxlint 0, related tests 107 files and 1013 tests exit 0, db tests 10 files and 123 tests exit 0.

## Size

- Estimated M, actual S to M: about 250 source lines and 420 test lines.
- Risk low. The table pays the same ids as before. The award is an optional field that kinds with no award never set.
