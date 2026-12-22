# Log: battle-pace

- Branch `spike/battle-pace` from main. Nothing under `src/` changed.
- Health reaches the battle through `getHealthStat` only (`CheckUnitStat` in `src/battle/mechanics/unit.ts`; `getMaxHealth` in `src/model/health.ts` for the record; `fieldTeams` rescales stored health to the unit's maximum). A `vi.mock` of `src/data/constants/stats` wraps it. Proof printed per run (Bulbasaur max HP per formula).
- The engine has no singles or doubles mode (one field, all units out, Switch swaps a teammate in), so 3v3 and 2v2 are party sizes of `ai-sim.ts`.
- `UnitDamage` is an attack-priority event: first draft used `EventPriority` numbers (Pre 0 = Prepare, Post 2 = Exact), which typecheck caught. Switched to `AttackPriority.Prepare` and `Post`, reran: identical rows.
- Damage tag: `Indirect` flag off = a move hit; `Indirect | HealthScaled` (burn, poison, seeds, hazards, weather) = residual; `Indirect` alone (recoil, Final Gambit) = other indirect.
- Runs: 50 battles per cell per formula and 24 per tier matchup, about 14 minutes for seven formulas. Timeouts in stalemate fights printed with their last-minute move counts.
- Level-scaled candidates equal flat ones at the two sampled levels (2 + level/50 gives x3 and x4; 1 + level/50 gives x2 and x3), so the sim shows no gain from level-growing health.
- Probe file `probe.sim.ts.txt` deleted: `pace.sim.ts` replaces it.
- Found along the way: stored `health` is absolute (`caught-record.ts` 217); boss scales (110, 80, 50, 3) multiply the pool and `BOSS_DAMAGE_CAP` 200 / `BOSS_INDIRECT_RATE` 50 are absolute; the shipped formula does not give Shedinja 1 health.


2026-12-22, orchestrator: spike landed on main. The gate is open: the maintainer has not chosen the formula, the rulings or the stalemate node. The questions are in `docs/balance/pace.md`, Choice. Set this node done and fill Choice once they answer; battle-hp-formula waits on it.
