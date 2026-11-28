import { describe, expect, it } from 'vitest';
import { DungeonKind, asDungeonRunRecord } from '../../../../src/model/dungeon-record';
import type { FloorFoe } from '../../../../src/overworld/dungeon/floor';
import {
  getFightBattlePrefix,
  getFightPayKey,
  isFightBattle,
} from '../../../../src/overworld/dungeon/fights';

const KEY = `0:${DungeonKind.Hideout}:0:4,-2:7`;

function createRun(id: string, windowAt: number): ReturnType<typeof asDungeonRunRecord> {
  return asDungeonRunRecord({
    id,
    ref: { kind: DungeonKind.Hideout, key: KEY, cell: 7, windowAt },
    floor: 1,
    status: 'active',
    party: ['a'],
  });
}

function createFoe(id: string): FloorFoe {
  return { id, tier: 'room', label: 'grunt', room: 2, cell: 0, facing: 0, sight: 3 };
}

describe('the fight pay key', () => {
  it('names the entrance, the run window, the floor and the room', () => {
    expect(getFightPayKey(createRun('run-a', 10800000), createFoe('1:2:0'))).toBe(
      `${KEY}:10800000:fight:1:2:0`,
    );
  });

  it('is the same for a run reopened in the window, so a refought foe is not paid twice', () => {
    const foe = createFoe('1:2:0');

    expect(getFightPayKey(createRun('run-b', 10800000), foe)).toBe(
      getFightPayKey(createRun('run-a', 10800000), foe),
    );
  });

  it('moves with the window and with the foe', () => {
    const foe = createFoe('1:2:0');
    const key = getFightPayKey(createRun('run-a', 10800000), foe);

    expect(getFightPayKey(createRun('run-a', 21600000), foe)).not.toBe(key);
    expect(getFightPayKey(createRun('run-a', 10800000), createFoe('1:3:0'))).not.toBe(key);
  });
});

describe('the fight battle id', () => {
  it('ties a battle to its run and foe', () => {
    const battle = `${getFightBattlePrefix('run-a', '1:2:0')}Abc123`;

    expect(isFightBattle(battle, 'run-a', '1:2:0')).toBe(true);
    expect(isFightBattle(battle, 'run-b', '1:2:0')).toBe(false);
    expect(isFightBattle(battle, 'run-a', '1:2')).toBe(false);
    expect(isFightBattle(battle, 'run-a', '1:2:1')).toBe(false);
    expect(isFightBattle(getFightBattlePrefix('run-a', '1:2:0'), 'run-a', '1:2:0')).toBe(false);
    expect(isFightBattle('Abc123', 'run-a', '1:2:0')).toBe(false);
  });
});
