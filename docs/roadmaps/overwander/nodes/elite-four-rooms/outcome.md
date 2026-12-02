# Outcome: elite-four-rooms

## Built

- `src/overworld/dungeon/kinds/elite-four.ts`: `listTowerFoes` returns only the member (guard on the stairs) for floors 3 to 6; the Champion floor and Victory Road (floors 0 to 2) are unchanged. Header comment updated.
- `src/data/overworld/dungeon-elite-four.ts`: removed the unused `LADDER_TRAINERS` constant and fixed the header comment. `createTrainerParty` and `ACE_LABEL` stay: Victory Road aces still use them.
- Rewards, tallies and run records: the purse is derived per foe from the floor draw, so there is no stored count. The prize total for floors 4 to 8 is now 4 members plus the Champion (the eight aces are gone).
- Stored runs: `beaten` holds foe ids. A run mid-League loads; ids of removed foes are never looked up. The member floor is redrawn from the seed, so the layout of an in-progress member floor may differ from what the player saw. No backfill.

## Tests

- `test/overworld/dungeon/elite-four/plan.test.ts`: member floors expect `guard:member` only; Gold totals updated; new test over 200 League seeds checks each member floor holds only its member and the Champion floor only the Champion.
- Run and pass: elite-four, floor-digests, victory-road, prizes, purses, canvas/dungeon, components/dungeon run and flows, data/sprites. oxfmt, oxlint (exit 0) and `pnpm typecheck` pass.
- `test/db/dungeon-elite-four.test.ts` not run (needs the test database); it has no room-trainer references.

## Digests changed

None. `floor-digests.test.ts` calls `generateFloor` with synthetic foes, not the League's, so no digest moved.

## Notes

- Floor structure is untouched, for `dungeon-grand-approaches`.
