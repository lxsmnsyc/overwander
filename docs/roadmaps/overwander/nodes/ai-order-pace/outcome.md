# Outcome: ai-order-pace

## Built

- `ORDER_PACE = 250` and `TrainerSkill.pace` in `src/battle/ai/skill.ts`; every skill (`TOP_SKILL`, `GYM_SKILL`, `BASIC_SKILL`) reads the constant.
- `Trainer` in `src/battle/ai/trainer.ts` keeps `lastOrder` (starts at `-Infinity`, so a first order is never delayed).
- How `Trainer.command(units, now)` behaves now (the next node, ai-switch, relies on this):
  - If `now - lastOrder < skill.pace` it returns and orders nothing.
  - Otherwise it applies `think` per unit as before, asks `order()` for each waiting unit, and casts only the highest scoring order (one unit), then sets `lastOrder = now`. The old `while` loop is gone.
  - Units that got no order (held for a cooldown, on guard) stay free, and `idle.ts` passes them again on the next tick. Units not ordered this call re-plan around the cast already on show.
  - `command` expects only free (idle) units, as `idle.ts` already passes. A unit already casting in the list can be picked again.
  - `order(unit, now)` is unchanged and does not touch the pace, so a Switch order from `order()` goes through `command` and takes the pace like any move.
- Tests: `test/battle/ai/pace.test.ts` (new, 4 tests), `trainer.test.ts` (the two-unit test now takes two calls 250 ms apart). `docs/engine/ai.md` and a comment in `idle.ts` describe the one-at-a-time rule.

## Deviations

- Edited `docs/engine/ai.md`, `src/battle/ai/idle.ts` (one comment) and `test/battle/ai/trainer.test.ts`, which are outside the owned paths, as the task directed or because the old test asserted both orders in one call.

## Stubs left

- None.

## Gotchas

- The pace is one value per trainer, shared by all its units, measured on the idle AI's clock (`clock` in idle.ts).
- Snapshots changed: `test/battle/ai/__snapshots__/openings.test.ts.snap`, `kanto classics` and `walls against sweepers`. Both list the opening casts in order; they now come one per 250 ms instead of in one tick, so the order shifts and later casts plan around earlier ones.
- `pnpm test` has two failures unrelated to this node, reproduced alone: `test/components/gold-text.test.ts` (plain text-gold in `src/components/overworld/dungeon/Transition.tsx`) and `test/overworld/dungeon/victory-road/floors.test.ts` (no puzzle rooms drawn).

## Proposed learnings

- None.

## Verification

- `pnpm exec vitest run test/battle/ai`: 14 files, 1952 tests pass (snapshots updated with `-u`, the two above).
- `pnpm typecheck` passes; oxlint on touched files exits 0; oxfmt run.
- `pnpm test`: 374 of 376 files pass, the two failures above.
- `pnpm ai:sim` (SIM_BATTLES=60 SIM_LEVEL=50 SIM_SIZE=3): average length 16.2s, 0 timed out, 2 drawn (baseline 15.9s, 0, 1).

## Size

- Estimated S, actual S.
- Risk estimated medium, measured low: sim length barely moved.
