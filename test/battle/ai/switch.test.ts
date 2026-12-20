import { describe, expect, it } from 'vitest';
import { chooseMove, setupChooseMoveAI } from '../../../src/battle/ai/choose-move';
import { SWITCH_GRACE } from '../../../src/battle/ai/switch';
import { MoveTargetType } from '../../../src/battle/events';
import type Unit from '../../../src/battle/unit';
import { Types } from '../../../src/data/constants/types';
import { Moves } from '../../../src/data/ids/moves';
import { type BattleHarness, createBattle, createUnit, pinRandom } from '../harness';

function unitTarget(unit: Unit): { readonly type: MoveTargetType.Unit; readonly unit: Unit } {
  return { type: MoveTargetType.Unit, unit } as const;
}

/** A grass unit on a side with a water bench, facing a foe that has shown Ember */
function createFacing(): BattleHarness & { unit: Unit; bench: Unit; foe: Unit } {
  const harness = createBattle();

  setupChooseMoveAI(harness.battle);
  pinRandom(harness.battle, 0.99);

  const unit = createUnit(harness.battle, harness.teamA, [Types.Grass]);
  const bench = createUnit(harness.battle, harness.teamA, [Types.Water]);
  const foe = createUnit(harness.battle, harness.teamB, [Types.Fire]);

  unit.addMove(Moves.Tackle);
  foe.addMove(Moves.Ember);

  // The foe shows Ember, which is what the AI may read of it
  foe.cast(Moves.Ember, unitTarget(unit));
  foe.stopCast();

  return { ...harness, unit, bench, foe };
}

describe('Switch in the AI', () => {
  it('switches a unit whose foe hits it hard when the bench resists', () => {
    const { battle, unit } = createFacing();

    expect(chooseMove(battle, unit)?.move).toBe(Moves.Switch);
  });

  it('does not switch a unit with a ready knockout', () => {
    const { battle, unit, foe } = createFacing();

    foe.setHealth(1);

    expect(chooseMove(battle, unit)?.move).toBe(Moves.Tackle);
  });

  it('does not switch a unit that has built itself up', () => {
    const { battle, unit } = createFacing();

    unit.addStage(1, 2, { type: 0 });

    expect(chooseMove(battle, unit)?.move).not.toBe(Moves.Switch);
  });

  it('never scores a lone unit above Attack', () => {
    const { battle, teamA, teamB } = createBattle();

    setupChooseMoveAI(battle);
    const lone = createUnit(battle, teamA);

    createUnit(battle, teamB);

    expect(chooseMove(battle, lone)?.move).toBe(Moves.Attack);
  });

  it('keeps Switch below Attack when nothing is wrong', () => {
    const { battle, teamA, teamB } = createBattle();

    setupChooseMoveAI(battle);
    const unit = createUnit(battle, teamA);

    createUnit(battle, teamA);
    createUnit(battle, teamB);

    expect(chooseMove(battle, unit)?.move).toBe(Moves.Attack);
  });

  it('leaves a pair that just swapped alone until the grace has passed', () => {
    const { battle, unit, bench } = createFacing();

    unit.forceSwitch(bench);
    battle.tick(1500);

    // Both ends are out of the question, whichever way round
    expect(chooseMove(battle, unit)?.move).not.toBe(Moves.Switch);
    expect(chooseMove(battle, bench)?.move).not.toBe(Moves.Switch);

    battle.tick(SWITCH_GRACE);

    expect(chooseMove(battle, unit)?.move).toBe(Moves.Switch);
  });
});
