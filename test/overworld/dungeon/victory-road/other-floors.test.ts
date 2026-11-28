import { describe, expect, it } from 'vitest';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import { generateFloor } from '../../../../src/overworld/dungeon/floor';

/**
 * A floor drawn without `branchEnds` stays as it was before Victory
 * Road's trainer-ended branches. The expected values were drawn by
 * `feat/league`'s `floor.ts` and `plan.ts` for the same request.
 */

describe('a floor without trainer-ended branches', () => {
  it('draws the same rooms and foes as before', () => {
    const floor = generateFloor({
      seedKey: 'snapshot',
      floor: 1,
      kind: DungeonKind.Hideout,
      theme: null,
      foes: [
        { tier: 'guard', label: 'guard' },
        { tier: 'room', label: 'grunt' },
        { tier: 'room', label: 'grunt' },
      ],
    });

    expect([floor.width, floor.height, floor.entry, floor.stairs]).toEqual([34, 38, 1103, 1017]);
    expect(
      floor.rooms.map((room) => `${room.id}:${room.role}:${room.x},${room.y},${room.w}x${room.h}`),
    ).toEqual([
      '0:entry:12,30,6x5',
      '1:plain:12,15,6x5',
      '2:plain:22,12,8x6',
      '3:guard:25,23,7x7',
      '4:plain:12,2,5x6',
      '5:branch:3,14,5x6',
      '6:branch:2,30,6x5',
      '7:branch:27,3,5x5',
    ]);
    expect(
      floor.foes.map((foe) => `${foe.id}:${foe.tier}:${foe.cell}:${foe.facing}:${foe.sight}`),
    ).toEqual(['1:3:0:guard:1016:3:4', '1:5:0:room:483:1:4', '1:6:0:room:1027:1:4']);
    expect(floor.stashes.map((stash) => `${stash.id}:${stash.cell}`)).toEqual(['1:7:stash:133']);
    expect(floor.doors).toEqual([]);
  });
});
