import { describe, expect, it } from 'vitest';
import {
  COMPANION_TRAINER_GOLD,
  DUNGEON_PURSES,
  LAIR_HORDE_GOLD,
  LAIR_LEGEND_GOLD,
  getDungeonPurse,
} from '../../../../src/data/overworld/dungeon';
import { DungeonKind, asDungeonRunRecord } from '../../../../src/model/dungeon-record';
import { type Floor, type FloorFoe, ladderFloor } from '../../../../src/overworld/dungeon/floor';
import { isPayingFoe, rollFightPurse } from '../../../../src/overworld/dungeon/fights';
import {
  ACE_TRAINER_GOLD,
  CHAMPION_GOLD,
  ELITE_GOLD,
  EXECUTIVE_GOLD,
  FRONTIER_GOLD,
  GIOVANNI_GOLD,
  LEGEND_GOLD,
  ROCKET_GRUNT_GOLD,
} from '../../../../src/overworld/stop/gold';

function createRun(kind: DungeonKind, floor = 0): ReturnType<typeof asDungeonRunRecord> {
  return asDungeonRunRecord({
    id: 'run-a',
    ref: { kind, key: `0:${kind}:0:4,-2:7`, cell: 7, windowAt: 10800000 },
    floor,
    status: 'active',
    party: ['a'],
  });
}

function createFoe(id: string, tier: FloorFoe['tier']): FloorFoe {
  return { id, tier, label: tier, room: 1, cell: 0, facing: 0, sight: 0 };
}

/** A floor holding just these foes */
function holding(foes: FloorFoe[]): Floor {
  return {
    ...ladderFloor({ seedKey: 's', floor: 0, kind: 1, theme: null, foes: [] }),
    foes,
  };
}

describe('the dungeon purses', () => {
  it('pay what the same foe pays as a stop, by kind and tier', () => {
    expect(DUNGEON_PURSES[DungeonKind.Hideout]).toEqual({
      room: ROCKET_GRUNT_GOLD,
      guard: EXECUTIVE_GOLD,
      boss: GIOVANNI_GOLD,
      horde: ROCKET_GRUNT_GOLD,
    });
    expect(DUNGEON_PURSES[DungeonKind.Lair]).toEqual({
      room: LAIR_HORDE_GOLD,
      guard: ACE_TRAINER_GOLD,
      boss: LAIR_LEGEND_GOLD,
      horde: LAIR_HORDE_GOLD,
    });
    expect(DUNGEON_PURSES[DungeonKind.Summit].boss).toEqual(LEGEND_GOLD);
    expect(DUNGEON_PURSES[DungeonKind.Frontier]).toEqual({
      room: null,
      guard: ACE_TRAINER_GOLD,
      boss: FRONTIER_GOLD,
      horde: null,
    });
    expect(DUNGEON_PURSES[DungeonKind.CompanionTrail].room).toEqual(COMPANION_TRAINER_GOLD);
    expect(DUNGEON_PURSES[DungeonKind.CompanionTrail].boss).toBeNull();
  });

  it('pays the League tower by floor: Victory Road guards as aces, then the Elite Four', () => {
    expect(getDungeonPurse(DungeonKind.EliteFour, 'room', 0)).toEqual(ACE_TRAINER_GOLD);
    expect(getDungeonPurse(DungeonKind.EliteFour, 'guard', 2)).toEqual(ACE_TRAINER_GOLD);
    expect(getDungeonPurse(DungeonKind.EliteFour, 'guard', 3)).toEqual(ELITE_GOLD);
    expect(getDungeonPurse(DungeonKind.EliteFour, 'boss', 7)).toEqual(CHAMPION_GOLD);
  });

  it('pays nothing on the Endless Stair, whose prize is its milestones', () => {
    for (const tier of ['room', 'guard', 'boss', 'horde'] as const) {
      expect(getDungeonPurse(DungeonKind.EndlessStair, tier, 8)).toBeNull();
    }
  });

  it('rolls inside the band and answers the same twice', () => {
    const run = createRun(DungeonKind.Hideout);
    const guard = createFoe('0:1:0', 'guard');
    const floor = holding([guard]);
    const purse = rollFightPurse(run, floor, guard, 'player-a');

    expect(purse).toBeGreaterThanOrEqual(EXECUTIVE_GOLD[0]);
    expect(purse).toBeLessThanOrEqual(EXECUTIVE_GOLD[1]);
    expect(rollFightPurse(run, floor, guard, 'player-a')).toBe(purse);
    expect(rollFightPurse(createRun(DungeonKind.EndlessStair), floor, guard, 'player-a')).toBe(0);
  });

  it('pays only the first two room fights on a floor, and every guard and boss', () => {
    const rooms = [
      createFoe('0:1:0', 'room'),
      createFoe('0:2:0', 'horde'),
      createFoe('0:3:0', 'room'),
    ];
    const guard = createFoe('0:4:0', 'guard');
    const floor = holding([...rooms, guard]);

    expect(isPayingFoe(floor, rooms[0])).toBe(true);
    expect(isPayingFoe(floor, rooms[1])).toBe(true);
    expect(isPayingFoe(floor, rooms[2])).toBe(false);
    expect(isPayingFoe(floor, guard)).toBe(true);
    expect(rollFightPurse(createRun(DungeonKind.Hideout), floor, rooms[2], 'player-a')).toBe(0);
  });
});
