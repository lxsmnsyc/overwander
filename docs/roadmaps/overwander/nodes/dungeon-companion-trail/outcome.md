# Outcome: dungeon-companion-trail

## Built

- `src/data/overworld/dungeon-trail.ts` (pure):
  - `TrailPartner` (Cheryl 1, Mira 2, Riley 3, Buck 4, Marley 5, append-only) and `PARTNERS`: each partner's pokemon, gift, sheet (`characters/dppt/<name>`), trainer classes after their DPPt route, and gate chance.
  - Gifts: Lucky Egg, Twisted Spoon, a Riolu egg, Flame Orb, Quick Claw.
  - `findChunkPartner(biome, landmarks)`: a cave mouth gives Mira, the open sea Riley, a volcano Buck, the badlands Marley, a forest (temperate forest, temperate rainforest, woodland) Cheryl. `findChunkMouth` gives the mouth Mira's gate stands beside.
  - The plan: `countTrailFloors(seedKey)` 3 to 5 per run and window, `listTrailFoes(floor, floors)` two room fights and a guard, the last floor a boss fight and no stairs. Each fight is a pair (`TRAIL_PAIR` 2) of trainers with `TRAIL_PARTY_SIZE` 3 each.
  - `getTrailTrainerSeed(seedKey, foeId, at)`, `drawTrailTrainer` and `getTrailTrainerSheet`: each trainer's class and coat from their seed.
  - `isTrailHealDue(won)`: true after every second won fight of the run, over all its floors. `getTrailGiftKey(partner)`.
- `src/overworld/npcs/partners/`: one folder per partner (`createPartner` with their name, greeting, greeting once the gift is given, and heal line), and `index.ts` with `getPartnerNpc` and `findKeyPartner(key)`. `findKeyPartner` answers only for a key whose cell holds the trail's own gate under that key (`dungeonAt`).
- `src/overworld/dungeon/kinds/trail.ts`:
  - Floors: `generateFloor` with no theme, `branchEnds: 'trainers'` and no stashes.
  - `createEntrance()`: one site per surface chunk where a partner walks, labelled with the partner's name, anchored on the cave mouth for Mira, so her gate stands on the surface beside it. Style `GateStyle.CompanionTrail`.
  - The gate's look: trim `#3d9a5b`, `createPointCap('#cfe8d5')`, `createIconEmblem('trail')` (two people). **Proposed, awaiting the maintainer's approval.** The look is kept in `registerTrailGateStyle` in this file and the `trail` entry of `EMBLEM_PATHS` only.
- `src/canvas/gate/registry.ts`: `GateStyle.CompanionTrail = 4`. `src/canvas/gate/emblems.ts`: the `trail` icon.
- `src/server/dungeon-trail.ts`, `registerCompanionTrail()` called by `loadDungeonKinds()`:
  - `roster`: two parties, one per trainer of the pair. `describeFoe`: both trainers by name (`A & B`) in the board's coat, the first trainer's. The row keeps one sheet.
  - `allies`: the partner's own pokemon. Every partner read goes through `findKeyPartner(run.ref.key)`.
  - `onFoeWon`: counts the run's own won battles on the hook's transaction and, when `isTrailHealDue`, sets each party catch to full health, `statuses` 0, fainted ones included. It resolves `{ healed: true }`, which the settle answers as `DungeonFightResult.healed`. A failed run's wins never count toward the next run's heal.
  - `onCleared`: a `dungeon_paid` marker `${key}:${windowAt}:clear` makes each clear pay once. Then a marker `trail:gift:${partner}` at window 0 pays the gift once per account and partner: an item into `bag_items`, or Riley's Riolu egg through `grantNestEgg` on the hook's transaction. Every later clear pays a clear purse in `COMPANION_TRAINER_GOLD` (2,500 to 7,500) through `moveGoldIn(..., 'dungeon-reward')`, boosted by `context.boostGold`. It resolves the prize: `{ gold, gift? }`. The first clear also writes `${key}:${windowAt}:clear:gift`, so a clear asked again of the run that paid the gift (an answer lost) names the gift again; any other repeat names nothing.
  - `hasTrailGift(uid, key)`, read by the browser's `readTrailGift(ref)` (`requireReader`, `readOnly`).
- `src/server/dungeon-registry.ts`: `roster` may answer `Spawn[][]` (`listFoeParties`). `onFoeWon` may resolve a `DungeonFoeWin` (`healed`). `onCleared` takes a `DungeonClearContext` and may resolve a `DungeonClearPrize`.
- `src/server/dungeon-fights.ts`:
  - Each party of a roster is its own team on `STOP_ALLIANCE`. The first foe stays at position 0 and the player at 1; the partner and the second trainer follow. A single-party roster stages as before.
  - A kind with `allies` reads the run party's highest level. The partner fights at it, and the trail's foes are staged at `[top - 5, top]` (`TRAIL_LEVEL_SPREAD`, never under 1). That is the simpler of the two options.
  - `clearDungeonRunAndReward` reads the buddy before the hook's transaction, hands the hook `{ uid, boostGold }`, bumps `GoldEarned` after the commit, and answers `DungeonClearAnswer` with `prize`.
- `src/server/dungeons.ts`: `openDungeonRun` throws `invalid` when a trail's partner is not the gate's.
- The browser:
  - The entrance (`entry.ts`, `forms.tsx`): `DungeonEntry.partner` and `gifted`. The partner's greeting, or their greeting for an old friend once the gift is given. `enterDungeon` sends the partner in one `store.open` call.
  - The result (`run.ts`, `forms.tsx`): the clear's gold joins the tally, and the gift is named: "Mira gave you a Twisted Spoon.", or for Riley's egg "Riley gave you a Riolu egg. It is waiting in the nursery."
  - The heal: a `healed` notice after a settle that answers `healed`, or a start that settled a win nobody settled and healed (`'beaten-healed'`, or `healed` on the battle it starts), toasted in the partner's words. A notice given while the board is unmounted (on the battle screen) is kept for its run and said when the board comes back; it is dropped when the run closes or another run is walked.
  - The board: trail foes wear the first trainer's coat (`look.ts`), and the partner stands one cell behind the player (`board-floor.ts`).
  - Text in en, ja and es: `partner_says`, `partner_<name>`, `partner_<name>_greet`, `partner_<name>_again`, `partner_<name>_heal`, `result_gift_item`, `result_gift_egg`.
- Docs: `docs/mechanics/eggs.md` (Riley's Riolu egg) and `docs/mechanics/item-sources.md` ("Companion Trail gifts").
- Tests: `test/overworld/dungeon/trail/plan.test.ts` (6), `battle.test.ts` (3), helper `gates.ts`; `test/db/dungeon-trail.test.ts` (12); one case in `test/components/dungeon/run.test.ts`.

## Deviations

- No change in `src/battle`. The partner and both foe trainers are teams of nobody's, each driven by its AI trainer. The two foe teams share an alliance, so the engine settles the fight only when both are down.
- The partners are not `createNpc` NPCs: they never wander, keep no shop, and have no `Npc` id or `npcs.yaml` entry. Each is a folder under `src/overworld/npcs/partners/` with their lines in `dungeon.yaml`, and the entrance window is their conversation.
- The gift's once-per-account marker is a `dungeon_paid` row with `window_at` 0 under `trail:gift:<partner>`, not a `dungeon_clears` row. `dungeon_clears` is keyed by entrance, and a gift is owed per partner across all their gates. A `dungeon_paid` row also rides the hook's transaction with the grant.
- Riley's egg is laid by `grantNestEgg`, which reads the buddy itself while the hook's transaction is open. The read is on its own connection and holds no row.
- Files outside owned and shared paths: `src/server/dungeon-kinds.ts`, `dungeon-registry.ts`, `dungeon-fights.ts` and `dungeons.ts`; `src/model/dungeon-record.ts`; `src/auth/dungeon.ts`; `src/overworld/dungeon/fights/index.ts`; `src/canvas/gate/registry.ts` and `emblems.ts`; `src/canvas/dungeon/look.ts` and `board-floor.ts`; `src/game/dungeon/entry.ts` and `store.ts`; `src/components/overworld/dungeon/flows.ts`, `forms.tsx`, `run.ts` and `words.ts`; `docs/mechanics/eggs.md` and `item-sources.md`; `contracts/dungeon-run.change-request.md`; `test/components/dungeon/flows.test.ts` (the one open call); `test/overworld/generation-fingerprint.test.ts` (digests).
- Contract change, open: dungeon-run v10 to v11 in `contracts/dungeon-run.change-request.md`. It covers several foe parties, the fight's `healed` answer, the clear's prize and context, and the partner check on open.
- Generation: the chances aim at about 2% of surface chunks for all five partners together, close to the Summit. Over 4096 surface chunks of the fingerprint seed: 73 trail gates (1.8%), with Cheryl 13, Mira 29, Riley 28, Buck 0 (no volcano in that stretch) and Marley 3. Summit gates: 72. Trail gates are placed before the Summit's (kind order 7 before 8). The rolled-world digests keep their values. The placed-gate digests moved: first generation `3eb5c587` to `9d1cb4ad`, second `a38cd7c0` to `99482f16`. Caves hold none. In the shared world all five partners stand within 30 rings of the origin.

## Stubs left

- The partner's walk is drawn as a step behind the player each frame, not animated along the path.
- The board shows one coat for a pair. The battle row names both.
- No screenshots on `/demo/board`: the brief asks for none.

## Gotchas

- A new kind file needs `pnpm exec vitest run --clearCache` once.
- A `realtime: true` battle asks for `requestAnimationFrame`; a sim stubs it and ticks by hand.
- oxfmt can turn an enum import into `import { type X }` when the enum appears only in a type position; a computed key of a `Record` then fails at run time with `X is not defined`.
- Running oxfmt on `src` as a whole reformats files nobody touched. Format only the touched files.
- `findKeyPartner` reads the shared world (`getWorld`). A test on its own `new World(...)` gets null from it.

## Proposed learnings

- A kind whose stored run field can be forged reads it off the gate | the partner is a function of the gate's chunk, and the open refuses any other | src/server/dungeons.ts | yes (db "opens only with the partner who stands at the gate")

## Verification

- `pnpm exec vitest run test/overworld/dungeon/trail`: 2 files, 9 passed, exit 0.
- `pnpm test:db test/db/dungeon-trail`: 12 passed, exit 0.
- Round 1, check-touched against `batch/overwander`: script exit 0. Typecheck 0, oxlint 0, related tests 93 files and 944 tests exit 0, db tests 5 files and 55 tests exit 0.
- Review round, check-touched: script exit 0. Typecheck 0, oxlint 0, related tests 106 files and 1039 tests exit 0, db tests 7 files and 94 tests exit 0.
- Heal round, check-touched: typecheck 0, related tests 106 files and 1039 tests exit 0, db tests 7 files and 95 tests exit 0; oxlint found one inline type import in `run.ts`, fixed, then typecheck 0 and oxlint 0 on a `--no-tests --no-db` run.
- Last nits, check-touched: a first run failed typecheck and oxlint on an object `'beaten'` answer the db test could not narrow; made it the string `'beaten-healed'`. The second run: script exit 0, typecheck 0, oxlint 0, related tests 106 files and 1040 tests, db tests 7 files and 96 tests, all exit 0.
- `test/overworld/generation-fingerprint.test.ts` passes with its old rolled-world digests and the new placed-gate digests.

## Size

- Estimated L, actual L: about 800 source lines and 700 test lines.
- Risk estimated medium-high, measured medium. No engine change. `startDungeonFight` and the clear changed for every kind, but a single-party roster and a hook that resolves nothing take the old path.
