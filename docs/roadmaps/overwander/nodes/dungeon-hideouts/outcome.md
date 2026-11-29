# Outcome: dungeon-hideouts

Syndicate hideouts are wired end to end: entered from the Team Rocket cell on the board, 3 to 5 walkable floors with the hideout puzzle themes, fights started and settled, gold paid, the boss's mark awarded once, the clear once per window, and the entrance window copy in en, es and ja.

## What was built

- `src/data/overworld/dungeon-hideout.ts` (pure): floors 3 to 5 per run, themes drawn from pads, conveyors and barriers (never twice running), foes (two grunts in the rooms, the executive on the stairs, the boss on the last floor), `isHideoutOpen`, `HIDEOUT_CHANCE` (1/64), `HIDEOUT_OPENS_AT`.
- `src/overworld/dungeon/kinds/hideout.ts`: the floors (no stashes) and `createEntrance` (every `TeamRocket` cell resolves; `isOpen` says which windows).
- `src/overworld/dungeon/hideout.ts`: what a key names (the cell, the syndicate, each floor's executive, a foe's party).
- `src/server/dungeon-hideout.ts`: roster per foe (the stop's own recipe for its rank, off the run's seed, so the three syndicates field their biome's pool and the boss keeps the lair legendary), battle-row names and coats, a `Foe.Rocket` win counted once per foe and window, the boss's mark by `onCleared` once per window (and once per account). Gold is the fights' own table row (grunt 5k to 15k, executive 40k to 90k, boss 120k to 250k).
- Shared edits: `ChunkSnapshot` (`getStopRank`, `isHideoutHere`, `getHideoutParty`; `getRocketRank` is what the board shows), `entrances.ts` (`isOpen`, `heldDungeonAt`, `dropDungeonEntrance`, `findDungeonEntrance(..., now)`), `dungeons.ts` (open passes `now`), `stops.ts` and `levels.ts` and `challengers.ts` (the stop reads `getStopRank`), `look.ts` (syndicate coats), `interact.ts` and `board.tsx` (resume path, boss aura), `dungeon-prizes.ts` (a Hideout row), the entry form and `dungeon.yaml` in en, es and ja.
- Contract change request: `contracts/dungeon-run.change-request.md`, "v17 to v18", open.

## Design choices

- **Board marker and entrance.** No gate is drawn: a hideout cell stays a person, shown with the boss's coat and the boss aura (`CellAura.Boss`) in the windows it holds a hideout. Pressing it opens the dungeon entrance dialog (the existing open, resume and cleared states; the dialog names the boss). A cleared state shows in the dialog, not on the board. No new gate style.
- **Rarity.** One in 64 per cell and UTC dungeon window, the odds the boss had as a stop, so a hideout is no rarer. The roll moved from the stop's local window (zone in the seed) to a zone-free draw on the chunk seed, cell and UTC window, so the server can check an open. It is a per-window roll, not a placement: the fingerprint, tera-sites and entrance digests did not move.
- **The stop.** A stop never fields the boss after `HIDEOUT_OPENS_AT` (1 December 2026 UTC): its boss band is a grunt's. While a hideout stands on the cell, pressing it opens the hideout and not the grunt stop; when the window turns it is a grunt stop again.
- **Old rows.** A stop staged before `HIDEOUT_OPENS_AT` keeps rolling the boss, so stored boss rows read, fight and pay as before. A boss stop staged between a deploy before 1 December and the cutoff is the same. A row staged after the cutoff by an older build would read as a grunt (same six, grunt purse), not stranded.
- **Stuck cases.** A lost fight fails the run and a failed run reopens in the same window. A window that turns mid-run does not end the run: the open check applies only to opening, and a pressed cell whose hideout shut still resumes an active run (`heldDungeonAt`, read in `interact.ts`). A closed or stale open throws `invalid` like a key with no entrance. A party with no field-move learner and a missing key are the floors' own rules (dungeon-gimmicks-blocks: the main path never asks for a field move).
- **Marks.** Only the boss's mark is paid, as the brief says; grunts' and executives' stop marks are not.

## Checks

- `pnpm exec oxfmt` on the touched files, exit 0.
- `check-touched.sh batch/overwander --no-tests --no-db`: typecheck exit 0, oxlint exit 0 (one old warning in `chunk-snapshot.ts`).
- `pnpm exec vitest run test/overworld/dungeon/hideout` 13 passed; `generation-fingerprint`, `tera-sites`, `prizes`, `entrances`, `world-trainers`, `test/game/dungeon`, `test/canvas/dungeon`, `test/data` pass. `boulders` timed out under load in the wide run (known).
- `pnpm test:db test/db/dungeon-hideout` 9 passed; `dungeon-lair`, `dungeon-elite-four`, `dungeon-fights`, `dungeon-runs`, `dungeon-gate-states` pass.

## Not done, and failures not caused here

- `test/db/dungeon-victory-road` "pays each room fight once per window" and `test/db/dungeon-standings` (kind 2, the lair has a prize row and no walk in the ledger case) fail with and without this node's server code. `test/game/overworld/windows.test.ts` fails with "Missing species data" from the lair gate plan (it never registers data).
- Fixture tests that opened Hideout or Lair runs at made-up keys now drop that kind's entrance (`dropDungeonEntrance`) and load the kinds first; `dungeon-standings` uses `VictoryRoad` for its fixtures.
- No screenshots (the node runs no browser). The grunt stop is not reachable while a hideout stands on its cell.
