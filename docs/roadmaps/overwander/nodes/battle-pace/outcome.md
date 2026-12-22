# Outcome: battle-pace

## Built

- `test/sim/pace.sim.ts`: plays AI-against-AI fights under seven health formulas (baseline, flat x2, x3, x4, base term x3, level-scaled 2 + level/50 and 1 + level/50) by mocking `src/data/constants/stats` in the sim only. Reports fight length, hit share, one-shots, first faint, residual share, switches, timeouts with their last-minute moves, and win rate by tier. Run: `pnpm exec vitest run --config vitest.sim.ts test/sim/pace.sim.ts` (env `PACE_BATTLES`, `PACE_TIERS`, `PACE_ONLY`, `PACE_OUT`).
- `docs/balance/pace.md`: baseline, every candidate, tier win rates, the fixed-amount list with a ruling per group, and the recommendation. Its "Choice" section is empty for the maintainer.
- Nothing under `src/` changed.

## Result

- result: met (the measurement and the document), the maintainer's gate is open.
- numbers (3v3, level 50, median fight / p95 / first faint / one-shot): baseline 11.9 s / 33 s / 2.0 s / 9.1%; flat x2 25.6 / 50 / 4.5 / 1.6%; flat x3 35.9 / 116 / 5.0 / 0.3%; flat x4 43.2 / 300 / 7.0 / 0.1%; base term x3 24.4 / 78 / 4.5 / 0.8%.
- recommendation: flat x3, `3 * shipped stat`, about 32 to 36 s median in 3v3 and 31 s in 2v2; flat x2 as the gentler fallback.
- reproduce: this branch, 50 battles per cell, seeds `pace-0` to `pace-49`, tiers `tier-<first>-<second>-0` to `-23`.

## Deviations

- None from the brief. "Singles" and "doubles" are read as party sizes 3 and 2 because the engine has no doubles mode.

## Stubs left

- None.

## Gotchas

- No candidate keeps every fight under 5 minutes: 3 to 14 of 200 fights (x2 to x4) time out, all stalemates (Haze against Tail Glow, Protect, chip damage by Attack). Baseline has none but its tail runs to 236 s. Meeting the ceiling needs a stalemate rule outside the health stat.
- Stored `health` on a catch is an absolute number: a formula change makes every existing catch read as hurt unless it is rescaled (`rescaleHealth` exists).
- Boss, Alpha, Totem ally and Guardian scales multiply the pool, and `BOSS_DAMAGE_CAP` and `BOSS_INDIRECT_RATE` are absolute: divide the scales by the multiplier to keep raids as tuned.
- Fixed-damage by level or constant, fixed heals (Potions, Energy Powder and Root, Oran Berry) and Strength Sap weaken by the multiplier and should scale with it. The full list is in `docs/balance/pace.md`.
- The shipped formula does not give Shedinja 1 health; the sim leaves a base of 1 at the shipped value.
- `UnitDamage` listeners take `AttackPriority`, not `EventPriority`.

## Proposed learnings

- None.

## Verification

- `pnpm typecheck`: exit 0.
- `rtk proxy pnpm exec oxlint test/sim/pace.sim.ts`: exit 0; `pnpm exec oxfmt test/sim/pace.sim.ts` run.
- Sim run to the end with the numbers in `docs/balance/pace.md` (about 14 minutes). No suite run: no `src/` change.

## Size

- Estimated M, actual M.
- Risk estimated low, measured low.
