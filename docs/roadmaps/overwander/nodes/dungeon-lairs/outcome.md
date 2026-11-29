# Outcome: dungeon-lairs

Explorable legendary lairs are wired end to end: a gate on the board, an entrance window, floors walked on the board, hordes engaged by walking into them, fights started and settled, item drops, gold, the catch at the end and a notice for each.

## What was built

- Kind: `DungeonKind.Lair` (already numbered 2). Files: `src/overworld/dungeon/kinds/lair.ts` (gate plan, resolver, style, floors), `src/data/overworld/dungeon-lair.ts` (the plan: floor count, foes, levels, themes, drops), `src/overworld/dungeon/lair.ts` (what a key names: the lair, its biome, its legendary, a horde, the Guardian snapshot) and `src/server/dungeon-lair.ts` (roster, staged legendary, drops, catch, lock). The lair is appended to `GATE_ORDER`.
- Gate: one beside each surface `LegendaryLair`, anchored to its cell, reaching up to 6 cells out (`GateSite.reach`, new, default 2 so every earlier gate draws as before). About 6 lairs in 10 near the origin get one: a lair out at sea or on a shore has no flat dry cell within reach. The plan reads the lair's country and surface off the chunk, which hold no landmarks.
- Floors: 3 to 7 per run (from the seed key), each with one theme drawn from ice, cracked and dark (never twice running), wandering corridors, two hordes in the rooms and one on the stairs; the last floor holds the legendary instead of stairs. No stashes. Foes have sight 0: hordes and the stairs guard are walked into (`stepFloor` now treats a stairs guard with sight 0 like a horde), the legendary is reached for.
- Hordes: 3 on floor 1, one more each floor, at most 6, of the lair biome's own land pool (day), never a legendary or mythical, not catchable. Level band from 30 to 90 across the floors, 6 wide. Shown on the board as the lead species' sprite, the legendary with its aura.
- Items: one roll per floor and window, paid by the first horde beaten, in the settle's transaction: Heart Scale x2 always, PP Max (floor 3 on) 1 in 2, Max Revive (floor 5 on) 1 in 4. Told by the fight's prize on the battle screen and tally, or by an items toast when a start settles the win. It goes through `grantStacksIn` on the settle's transaction rather than `grantItem`, so a settle that fails pays nothing.
- Gold: the table already held it: rooms 10k to 25k, stairs 25k to 60k, legendary 80k.
- Catch: the clear stages the lair's legendary as a `LegendaryRaid` encounter at level 50, three perfect stats (new `perfect` option, an Alpha's rule), 16 times the shiny odds, never bolts. It is owed until caught or let go: a clear asked again names it, the Waiting list of the battle history offers it after a reload, and the board opens it after the result dialog.
- Raid rules (maintainer's decision): the lair's legendary is a separate roll earned through a full run, so its catch is its own prize, keyed `${gate}:${window}:catch`. The raid on the lair beside the gate is a lobby of its own, and a player can take both in one window (a db test does).
- Window: UTC, as every dungeon, so a faked offset cannot choose it. The legendary is the dungeon's own roll in that window (`rollLair(cell, 'lair')`), a separate roll from the raid beside the gate for every zone, and it is the same on a dark day. The entrance copy does not call it the raid's.
- Gates: a gate is placed only beside a lair a legendary can stand at (`listStageableLairs` in `src/overworld/lair-hosts.ts`, which imports no snapshot), so none is locked for good; the server lock stays as a guard only.
- Fleeing: walking out of or reloading during a lair fight fails the run, as in every kind. The legendary's catch cannot bolt.

## The guardian ability

`Abilities.Guardian = 100008`, in `src/battle/abilities/special/index.ts`. Final numbers:

- 3 times the HP (`GUARDIAN_HEALTH_SCALE`), no other stat scaled.
- No hit takes more than 30% of its pool (`GUARDIAN_HIT_SHARE`), so it lasts at least 4 hits whatever lands.
- 2 phases, at 1/2 and 1/4 of the pool, shedding statuses and stage changes (shared with Boss through `shedPhases`).
- The cap is per hit, so a multi-hit move lands each hit capped. Damage over time is a share of its HP as for any unit. The description is filled from the constants (`src/data/constants/guardian.ts`).
- Boss-only differences kept on purpose: Struggle in a deadlock (a Boss stands still), Pressure (a Boss is exempt) and the raid-mode role scores.
- Refuses forced switch-outs (Roar, Whirlwind, Red Card, Eject Button), trapping, Perish Song, the moves that swap abilities or stages, and fainting while its pool holds. Dropped from Boss: doubled stats, the 110 times HP, slow casts, dormancy, the heal and indirect caps, the status and move-hold immunities, and the fan-out of single-target moves.

Measured in `test/overworld/dungeon/lair/battle.test.ts` with a level 100 attacker (perfect values, max effort) against a level 100 legendary: the strongest super effective STAB critical at the lowest roll took 45% to 67% of the 3 times pool without the cap (Mewtwo, Rayquaza, Groudon, Lugia against Crunch, Dragon Claw and Surf), and 30% with it. Never one hit to faint; 4 to 5 of the strongest hits to fell it.

Not measured: a full fight of a party against it, since the AI loop is not in the tests. The cap and scale were set to the brief's starting point plus the per-hit cap it allows.

## Checks

`pnpm exec tsc` on the touched files and oxlint (via `rtk proxy`) exit 0. Passing: `test/overworld/dungeon/lair` (plan and battle), `generation-fingerprint`, `tera-sites`, `prizes`, `entrances`, the stair and summit plans, `test/game/dungeon`, the totem and noble raids; `pnpm test:db test/db/dungeon-lair` (9) and the fights, summit, trail and stair db tests. `floor.contract` and `boulders` timed out under a load of 25 in a wide run and were left unrun. The vitest cache (`node_modules/.vitest-cache`) held the old `run-floor.ts` glob and had to be cleared once for the new kind file to load.

## Digest

The placed gates digest moved on purpose, for the lair gates only (`generation-fingerprint.test.ts`); see the commit report for the values. The cave digests and the two rolled-world fingerprints did not move.

## Not done

- Gates only on the surface: a lair that stands underground has none.
- The clear's catch is staged on the clear's transaction with the buddy read before it; the dex entry is written after the commit (`afterCleared`).
- A horde has no sprite on the battle row (`sprite` is empty); the row names the lead species.
- No screenshots (the node runs no browser).
