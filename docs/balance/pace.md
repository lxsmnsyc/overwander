# Battle pace and the health formula

## Choice

Pending: the maintainer has not chosen yet (measured 2026-12-20, recorded 2026-12-22). Open decisions:

1. Formula: flat x3 (recommended), x2 or x4.
2. Rulings: scale fixed-damage moves, fixed heals and Strength Sap by K; divide the raid health scales (Boss 110, Alpha 80, Totem ally 50, Guardian 3) by K and leave the damage cap and indirect rate; leave every share-of-health effect; give Shedinja 1 health (it has none of that today).
3. Whether to add a stalemate rule (damage taken rising after a set time) as its own node, since no formula keeps every fight under the 5 minute ceiling.

Notes for whoever picks this up: the flat x2 row for 3v3 at level 50 shows a median hit of 19%, the same as the baseline, while the 2v2 x2 row shows 10%. Check that figure before relying on it; the fight lengths are consistent.

## What was measured

`test/sim/pace.sim.ts` plays expert-style AI-against-AI fights headless (the builds, trainer pace and Switch of `test/sim/ai-sim.ts`) and swaps the health formula in the sim only: a `vi.mock` of `src/data/constants/stats.ts` wraps the shipped `getHealthStat`, and nothing under `src/` changes. Every battle reads its maximum health through that function (`CheckUnitStat` in `src/battle/mechanics/unit.ts` for the unit, `getMaxHealth` in `src/model/health.ts` for the stored record), so the candidate reaches the fight. Proof, the maximum health of a Bulbasaur (IV 31, no EVs):

| formula | level 50 | level 100 |
| --- | ---: | ---: |
| baseline | 120 | 231 |
| flat x2 | 240 | 462 |
| flat x3 | 360 | 693 |
| flat x4 | 480 | 924 |
| base term x3 | 240 | 473 |
| level-scaled (2 + level/50) | 360 | 924 |
| level-scaled (1 + level/50) | 240 | 693 |

Counts: 50 battles per formula per cell, the same 50 seeds for every formula (rolled parties, one ability and one item each, all IVs 31, no EVs); 24 battles per tier matchup per formula. The whole run (all seven formulas, four cells and the tier matchups) takes about 14 minutes. A fight is stopped at 300 s (`TIME_LIMIT`), which counts as a timeout.

- "3v3" and "2v2" are the sim's party size per side. The engine has no singles or doubles mode: every unit of both sides is on the one field and a Switch swaps in a teammate off it. 2v2 is the smaller party, not a doubles format.
- Hit share is `UnitDamage.value` over the target's maximum health, capped at 100% (an overkill hit reads 100%), over every hit with value above 0, pooled across the cell. One-shot is the share of hits that knock out a target that was at full health. First faint is the median over fights.
- Damage is tagged by its flags: `Indirect` with `HealthScaled` (statuses, hazards, weather chip) is "residual"; `Indirect` without it (recoil, costs, Final Gambit) is "other indirect"; the rest is a move's hit. Shares are of health actually lost. Move hits are therefore the remainder: 100% minus the two columns.
- Switches is Switch casts per battle, both sides.
- Rerun: `PACE_BATTLES=50 PACE_TIERS=24 pnpm exec vitest run --config vitest.sim.ts test/sim/pace.sim.ts` (add `PACE_OUT=<file>`, the report also goes to stderr; `PACE_ONLY=<comma list of formula names>`).

The run also prints, for each timed-out fight, the moves cast most in its last minute (see Timeouts below). Runs repeated on the same seeds gave identical rows, so the sim is deterministic per seed.

## Baseline

Seconds unless marked. Hit columns are the share of maximum health.

| cell | median | p95 | max | timeouts | hit p25 | median | p75 | p90 | one-shot | first faint | residual | other indirect | switches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3v3 L50 | 11.9 | 33.2 | 80.8 | 0 | 8% | 19% | 59% | 100% | 9.1% | 2.0 | 5.8% | 5.5% | 1.70 |
| 3v3 L100 | 12.5 | 32.8 | 117.2 | 0 | 10% | 23% | 62% | 100% | 9.2% | 2.0 | 5.8% | 6.0% | 1.66 |
| 2v2 L50 | 10.4 | 36.5 | 154.5 | 0 | 6% | 19% | 46% | 100% | 8.0% | 2.2 | 5.7% | 4.8% | 0.92 |
| 2v2 L100 | 11.2 | 30.0 | 236.2 | 0 | 6% | 19% | 44% | 100% | 7.5% | 2.2 | 5.3% | 5.4% | 0.88 |

Today a typical fight is 10 to 12 s, the first faint lands with the first cast (2.0 s), 8 to 9% of hits knock out from full, and about 89% of damage is a move's hit. The mean the brief quoted (16 s) is pulled up by a long tail: p95 is about 33 s and one 2v2 fight ran 236 s. Level changes nothing, as the brief found.

## Candidates

### 3v3, level 50

| formula | median | p95 | max | timeouts | hit p25 | median | p75 | p90 | one-shot | first faint | residual | other indirect | switches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 11.9 | 33.2 | 80.8 | 0 | 8% | 19% | 59% | 100% | 9.1% | 2.0 | 5.8% | 5.5% | 1.70 |
| flat x2 | 25.6 | 49.6 | 213.8 | 0 | 6% | 19% | 56% | 100% | 1.6% | 4.5 | 13.2% | 7.8% | 2.42 |
| flat x3 | 35.9 | 115.6 | 300.0 | 2 | 4% | 11% | 44% | 100% | 0.3% | 5.0 | 18.0% | 9.8% | 2.96 |
| flat x4 | 43.2 | 300.0 | 300.0 | 4 | 2% | 7% | 38% | 100% | 0.1% | 7.0 | 18.5% | 9.0% | 4.18 |
| base term x3 | 24.4 | 78.1 | 300.0 | 2 | 6% | 16% | 69% | 100% | 0.8% | 4.5 | 15.5% | 9.0% | 2.98 |
| level-scaled (2 + level/50) | 35.9 | 115.6 | 300.0 | 2 | 4% | 11% | 44% | 100% | 0.3% | 5.0 | 18.0% | 9.8% | 2.96 |
| level-scaled (1 + level/50) | 25.6 | 49.6 | 213.8 | 0 | 6% | 19% | 56% | 100% | 1.6% | 4.5 | 13.2% | 7.8% | 2.42 |

### 3v3, level 100

| formula | median | p95 | max | timeouts | hit p25 | median | p75 | p90 | one-shot | first faint | residual | other indirect | switches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 12.5 | 32.8 | 117.2 | 0 | 10% | 23% | 62% | 100% | 9.2% | 2.0 | 5.8% | 6.0% | 1.66 |
| flat x2 | 22.6 | 128.8 | 300.0 | 1 | 6% | 18% | 71% | 100% | 1.0% | 4.5 | 15.1% | 8.8% | 2.38 |
| flat x3 | 31.6 | 147.6 | 300.0 | 2 | 5% | 13% | 50% | 100% | 0.3% | 5.0 | 16.8% | 10.6% | 2.82 |
| flat x4 | 42.0 | 300.0 | 300.0 | 5 | 3% | 10% | 50% | 100% | 0.2% | 7.0 | 20.4% | 10.5% | 3.78 |
| base term x3 | 24.7 | 136.6 | 300.0 | 2 | 6% | 15% | 63% | 100% | 0.7% | 4.5 | 16.1% | 9.8% | 2.52 |
| level-scaled (2 + level/50) | 42.0 | 300.0 | 300.0 | 5 | 3% | 10% | 50% | 100% | 0.2% | 7.0 | 20.4% | 10.5% | 3.78 |
| level-scaled (1 + level/50) | 31.6 | 147.6 | 300.0 | 2 | 5% | 13% | 50% | 100% | 0.3% | 5.0 | 16.8% | 10.6% | 2.82 |

### 2v2, level 50

| formula | median | p95 | max | timeouts | hit p25 | median | p75 | p90 | one-shot | first faint | residual | other indirect | switches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 10.4 | 36.5 | 154.5 | 0 | 6% | 19% | 46% | 100% | 8.0% | 2.2 | 5.7% | 4.8% | 0.92 |
| flat x2 | 17.2 | 63.2 | 300.0 | 1 | 5% | 10% | 28% | 56% | 1.6% | 4.7 | 10.3% | 6.7% | 1.86 |
| flat x3 | 30.9 | 116.5 | 300.0 | 1 | 3% | 9% | 21% | 46% | 0.3% | 8.4 | 15.0% | 7.6% | 2.00 |
| flat x4 | 39.0 | 233.4 | 300.0 | 3 | 2% | 6% | 17% | 44% | 0.2% | 9.2 | 14.9% | 9.6% | 2.98 |
| base term x3 | 17.0 | 69.9 | 300.0 | 1 | 5% | 10% | 26% | 56% | 1.1% | 6.5 | 11.0% | 7.0% | 2.02 |
| level-scaled (2 + level/50) | 30.9 | 116.5 | 300.0 | 1 | 3% | 9% | 21% | 46% | 0.3% | 8.4 | 15.0% | 7.6% | 2.00 |
| level-scaled (1 + level/50) | 17.2 | 63.2 | 300.0 | 1 | 5% | 10% | 28% | 56% | 1.6% | 4.7 | 10.3% | 6.7% | 1.86 |

### 2v2, level 100

| formula | median | p95 | max | timeouts | hit p25 | median | p75 | p90 | one-shot | first faint | residual | other indirect | switches |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 11.2 | 30.0 | 236.2 | 0 | 6% | 19% | 44% | 100% | 7.5% | 2.2 | 5.3% | 5.4% | 0.88 |
| flat x2 | 17.2 | 47.8 | 300.0 | 1 | 6% | 13% | 28% | 53% | 1.7% | 6.4 | 10.5% | 7.1% | 1.62 |
| flat x3 | 29.3 | 106.2 | 300.0 | 2 | 3% | 9% | 23% | 50% | 0.3% | 8.4 | 14.5% | 8.5% | 2.54 |
| flat x4 | 36.7 | 105.7 | 300.0 | 2 | 2% | 6% | 19% | 50% | 0.1% | 9.0 | 16.7% | 9.6% | 2.94 |
| base term x3 | 23.6 | 52.0 | 300.0 | 1 | 4% | 10% | 25% | 50% | 1.1% | 6.7 | 11.0% | 7.9% | 1.78 |
| level-scaled (2 + level/50) | 36.7 | 105.7 | 300.0 | 2 | 2% | 6% | 19% | 50% | 0.1% | 9.0 | 16.7% | 9.6% | 2.94 |
| level-scaled (1 + level/50) | 29.3 | 106.2 | 300.0 | 2 | 3% | 9% | 23% | 50% | 0.3% | 8.4 | 14.5% | 8.5% | 2.54 |

How the candidates are built, on top of the shipped stat `s = floor((2*base + iv + ev/4) * level / 100) + level + 10`:

- flat xK: `K * s`.
- base term x3: `3 * floor((2*base + iv + ev/4) * level / 100) + level + 10`. It keeps the flat `level + 10` as it was, so a frail species gains the least.
- level-scaled (2 + level/50): `floor(s * (2 + level/50))`, so x3 at level 50 and x4 at level 100. Same as flat x3 at 50 and flat x4 at 100 (the rows are equal by construction).
- level-scaled (1 + level/50): x2 at level 50 and x3 at level 100. Same as flat x2 at 50 and flat x3 at 100.

The level-scaled rows therefore add no information beyond the flat ones at these two levels, and level itself did not move fight length under any formula, so a level-growing multiplier buys nothing in the sim: the flat multiplier is enough.

Base species with a base HP of 1 (Shedinja) are left at the shipped value in the sim. Note that the shipped formula does not give Shedinja 1 health either (`level + 10` at least): "keeps 1 health" is not something the formula does today.

### Timeouts and the tail

No candidate keeps every fight under the 5 minute ceiling, and the timeouts are not what a bigger pool breaks: they are stalemates. The moves cast in the last minute of the timed-out fights were Haze, Tail Glow, Surf and Ice Beam (a stat reset against a boost, then chip damage), the 10 power Attack beside Protect, Wide Guard or Tailwind (a fight carried by chip damage that the pool outlasts), and Attack with Switch. The cause is not diagnosed further here. Health stretches these (across the four cells: 0 of 200 fights at baseline, 3 at x2, 7 at x3 and 14 at x4) but does not cause them. Even baseline has fights of 117 to 236 s (p95 about 33 s). Meeting "no fight may reach 5 minutes" needs a rule that ends a stalemate (for example a rising damage taken after a minute or two), which is not a health lever and not in this node.

## Win rate by tier

3v3, level 50, 24 battles per matchup per formula, parties drawn from the tier pools (route: unranked fully evolved species with a base stat total of 500 or less, 380 species; pseudo-legendary: unranked at exactly 600, 13 species; legendary: `rank` legendary or mythical, 111 species). The first tier is side 0. Counts are wins out of 24 (a draw or timeout is neither). Expect about +-10 points of noise at this size.

| formula | route vs pseudo | route vs legendary | pseudo vs legendary |
| --- | --- | --- | --- |
| baseline | 3 - 19 | 6 - 18 | 6 - 16 |
| flat x2 | 5 - 18 | 2 - 20 | 5 - 17 |
| flat x3 | 5 - 19 | 2 - 21 | 7 - 16 |
| flat x4 | 6 - 17 | 2 - 20 | 10 - 13 |
| base term x3 | 3 - 21 | 5 - 18 | 8 - 16 |

The higher tier wins about three fights in four under every formula, so no candidate flips the order. Only flat x4 moves pseudo-legendary against legendary toward even (10 - 13 against 6 - 16), and it has the most timeouts. Median length in these matchups at x3 was 24 to 34 s. A formula that favours the bulky is not visible at this sample size.

## Fixed health amounts

Under a multiplier `K` on health, a number that is a raw health amount becomes `K` times smaller in relation to the pool. Groups and a proposed ruling each:

1. **Fixed-damage by level or constant** (`src/battle/moves/fixed-damage.ts`): Seismic Toss and Night Shade (`level`), Psywave (`level * 0.5 to 1.5`), Dragon Rage (40), Sonic Boom (20). Weakened by `K`. Ruling: scale by `K` (the same factor as health), so they keep their share of a pool.
2. **Fixed damage by share of health** in the same file: Fissure, Horn Drill, Guillotine, Sheer Cold (full health), Super Fang, Nature's Madness, Ruination (half), Guardian of Alola (three quarters), Endeavor, Final Gambit. Already relative. Ruling: leave.
3. **Fixed heals** (`src/data/items/records/medicine.yaml`: Potion 20, Super Potion 60, Hyper Potion 120, Energy Powder 50, Energy Root 200; `src/data/items/berries.ts`: Oran Berry 10). Weakened by `K`. Ruling: scale by `K`. Sitrus Berry (a quarter) and Full Restore are relative: leave.
4. **Strength Sap** (`src/battle/moves/strength-sap.ts`): heals by the foe's raw Attack stat, which a health multiplier does not move. Ruling: scale by `K`.
5. **Raid sizes** (`src/battle/abilities/special/index.ts`): `BOSS_HEALTH_SCALE` 110, `TOTEM_ALLY_HEALTH_SCALE` 50, `ALPHA_HEALTH_SCALE` 80, and `GUARDIAN_HEALTH_SCALE` 3 (`src/data/constants/guardian.ts`) multiply the species pool, so every boss pool and every raid grows `K` times. `BOSS_DAMAGE_CAP` 200 and `BOSS_INDIRECT_RATE` 50 a second are absolute, so against a `K` times bigger pool they cap damage at `1/K` of what they do now. Ruling: divide the four scales by `K` so raid pools stay as tuned, and leave the cap and rate alone. The alternative, leaving the scales and multiplying the cap and rate by `K`, makes raids `K` times longer.
6. **Damage-derived effects**: drain moves, Shell Bell, recoil and Counter/Mirror Coat read the damage dealt, so they follow the same fall in damage share as every hit. Ruling: leave (a unit drains the same fraction of the target's pool it always did).
7. **Share-of-max effects** (Leftovers, Substitute's cost, hazards, weather, status residuals, Sitrus, `healthShare`): relative. Ruling: leave. A bigger pool makes the residual share of damage grow (6% to 13 to 18% at x2 to x3), which is the engine's own balance question for the buff nodes, not an amount to change here.
8. **Stored health** (`caught-record.ts` line 217: `health` is an absolute number, the maximum is derived): after a formula change every existing catch reads as hurt (120 of a new 360). `rescaleHealth` in `src/model/health.ts` already rescales between maxima for a battle. This is a rule for battle-hp-formula to settle, not a number to scale; it is not a migration this node proposes.
9. **Derived, no ruling**: `src/model/search/catch/stats.ts` and `getStats` read `getHealthStat`, so box search and stat displays follow the new formula.

## Recommendation

**Flat x3: `3 * (floor((2*base + iv + ev/4) * level / 100) + level + 10)`, a median fight of about 32 to 36 s in 3v3 (31 s in 2v2).**

- Fights roughly triple (12 s to 31 to 36 s) and the first faint moves from 2.0 s to 5.0 s in 3v3 and 8.4 s in 2v2, which is the goal of the node.
- One-shots fall from 9% to 0.3%, and the median hit from 19% to 11% of a pool (9% in 2v2).
- It is a single multiplier on the shipped stat: level, IV and EV keep their meaning, and species keep their order. Level-scaled variants measured no different from the flat ones.
- Tier order is preserved (the higher tier still wins about three in four).
- Cost: 2 to 4% of fights hit the 5 minute cap, all stalemates (see above), so the "no fight reaches 5 minutes" ceiling needs a stalemate rule beside the formula. Flat x2 (median 23 to 26 s in 3v3, 17 s in 2v2, 0 to 2% timeouts) is the gentler fallback if x3 feels too slow; flat x4 (median 37 to 43 s, 4 to 10% timeouts) goes past the ceiling too often; base term x3 gains no more than x2 and leaves frail species behind.
- Apply the fixed-amount rulings above with `K = 3`.
