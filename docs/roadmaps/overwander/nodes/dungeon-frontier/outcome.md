# Outcome: dungeon-frontier

## Built

- `src/data/overworld/dungeon-frontier.ts` (pure):
  - The plan: `FRONTIER_FLOORS` 7, `BRAIN_FLOOR` 6, labels `FACTORY_LABEL` and `BRAIN_LABEL`, `listFrontierFoes(floor)`.
  - `rollCellBrain(chunkSeed, cell)`: the house's Brain, the roll `ChunkSnapshot.getFrontierBrain` made (same seed), now shared.
  - Rules: `getFrontierRule(brain)`, `getFrontierPartyLimit(brain)` (3, 1 at the Hall), `isCounterRule(rule)`.
  - Parties: `drawRentalParty(seed)` (three from the crate) and `createBrainParty(brain, gold, seed)` (the first or second three; a house with no named party rents).
  - `holdsFrontierCrown(awards, brain)` and `getFrontierSymbol(brain, holdsSilver)`.
- `src/overworld/dungeon/brains.ts`: `findKeyBrain(key)`, the Brain at a Frontier entrance key, for the server, the board and the entrance.
- `src/overworld/dungeon/kinds/frontier.ts`:
  - Every floor is a `ladderFloor`: floors 0 to 5 a Factory trainer on the stairs, floor 6 the Brain alone (boss, no stairs).
  - `createEntrance()` resolves every `FrontierBrain` cell as `DungeonKind.Frontier`, style `GateStyle.BattleFrontier`. No gate is placed and `GATE_ORDER` is unchanged.
  - The gate's look: trim `#d9732b`, `createPointCap('#d9732b')`, `createIconEmblem('frontier')` (the interface's StarIcon). **Proposed, awaiting the maintainer's approval.** Kept in `registerFrontierGateStyle` in this file and the `frontier` entry of `EMBLEM_PATHS` only.
- `src/canvas/gate/registry.ts`: `GateStyle.BattleFrontier = 6`. `src/canvas/gate/emblems.ts`: the `frontier` icon.
- `src/server/dungeon-frontier.ts`, `registerFrontier()` called by `loadDungeonKinds()`:
  - `roster`: a Factory trainer three from the crate by `${seedKey}:${foe.id}`; the Brain their first three, or their second for a holder of the silver symbol (read on the plain connection).
  - `rules(run)`: the Brain's rule. `partyLimit(key)`: three, one at the Hall.
  - `describeFoe`: the Brain by name in their own first sheet; a Factory trainer as the ace whose coat they wear.
  - `onCleared`: a `dungeon_paid` marker `${key}:${windowAt}:symbol` first, then silver (or gold once silver is held), and `BattleWins` for `Foe.Trainer`. Once per house and window; a retry pays nothing.
  - `registerDungeonLock`: open only with the house region's Champion title (`FRONTIER_BRAIN_TITLES`).
- `src/server/dungeon-fights.ts`: every fight of a run is staged under `rules(run)`, keyed by the fight's pay key: the Pike's curtain on the player's party, the Arcade's panel on both sides (with its weather), bare hands for the Pyramid and the Stripped panel, the Factory's rental table, and the Dome's and the Hall's counter party drawn after the player's party is frozen. The rule is on the battle row, so the Arena's clock, the Palace's natures and the Castle's medicine apply in the engine.
- `src/server/dungeons.ts`: `openDungeonRun` refuses a party over the kind's `partyLimit` as `invalid`.
- `src/server/dungeon-registry.ts`: `roster` may resolve a promise; `rules` is a function of the run; `partyLimit`.
- `src/overworld/stop/house.ts`: `applyHouseRule`, moved from `stops.ts` (`houseParty`).
- `src/canvas/dungeon/look.ts`: the Brain stands in their own first sheet on the top floor.
- The browser:
  - `src/game/dungeon/entry.ts`: `DungeonEntry.frontier` (`FrontierHouse`: brain, rule, limit), `findFrontierHouse(key)`, and `findFightRental(run, foe)`, the Factory's table off the fight's pay key, as the server draws it.
  - `src/game/dungeon/store.ts`: `DungeonDeps.engage(foe, spotted, rental)` resolves `boolean | number[]`; the picks go to `startDungeonFight`.
  - `forms.tsx`: the entrance names the Brain and house, says the Brain's greeting (`FRONTIER_GREETINGS`, line `brain_says`) and says the rule; the Factory says its party waits at the door; a barred open names the title asked for; the open line and the party picker take the house's limit. `DungeonEngageForm` lays out the rental table and waits for three.
  - Text in en, ja and es (`dungeon.yaml`): `entry_barred_frontier`, `frontier_house`, `frontier_rented`, `brain_says`, `engage_rent`. The rule lines reuse `challenger_rule_*` through `describeHouseRule`.
- The single fight is retired:
  - `stops.ts` no longer stages, fights or pays a `FrontierBrain` stop. Stored rows stay readable and untouched. Gone: the house branches of `stagedParty`, `enterStop` (and the `'locked'` entry), `startStopBattle` (rules, curtain, panel, rental, counter), `awardFor` and `tookTheHouse`.
  - `FrontierBrain` leaves `FIGHT_LANDMARKS`, the board's and the teaser's glow, the standings' stop cells, the chunk-view fallback person and the snapshot's coats.
  - Dead code removed: `ChunkSnapshot.getFrontierStop`, `rentedParty`, `signatureParty`; `frontierGate` and the Frontier branch of `challengerOf`; the `rule`, `bring`, `rented` and `unseen` challenger fields and StopDialog's rental crate; the Frontier branches of `stopPartyLevels`, `stopOutfit` and `stopGoldBand`. Messages `interact_gate_frontier`, `interact_not_taking`, `challenger_frontier_greeting`, `challenger_frontier_wins`, `stop_unseen`, `stop_rent` (en, ja, es).
- Docs: `docs/database/raid-stops.md` lists the three landmarks that still stage a stop. "The Battle Frontier" in `docs/mechanics/npc-league.md` (the run, its floors, rules per fight, pay, the crown and the symbols), and the Frontier rows in `world.md`, `awards.md` and `world-time.md`.
- Tests: `test/overworld/dungeon/frontier/plan.test.ts` (9) with helper `houses.ts`, and `test/db/dungeon-frontier.test.ts` (10 after review round 1, with the Pike's curtain and the Arcade's panel).

## Deviations

- No room trainers: the rooms hold nobody, as the Gold table pays them nothing. Each floor's one foe is the Factory trainer on the stairs.
- House rules apply per fight, not per run: the curtain, the panel, the rental table and the counter party are drawn for each fight. A curtain's status or a panel's heal lands on the catch rows with the fight's result, so it carries to the next floor like any other status.
- The Dome's and the Hall's counter parties answer every foe, the Factory trainers as well as the Brain.
- The Factory still locks a party at the door (the open's party check), up to three. It never fights.
- Contract change, open: dungeon-run v12 to v13 in `contracts/dungeon-run.change-request.md` (async roster, `rules(run)`, `partyLimit`, house rules in `startDungeonFight`, the engage rental).
- The quest counter for a Brain is `Foe.Trainer`. The old stop path fell through to `Foe.Rocket` for a Brain (no `FOE_OF` entry), which looked like a slip.
- Generation did not move: `generation-fingerprint.test.ts` and `tera-sites.test.ts` pass with their old digests. The Brain roll keeps its seed string.
- Files outside owned and shared paths: `src/server/dungeon-registry.ts`, `dungeon-fights.ts`, `dungeons.ts`, `dungeon-kinds.ts` (hooks, rules, registration); `src/overworld/dungeon/brains.ts`, `src/overworld/stop/house.ts`, `stop/index.ts`, `stop/levels.ts`, `stop/outfits.ts`, `stop/gold.ts`; `src/canvas/gate/registry.ts`, `emblems.ts`, `src/canvas/dungeon/look.ts`, `src/canvas/overworld/chunk-view/index.ts`; `src/auth/landmark-standings.ts`; `src/game/dungeon/entry.ts`, `store.ts`, `src/game/overworld/board-metrics.ts`, `challengers.ts`; `src/components/overworld/dungeon/forms.tsx`, `flows.ts`, `Layer.tsx`, `run.ts`, `demo.tsx`, `words.ts`, `src/components/overworld/StopDialog.tsx`, `overworld-tab/board.tsx`, `src/components/demo/teaser/world-scene.tsx`; `src/i18n/messages/*.json`; `docs/mechanics/*`; the change request; two test mocks (`test/game/overworld/interact.test.ts`, `test/game/dungeon/entrance.test.ts`).

## Stubs left

- `COLORS.frontier` and the call-out branches in `src/canvas/overworld/scenery.ts` stay, as the League left its own.
- The symbol is not toasted on the clear (the League's mark and title are not either).
- No component test for the rental table in `DungeonEngageForm`. The draw is covered by the plan and db tests.

## Gotchas

- A new kind file needs `pnpm exec vitest run --clearCache` once.
- `findFrontierHouses` scans rings round the origin. Forty houses near the origin cover every rule; the db test picks one house per rule from them.

## Proposed learnings

- A per-instance rule of a kind is read off the run, not registered per kind | the Frontier is one kind with thirteen rules | src/server/dungeon-registry.ts | yes (db "stores the rule on every fight of the run")

## Verification

- `pnpm exec vitest run test/overworld/dungeon/frontier`: 1 file, 9 passed, exit 0.
- `pnpm test:db test/db/dungeon-frontier`: 8 passed, exit 0; 10 passed after review round 1.
- check-touched against `batch/overwander`, first run: typecheck 0; related tests 96 files and 973 tests exit 0; db tests 9 files and 115 tests exit 0; oxlint exit 1 on two unsafe assertions in the new tests. Fixed, then `--no-tests --no-db`: typecheck 0, oxlint 0.
- `generation-fingerprint`, `entrances`, `tera-sites`, `experts` and `test/game/overworld`: 7 files, 91 tests, exit 0.

## Size

- Estimated L, actual L: about 500 source lines added, 550 removed, and 560 test lines.
- Risk estimated medium, measured medium. The fight staging changed for every kind, but a kind with no `rules` stages exactly as before.
