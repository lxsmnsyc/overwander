# Outcome: dungeon-summit

## Built

- `src/data/overworld/dungeon-summit.ts` (pure):
  - The plan: `SUMMIT_FLOORS` 5, `LEGEND_FLOOR` 4, `SUMMIT_TRAINERS` 2, labels `SUMMIT_ACE_LABEL` and `LEGEND_LABEL`.
  - The gate: `SUMMIT_CHANCE` 1/40 and `SUMMIT_GATE_LABEL` `'summit'`.
  - Themes: `drawSummitThemes(seedKey, getPuzzleThemes())`. It shuffles every registered theme but Plain by the run's seed key and takes one per puzzle floor, so no theme comes twice in a run. A floor left over (today floor 4, with three themes registered) takes Plain rooms.
  - `listSummitFoes(floor)`: an ace on the stairs and two in the rooms, the legend alone on the top floor.
  - The seat: `rollSummitLegend(seedKey)`, from `${key}:${windowAt}`, so one legend per Summit and window. `readFloorSeedKey(floorId)` and `getLegendSheet(legend)` let the board read it.
  - `createLegendParty(legend, seed)`: the legend's own six from `LEGEND_PARTIES`.
  - `holdsChampionTitle(awards)`: any `CHAMPION_TITLES` award.
- `src/overworld/dungeon/kinds/summit.ts`:
  - Floors 0 to 3 are `generateFloor` floors with the run's theme, the aces, `branchEnds: 'trainers'` and no stashes. Floor 4 is a `ladderFloor` with the legend as boss.
  - `createEntrance()`: resolves its own `DungeonGate` cells as `DungeonKind.Summit`. It plans one site per surface chunk (label `summit`, chance 1/40) and none underground, with style `GateStyle.Summit`.
  - The gate's look: trim `#7d8ea6`, `createPointCap('#e6ecf3')`, `createIconEmblem('summit')`. **Proposed, awaiting the maintainer's approval.** The look is kept in two places only, `registerSummitGateStyle` in this file and the `summit` entry of `EMBLEM_PATHS`.
- `src/canvas/gate/registry.ts`: `GateStyle.Summit = 3`. `src/canvas/gate/emblems.ts`: the `summit` icon (a peak with a flag).
- `src/server/dungeon-summit.ts`:
  - `registerSummit()`, called by `loadDungeonKinds()`.
  - Roster: the legend's own six for the boss. Every ace gets five out of a region's Ace class pool, drawn by the foe's seed (`createSummitAceParty`).
  - `onCleared`: the legend's mark, under a `dungeon_paid` marker per Summit and window. The award is granted once per account. A later window's clear adds a win on the shelf, keeps the first `earned_at` and moves `Foe.Champion`, as the legend in the Champion's seat did.
  - `registerDungeonLock(Summit)`: open only with any region's Champion title.
- `src/overworld/dungeon/fights/index.ts`: Summit aces are staged at `LEGEND_PARTY_LEVELS` (the legend band) with the ace outfit.
- `src/canvas/dungeon/look.ts`: the legend stands in their own sheet on the top floor.
- The entrance window (`src/components/overworld/dungeon/forms.tsx`, `words.ts`): a Summit says who waits at the top this window (`findSummitLegend`). A barred open says "Only a Champion may climb." (`describeRefusal`). Text `entry_barred_summit` and `summit_seat` in en, ja and es.
- Gold needed no change: `DUNGEON_PURSES[Summit]` already pays aces 25k to 60k and the legend 250k to 500k, once per window, through the fight settle.
- Tests:
  - `test/overworld/dungeon/summit/plan.test.ts` (8): the five-floor plan, the theme pool, no repeat over 200 seeds, the seat stable in a window, the legend's six and sheet, staging, gold bands, the lock, the gate and its rarity.
  - `test/overworld/dungeon/summit/champion-lot.test.ts` (1): no town lot seats a legend over 240 windows, including the sky that used to seat one every time. Also uses the helper `gates.ts`.
  - `test/db/dungeon-summit.test.ts` (7).
  - One case added to `test/components/dungeon/flows.test.ts`.

## Deviations

- The legend seat was already retired by dungeon-elite-four. `stops.ts` and `chunk-snapshot.ts` are untouched. A test covers the step.
- The emblem shows a peak with a flag, not the seated legend (the orchestrator's proposal). The entrance window names the legend instead.
- Files outside owned and shared paths: `src/server/dungeon-fights.ts`, `src/server/dungeon-registry.ts`, `src/server/dungeon-elite-four.ts` and `src/overworld/dungeon/puzzles/index.ts` (round 2), `test/db/dungeon-elite-four.test.ts`, `docs/mechanics/npc-league.md`, the two change requests, `src/canvas/gate/registry.ts` and `emblems.ts` (the style), `src/canvas/dungeon/look.ts` (the legend's sheet), `src/overworld/dungeon/fights/index.ts` (aces at the legend band), `src/server/dungeon-kinds.ts` (registration), `forms.tsx` and `words.ts` (the entrance lines), `test/components/dungeon/flows.test.ts`, `test/overworld/generation-fingerprint.test.ts` and `test/overworld/world/tera-sites.test.ts`.
- Generation: over 4096 chunks (both generations, both layers) only 29 surface chunks differ, each by one added `DungeonGate` cell. The fingerprint's rolled-world digest leaves `PLACED_LANDMARKS` cells out and keeps its old values (`3df9017b`, `30d134d0`), so the rolled landmarks, scenery, towns and start did not move. A separate pinned digest covers the placed gates (`3eb5c587` and `a38cd7c0` on the surface; the caves hold none). A gate cell closes spawns, so wild spawns and phenomena in a gate's chunk may shift. `tera-sites.test.ts` also leaves placed gates out and keeps its digests.
- Contract changes, both open: dungeon-run v9 to v10 (`describeFoe`, `FoeFace`, `describeAceFoe`) in `contracts/dungeon-run.change-request.md`, and dungeon-puzzle v3 to v4 (`getPuzzleThemes()`) in `contracts/dungeon-puzzle.change-request.md`.
- Named opponents: `startDungeonFight` writes the kind's `describeFoe` name and sheet on the battle row. Every sheet comes from `getFoeSheet`, so the board and the row match. The League tower's members and Champion stand in their own first sheets on the board too, read through `findKeyTower`, which moved into `src/overworld/dungeon/towers.ts`. Each Summit ace's class is drawn once from the foe's seed (`drawSummitAce`) and gives the name, the party pool and the sheet. Tower aces keep the hgss ace sheets and are named for the Ace class that wears them.
- `docs/mechanics/npc-league.md`: "The Summit" covers the gate, lock, seat, floors, run rules, pay and mark.

## Stubs left

- Floor 4 is Plain rooms until a fourth theme is registered (lair or hideout themes).

## Gotchas

- A new kind file is not seen until `pnpm exec vitest run --clearCache`.
- Deleting `dungeon_runs` in a db test leaves `caught.dungeon_run` set, so the next open answers `'locked'`. Free the party too.
- The legend changes with the window. A test of a second clear of one mark has to find a later window with the same seat (`findSameSeat` in the db test).

## Proposed learnings

- Leave placed `DungeonGate` cells out of a rolled-landmark digest | gates are placed after the rolls on free cells, so a digest of rolled landmarks stays pinned and proves nothing else moved | test/overworld | yes (`tera-sites.test.ts`)

## Verification

- `pnpm exec vitest run test/overworld/dungeon/summit`: 2 files, 10 passed, exit 0.
- `pnpm test:db test/db/dungeon-summit`: 7 passed, exit 0.
- check-touched against `feat/league`: script exit 0. Typecheck exit 0, oxlint exit 0, related tests 91 files and 935 tests exit 0, db tests 1 file and 7 tests exit 0.
- Round 2 check-touched: script exit 0. Typecheck 0, oxlint 0, related tests 101 files and 1002 tests exit 0, db tests 4 files and 49 tests exit 0.
- Round 3 check-touched: script exit 0. Typecheck 0, oxlint 0, related tests 105 files and 1085 tests exit 0, db tests 4 files and 50 tests exit 0.
- `test/overworld/generation-fingerprint.test.ts` passes with its old rolled-world digests and the new placed-gate digests. `tera-sites.test.ts` passes with its old digests.

## Size

- Estimated L, actual M to L: about 420 source lines and 560 test lines.
- Risk estimated medium, measured low to medium. Generation moved by one gate cell in about 1.4% of surface chunks, pinned by the digests. The fights and the stops are unchanged apart from the Summit's staging band.
