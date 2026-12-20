import { describe, expect, it } from 'vitest';
import type Battle from '../../../src/battle/battle';
import { BattleEvents, EffectType, MoveTargetType } from '../../../src/battle/events';
import type Unit from '../../../src/battle/unit';
import { Moves } from '../../../src/data/ids/moves';
import { Statuses } from '../../../src/data/ids/status';
import { getMoveData } from '../../../src/data/moves';
import { getCastTime } from '../../../src/battle/mechanics/move/timing';
import { MOVE_DELAY } from '../../../src/battle/mechanics/move';
import { unitTarget } from '../../../src/battle/unit-checks';
import { createBattle, createUnit, pinRandom } from '../harness';

const NONE_TARGET = { type: MoveTargetType.None } as const;

function recordSwitches(battle: Battle): { source: Unit; target: Unit }[] {
  const switches: { source: Unit; target: Unit }[] = [];

  battle.on(BattleEvents.UnitSwitch, 2, (event) => {
    switches.push({ source: event.source, target: event.target });
  });
  return switches;
}

describe('Switch', () => {
  it('is known by every fielded unit, without costing a slot', () => {
    const { battle, teamA } = createBattle();
    const unit = createUnit(battle, teamA);

    expect(unit.moves[Moves.Switch]).toBeDefined();
    expect(unit.moves[Moves.Attack]).toBeDefined();

    // A full set of real moves is still full of real moves, with room for none
    const slots = [Moves.Tackle, Moves.Growl, Moves.Ember, Moves.Surf, Moves.Cut];

    for (const move of slots) {
      unit.addMove(move);
    }

    let known = 0;

    for (const move of slots) {
      if (unit.moves[move] != null && !unit.moves[move].disabled) {
        known += 1;
      }
    }
    expect(known).toBe(4);
    expect(unit.moves[Moves.Switch]?.disabled).toBe(false);
  });

  it('goes out at priority +4, a 40 frame wind-up', () => {
    const data = getMoveData(Moves.Switch);

    expect(data.priority).toBe(4);
    expect(getCastTime(4)).toBeCloseTo((40 * 1000) / 60);
  });

  it('has no cooldown', () => {
    const { battle, teamA } = createBattle();
    const unit = createUnit(battle, teamA);
    const bench = createUnit(battle, teamA);

    unit.cast(Moves.Switch, NONE_TARGET);
    battle.tick(3000);

    expect(bench.alive).toBe(true);
    expect(unit.moves[Moves.Switch]?.cooldown).toBeUndefined();
  });

  it('swaps with the teammate the strongest-pick chooses', () => {
    const { battle, teamA } = createBattle();
    const active = createUnit(battle, teamA);
    const strong = createUnit(battle, teamA);
    const weak = createUnit(battle, teamA);

    weak.setHealth(20);

    const switches = recordSwitches(battle);

    active.triggerMoveEffect(Moves.Switch, NONE_TARGET, 0);

    expect(switches).toHaveLength(1);
    expect(switches[0].source).toBe(active);
    expect(switches[0].target).toBe(strong);
  });

  it('swaps once the cast has run its course', () => {
    const { battle, teamA } = createBattle();
    const active = createUnit(battle, teamA);

    createUnit(battle, teamA);

    const switches = recordSwitches(battle);

    active.cast(Moves.Switch, NONE_TARGET);
    battle.tick(getCastTime(4) + MOVE_DELAY + 100);

    expect(switches).toHaveLength(1);
  });

  it('is refused with an empty bench and while trapped', () => {
    const { battle, teamA } = createBattle();
    const lone = createUnit(battle, teamA);
    const switches = recordSwitches(battle);

    lone.triggerMoveEffect(Moves.Switch, NONE_TARGET, 0);
    expect(switches).toHaveLength(0);

    const bench = createUnit(battle, teamA);

    lone.addStatus(Statuses.Trapped, { type: EffectType.None });
    lone.triggerMoveEffect(Moves.Switch, NONE_TARGET, 0);
    expect(switches).toHaveLength(0);

    lone.removeStatus(Statuses.Trapped, { type: EffectType.None });
    bench.addStatus(Statuses.Trapped, { type: EffectType.None });
    lone.triggerMoveEffect(Moves.Switch, NONE_TARGET, 0);
    expect(switches).toHaveLength(0);
  });

  it('is caught by Pursuit', () => {
    const { battle, teamA, teamB } = createBattle();
    pinRandom(battle, 1);
    const chaser = createUnit(battle, teamA);
    const leaving = createUnit(battle, teamB);

    createUnit(battle, teamB);
    chaser.addMove(Moves.Pursuit);
    chaser.cast(Moves.Pursuit, unitTarget(leaving));

    leaving.triggerMoveEffect(Moves.Switch, NONE_TARGET, 0);
    expect(chaser.casting).toBeUndefined();

    battle.tick(MOVE_DELAY);
    expect(leaving.health).toBeLessThan(160);
  });

  it('is never called by Metronome or Sketch (the call-a-move lists name it beside Attack)', () => {
    const { battle, teamA, teamB } = createBattle();
    const unit = createUnit(battle, teamA);
    const enemy = createUnit(battle, teamB);
    const called: Moves[] = [];

    battle.on(BattleEvents.UnitTriggerMove, 2, (event) => {
      called.push(event.move);
    });

    // The last move of the pool is where the engine moves would sit
    for (const roll of [0, 0.5, 0.999_999]) {
      pinRandom(battle, roll);
      unit.triggerMoveEffect(Moves.Metronome, unitTarget(enemy), 0);
    }
    expect(called).not.toContain(Moves.Switch);

    // The walk a foe took last is nothing to sketch
    unit.addMove(Moves.Sketch);
    enemy.cast(Moves.Switch, NONE_TARGET);
    battle.tick(100);
    unit.triggerMoveEffect(Moves.Sketch, unitTarget(enemy), 0);
    expect(unit.sketched).toBeUndefined();
  });
});
