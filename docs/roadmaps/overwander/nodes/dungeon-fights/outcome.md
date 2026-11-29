# Outcome: dungeon-fights

## Built

- `src/data/overworld/dungeon.ts`: `DUNGEON_PURSES` (kind by tier, the dungeons.md "Gold" table on the stops' `GoldBand`s), `getDungeonPurse(kind, tier, floor)` (the League tower's guards on its first `VICTORY_ROAD_FLOORS` floors pay as aces), and three bands no stop has: `LAIR_HORDE_GOLD`, `LAIR_LEGEND_GOLD`, `COMPANION_TRAINER_GOLD`. The Endless Stair and the reserved `VictoryRoad` pay nothing.
- `src/overworld/dungeon/fights/index.ts` (pure): `DungeonFoe` (= `FloorFoe`), `getFightPayKey(run, foe)` (`${ref.key}:${ref.windowAt}:fight:${foe.id}`), `isPayingFoe` (guards and bosses, and only the first two room or horde fights on a floor), `rollFightPurse` (`rollStopGold` seeded by the pay key and the player), `getFightBattlePrefix` and `isFightBattle`, and `stageDungeonFoe(kind, tier, floor)` (level band, outfit and shadows by the stop the foe stands for).
- `src/server/dungeon-fights.ts`:
  - `registerDungeonKind(kind, spec)` with `roster`, `rules`, `allies`, `onFoeWon(run, foe, tx)` and `onCleared(run, tx)` (the v6 change request).
  - `startDungeonFight(uid, runId, foeId, rented, now)`: first answers the run's fights nobody settled (its battles by the `dungeon:${runId}:` prefix whose foe is not beaten). A win nobody settled is settled there, through the same `settleWin` as a settle (mark, pay and hook once), and the foe being started answers `'beaten'`. A finished fight that was not won fails the run; a fight still going is stamped lost and fails the run, past the battle timeout or within it (`isFledWithinTimeout`, one named rule: return false to hand the same foe's fight back instead). Each answers `'refused'`. It then refuses a run that is not live, a foe not on the floor drawn from the run's seed, a kind with no spec or an empty roster, and a rented hand outside the Factory rule; answers `'beaten'`; and fields the run's party through `publishTeamSnapshot(..., { run })` with the rows' health and statuses (Bare strips items, Rented fields a hand off `rentalOffer(payKey)`), the foe's party from the roster on the entrance's chunk in the run's window, and the ally team on the player's alliance when the kind has `allies`. Touches `updated_at`.
  - `settleDungeonFight(uid, runId, foeId, battleId, now)`: `invalid` unless the battle is this run's fight with this foe and the player fought it. Stamps a battle still going as lost (a flee). A loss or draw calls `failDungeonRun`. A win runs `settleWin`: one transaction on the locked run row with `markDungeonFoeBeatenIn`, and only when that call added the foe, the `dungeon_paid` marker with Luck Incense (`checkGoldReward`) and `moveGoldIn(..., 'dungeon-reward')`, then `onFoeWon(run, foe, tx)` on that transaction before the commit. A hook that throws undoes the win, and the settle sent again does it all once. Two racing settles queue on the row and pay one purse. `GoldEarned` is bumped after. A run already ended pays nothing.
  - `clearDungeonRunAndReward`: `clearDungeonRun`, then the kind's `onCleared(run, tx)` in a transaction of its own once the clear has committed. A clear asked of a run already cleared runs `onCleared` again and answers the run, so a hook that threw is retried by the next clear.
- No `createDungeonBattle`: the start stores the ally as a team of nobody's on `PLAYER_ALLIANCE`, so `createTrainerBattle`, which the battle screen already builds every fight with from its records, fields the doubles. `test/overworld/dungeon/fights/battle.test.ts` covers it with and without the ally.
- Tests: `test/overworld/dungeon/fights/{purses,keys,battle}.test.ts`, `test/db/dungeon-fights.test.ts`, the test kind `test/dungeon/test-kind.ts` (`registerTestKind`).

Outside the owned paths, each edited minimally:

- `src/server/raids/snapshot.ts`: `publishTeamSnapshot` option `run`; a catch held by that run passes when it is not in a live battle (`isCatchFighting`).
- `src/server/dungeons.ts`: `readOwnRun` exported; `markDungeonFoeBeatenIn(transaction, ...)` split out of `markDungeonFoeBeaten`, answering whether it added the foe; the two throwing stubs removed.
- `src/auth/dungeon.ts`: start, settle and clear call `src/server/dungeon-fights.ts`, with `Date.now()`.
- `src/game/session/types.ts`: `PendingReward` gains `{ dungeon, battle }`.
- `src/game/session/rewards.ts`: `RewardEvents.settleDungeon`; the claim pays the purse onto the summary.
- `src/game/battle/watch.ts`: a dungeon reward in a `finally` on settle (any outcome, whatever the writes came to) and after a concede, and on leaving a fight that never got going (`abandon`). `leaveNeedsAsking` asks for every dungeon fight not yet over, loaded or not.
- `src/components/app/game-context.tsx`: `settleDungeon: settleDungeonBattle`.
- `src/components/overworld/dungeon/run.ts`: `settleDungeonBattle(dungeon, battle)`, sent once per battle; calls `settleDungeonWalk`, or `dungeonRun.release(foe)` when the settle fails.
- `src/game/dungeon/store.ts`:
  - `release(foe)` clears `fighting`.
  - A `'beaten'` answer from a start on a floor with no stairs and every boss beaten asks for the clear (`clearIfDone`, shared with `fought`).
  - A clear whose call fails is asked again once at once, then kept (`pendingClear`) and asked on the next `step`, `reach` or `leave`. A `resume` that reads the run cleared with a clear pending asks once and closes the layer with the answer.
  - A `'refused'` start reads the run again; a run that has ended closes the layer with it, so the player is not left on a dead run.
- `test/dungeon/fake-runs.ts`: a clear asked of a cleared run answers it, as the server now does.
- `test/game/dungeon/store.test.ts`: the `'beaten'` clear, the pending clear by step and by resume, and the refused start that ended the run.
- `test/game/battle/watch.test.ts`: `leaveNeedsAsking` for a dungeon fight before its record, leaving before it loaded, and the reward sent from the `finally` when `finishBattle` fails.
- `contracts/dungeon-run.change-request.md`: the v5 to v6 request (status open) for the two hook signatures.
- `test/game/session/rewards.test.ts`: the new event and a dungeon case.

## Deviations

- No change to frozen signatures. The server functions take `now` like the rest of `dungeons.ts`; the browser signatures are as frozen.
- The gold moves with `moveGoldIn` (what `grantGold` calls) inside the marker's transaction, so marker and gold land together. The ledger reason is `dungeon-reward`.
- Three bands are new (lair hordes 10k to 25k, the lair legendary 80k, Companion Trail trainers 2.5k to 7.5k): dungeons.md names them and no stop band matches. `stopGoldBand` is untouched.
- A fight is tied to its run and foe by its battle id prefix, since no migration is reserved for a column.
- `onCleared` runs after the clear's transaction, from `clearDungeonRunAndReward`, so `dungeons.ts` does not import the fights.
- The hooks take the transaction (`onFoeWon(run, foe, tx)`, `onCleared(run, tx)`), decided by the orchestrator; the contract change is the open v6 request.
- `DungeonFoe` is `FloorFoe`.

## Stubs left

- No kind registers a roster yet, so `startDungeonFight` refuses every real kind until the kind nodes call `registerDungeonKind`.
- `DungeonFightResult.prize` is never set: no kind pays items for a fight yet.
- Frontier houses beyond Bare and Rented (Dome, Pike, Arcade staging) are dungeon-frontier's. Timed, Natured and Unhealed are applied by the builder from the battle row's `rules`.
- The ally's levels and outfit are the foe's staging; dungeon-companion-trail may want its own.
- `stageDungeonFoe` is a first cut per kind; each kind node may refine its levels and outfits.
- dungeon-elite-four: the Champion's purse is paid only at the top of a full climb (dungeons.md). This node pays a beaten `boss` its band on any run; the League kind must hold that back for a climb that did not start on floor 0 (for example a landing start), through its roster's tiers or a check of its own.

## Gotchas

- The browser's walk is held while `fighting` is set. Every path now settles: the win or loss, a concede, leaving before the fight loads, and a failed settle (`release`).
- `settleDungeonFight` on a battle still going stamps it lost. Call it only once the fight is over or walked out of; `watch.ts` sends it after `finishBattle`.
- Kinds write through the `tx` their hook is handed and nothing else. `onFoeWon` runs inside the settle's transaction, which holds the run row: a write on another connection to a row it holds waits on itself, and is not undone when the settle rolls back. `onCleared` runs in its own transaction after the clear commits, and again on every clear asked of the cleared run, so it must be idempotent.
- A reload during a fight fails the run on the next start (`isFledWithinTimeout`).
- By design, a start whose answer was lost (the battle was made, the answer never arrived) followed by a retry counts as a flee: the retry finds that fight still going and fails the run.
- A won fight whose settle never landed is settled by the next start, which answers `'beaten'` for that foe; the store marks it and calls `clearIfDone`.
- The Rented offer is `rentalOffer(getFightPayKey(run, foe))`; the browser must read the same seed to show it.
- A run's fights are found by `starts_with(battles.id, 'dungeon:${runId}:')` over the player's `battle_teams` rows.

## Proposed learnings

- When no column is reserved, a server-written id can carry the link it needs | a battle id prefixed with run and foe lets settle check the fight without a migration | src/overworld/dungeon/fights/index.ts | yes (`keys.test.ts`, db "refuses a battle staged for another foe")

## Verification

- `pnpm exec vitest run test/overworld/dungeon/fights`: 3 files, 11 tests, exit 0 (bands per tier and kind, Victory Road guards, the Stair, the third room fight unpaid, the pay key and the battle id, a fight built from its teams with and without the ally).
- `pnpm test:db test/db/dungeon-fights`: 21 tests, exit 0. A win nobody settled is paid once by the next start, which answers `'beaten'`; the hooks write through their `tx`, the run row included. A won fight pays once; a refought foe after a failed run pays nothing; a lost run keeps the earlier pay and frees the party; a foe not on the floor refuses; another player's run throws `not-yours` from start and settle; the pay goes through `moveGoldIn` with `dungeon-reward`; a settled flee fails the run and frees the battle lock; `'beaten'`; a rented hand refused; a battle of another foe or another run refused. Unsettled fights: still going within the timeout, past it, and lost but never settled each fail the run on the next start. Two racing winning settles pay one purse and one hook; a throwing `onFoeWon` undoes the win and the retry pays once; `onCleared` runs once, and again on a clear asked after it threw. Mutations: keying the purse on the run id fails the refight case; relaxing the rule to the timeout alone fails the still-going case.
- `test/game/dungeon/store.test.ts`: 18 pass; removing the `'beaten'` clear fails its case. `test/game/battle/watch.test.ts`: 7 pass.
- check-touched.sh: exit 0 (typecheck 0, oxlint 0 on 21 files, 23 related test files with 201 tests pass, db tests `dungeon-fights` and `dungeon-runs` 44 pass).
- The whole-project fast check was not run, by the machine rules; the scoped typecheck and lint stand in for it.

## Size

- Estimated M, actual M: about 650 source lines and 500 test lines.
- Risk: medium. `publishTeamSnapshot` is shared by every fight, but the new option is off unless passed. The watch and rewards changes act only on an `ActiveBattle` with `dungeon`. Nothing reaches a fight in the game until a kind registers a roster and an entrance. Reverts alone, no stored data.
