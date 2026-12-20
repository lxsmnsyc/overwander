import { describe, expect, it } from 'vitest';
import { MoveTargetType } from '../../../src/battle/events';
import { Stats, StatsKind } from '../../../src/data/constants/stats';
import type Unit from '../../../src/battle/unit';
import { Moves } from '../../../src/data/ids/moves';
import { createBattle, createUnit, pinRandom } from '../harness';

function unitTarget(unit: Unit): { readonly type: MoveTargetType.Unit; readonly unit: Unit } {
  return { type: MoveTargetType.Unit, unit } as const;
}

describe('Attack has no cooldown', () => {
  it('is castable again as soon as its cast ends, at any Speed', () => {
    for (const speed of [1, 100, 1000]) {
      const { battle, teamA, teamB } = createBattle();
      pinRandom(battle, 0.99);
      const unit = createUnit(battle, teamA);
      const enemy = createUnit(battle, teamB);
      const target = unitTarget(enemy);

      unit.setStat(StatsKind.Base, Stats.Speed, speed);
      unit.cast(Moves.Attack, target);
      expect(unit.casting?.move).toBe(Moves.Attack);

      // The cast is a second or two long, and the swing lands after it
      battle.tick(5000);

      expect(unit.casting).toBeUndefined();
      expect(unit.moves[Moves.Attack]?.cooldown).toBeUndefined();
      expect(unit.checkCanCast(Moves.Attack, target)).toBe(true);
    }
  });

  it('leaves the cooldowns of real moves alone', () => {
    const { battle, teamA, teamB } = createBattle();
    pinRandom(battle, 0.99);
    const unit = createUnit(battle, teamA);
    const enemy = createUnit(battle, teamB);
    const target = unitTarget(enemy);

    unit.addMove(Moves.Tackle);
    unit.cast(Moves.Tackle, target);
    battle.tick(2000);

    expect(unit.moves[Moves.Tackle]?.cooldown).toBeDefined();
    expect(unit.checkCanCast(Moves.Tackle, target)).toBe(false);
    expect(unit.checkCanCast(Moves.Attack, target)).toBe(true);
  });
});
