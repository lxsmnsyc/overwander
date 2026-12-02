import { describe, expect, it } from 'vitest';
import { DungeonKind, type DungeonRunRecord } from '../../../src/model/dungeon-record';
import mapLegacyRun from '../../../src/overworld/dungeon/legacy';

function createRun(kind: DungeonKind, floor: number, beaten: string[]): DungeonRunRecord {
  return {
    id: 'run-a',
    ref: { kind, key: `1:${kind}:0:0,0:0`, cell: 0, windowAt: 0 },
    floor,
    status: 'active',
    party: ['a'],
    partner: null,
    seedKey: 'legacy',
    startedAt: 0,
    updatedAt: 0,
    beaten,
  };
}

describe('runs stored on the old League floors', () => {
  it('leaves Victory Road, the landing and every other kind where they are', () => {
    for (const floor of [0, 1, 2, 3]) {
      const run = createRun(DungeonKind.EliteFour, floor, ['3:0:0']);

      expect(mapLegacyRun(run)).toBe(run);
    }
    for (const kind of [DungeonKind.Lair, DungeonKind.Hideout, DungeonKind.Frontier]) {
      const run = createRun(kind, 6, ['6:0:0']);

      expect(mapLegacyRun(run)).toBe(run);
    }
  });

  it('lands each old member floor on the League floor with the members before it beaten', () => {
    // Old floor 4 + n: n members were behind the player, and the one on the floor may be beaten
    for (let up = 1; up <= 3; up++) {
      const before = Array.from({ length: up }, (_, member) => `3:${member}:0`);
      const fresh = mapLegacyRun(createRun(DungeonKind.EliteFour, 3 + up, []));
      const won = mapLegacyRun(createRun(DungeonKind.EliteFour, 3 + up, [`${3 + up}:0:0`]));

      expect(fresh.floor).toBe(3);
      expect([...fresh.beaten].sort()).toEqual(before);
      expect(won.floor).toBe(3);
      expect([...won.beaten].sort()).toEqual([...before, `3:${up}:0`]);
    }
  });

  it('lands the old Champion floor with all four members beaten, and keeps a win over the Champion', () => {
    const fresh = mapLegacyRun(createRun(DungeonKind.EliteFour, 7, []));
    const won = mapLegacyRun(createRun(DungeonKind.EliteFour, 7, ['7:0:0']));

    expect(fresh.floor).toBe(3);
    expect([...fresh.beaten].sort()).toEqual(['3:0:0', '3:1:0', '3:2:0', '3:3:0']);
    expect([...won.beaten].sort()).toEqual(['3:0:0', '3:1:0', '3:2:0', '3:3:0', '3:4:0']);
  });

  it('reads a run already mapped as it is, so a row read again is not changed', () => {
    const once = mapLegacyRun(createRun(DungeonKind.EliteFour, 6, ['6:0:0']));

    expect(mapLegacyRun(once)).toBe(once);
  });

  it('keeps the Summit legend floor at index 4 and renames the legend beaten', () => {
    const fresh = createRun(DungeonKind.Summit, 4, []);
    const won = mapLegacyRun(createRun(DungeonKind.Summit, 4, ['4:0:0']));

    expect(mapLegacyRun(fresh)).toBe(fresh);
    expect(won.floor).toBe(4);
    expect(won.beaten).toEqual(['4:1:0']);
    expect(mapLegacyRun(createRun(DungeonKind.Summit, 2, ['2:0:0'])).beaten).toEqual(['2:0:0']);
  });
});
