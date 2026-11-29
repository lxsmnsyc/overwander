# Outcome: dungeon-stair-growth

## What changed

- `src/data/overworld/dungeon-stair.ts`: `getStairLevels` now answers `[100, 100]` once the floor's uncapped level reaches the cap. New `StairRung` and `getStairRung(partyTop, floor)`: one rung per `STAIR_MILESTONE_EVERY` floors past the cap, Ace, Elite, Champion, Legend (from 24 past). It answers a rung rather than an outfit because `outfits.ts` imports `chunk-snapshot`, and importing it from this data file made a module cycle that broke many tests.
- `src/server/dungeon-stair.ts`: maps each rung to its outfit; the `levels` hook now answers both.
- `src/server/dungeon-registry.ts`: the `levels` hook returns `DungeonLevels { levels: LevelBand; outfit?: StopOutfit }`.
- `src/server/dungeon-fights.ts`: spreads the hook's answer over the tier's staging, so an outfit replaces the tier's.
- Contract: v14 to v15 entry appended to `contracts/dungeon-run.change-request.md`; the contract itself is not edited.

A level 100 party meets Elite gear on floor 14, a champion's on 22, a legend's on 30. A level 50 party stays on aces until floor 64 (floor 56 is the first at 100).

## skillOf

`skillOf` returns `TOP_SKILL` for any computer team where some pokemon has 2 or more ordinary abilities, and `ELITE_OUTFIT` gives 2. So Elite, Champion and Legend gear all get `TOP_SKILL`. `ACE_OUTFIT` (1 ability, Elite training with effort values) gets `GYM_SKILL`. `skillOf` is unchanged.

## Checks

check-touched.sh (no db): typecheck exit 0, oxlint exit 0, related tests exit 0 (918 passed). No db test needed.
