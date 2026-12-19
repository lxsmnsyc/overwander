import { describe, expect, it } from 'vitest';
import { setupChooseMoveAI } from '../../../src/battle/ai/choose-move';
import setupIdleAI from '../../../src/battle/ai/idle';
import { ORDER_PACE } from '../../../src/battle/ai/skill';
import { getTrainer } from '../../../src/battle/ai/trainer';
import { Moves } from '../../../src/data/ids/moves';
import { type BattleHarness, createBattle, createUnit, pinRandom } from '../harness';

function createPaceBattle(): BattleHarness {
  const harness = createBattle();
  setupChooseMoveAI(harness.battle);
  setupIdleAI(harness.battle);
  pinRandom(harness.battle, 0.99);
  return harness;
}

describe('the trainer’s pace', () => {
  it('orders one unit per pace, not all at once', () => {
    const { battle, teamA, teamB } = createPaceBattle();
    const units = [createUnit(battle, teamA), createUnit(battle, teamA), createUnit(battle, teamA)];
    createUnit(battle, teamB);

    for (const unit of units) {
      unit.addMove(Moves.Tackle);
    }

    const trainer = getTrainer(battle, teamA);
    // The idle AI hands over only the units still free to act
    const command = (now: number): void => {
      trainer.command(
        units.filter((unit) => unit.casting == null),
        now,
      );
    };

    // The first goes out at once
    command(0);
    expect(units.filter((unit) => unit.casting != null)).toHaveLength(1);

    // Nothing more until the pace has passed
    command(ORDER_PACE - 1);
    expect(units.filter((unit) => unit.casting != null)).toHaveLength(1);

    command(ORDER_PACE);
    expect(units.filter((unit) => unit.casting != null)).toHaveLength(2);

    command(ORDER_PACE * 2 - 1);
    expect(units.filter((unit) => unit.casting != null)).toHaveLength(2);

    command(ORDER_PACE * 2);
    expect(units.filter((unit) => unit.casting != null)).toHaveLength(3);
  });

  it('gives the most valuable order first', () => {
    const { battle, teamA, teamB } = createPaceBattle();
    const weak = createUnit(battle, teamA);
    const strong = createUnit(battle, teamA);
    const foe = createUnit(battle, teamB);
    weak.addMove(Moves.Splash);
    strong.addMove(Moves.Tackle);
    foe.setHealth(10);

    getTrainer(battle, teamA).command([weak, strong], 0);

    expect(strong.casting?.move).toBe(Moves.Tackle);
    expect(weak.casting).toBeUndefined();
  });

  it('does not delay a lone unit’s first order', () => {
    const { battle, teamA, teamB } = createPaceBattle();
    const unit = createUnit(battle, teamA);
    createUnit(battle, teamB);
    unit.addMove(Moves.Tackle);

    getTrainer(battle, teamA).command([unit], 0);

    expect(unit.casting?.move).toBe(Moves.Tackle);
  });

  it('spaces orders on the battle clock', () => {
    const { battle, teamA, teamB } = createPaceBattle();
    const first = createUnit(battle, teamA);
    const second = createUnit(battle, teamA);
    createUnit(battle, teamB);
    first.addMove(Moves.Tackle);
    second.addMove(Moves.Tackle);

    first.enter();
    second.enter();
    battle.tick(16);

    expect([first, second].filter((unit) => unit.casting != null)).toHaveLength(1);

    battle.tick(ORDER_PACE);

    expect(first.casting).toBeDefined();
    expect(second.casting).toBeDefined();
  });
});
