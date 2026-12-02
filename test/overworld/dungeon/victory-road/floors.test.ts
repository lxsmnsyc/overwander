import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../../src/data/index';
import { VICTORY_ROAD_FLOORS, getDungeonPurse } from '../../../../src/data/overworld/dungeon';
import {
  ACE_LABEL,
  LANDING_FLOOR,
  MEMBER_LABEL,
} from '../../../../src/data/overworld/dungeon-elite-four';
import { VICTORY_ROAD_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import {
  ROAD_TRAINERS,
  getRoadClearKey,
  getRoadTheme,
  isRoadFloor,
  listRoadFoes,
} from '../../../../src/data/overworld/dungeon-victory-road';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
  getDungeonKey,
} from '../../../../src/model/dungeon-record';
import {
  isPayingFoe,
  rollFightPurse,
  stageDungeonFoe,
} from '../../../../src/overworld/dungeon/fights';
import { PuzzleTheme } from '../../../../src/overworld/dungeon/puzzles/index';
import { drawRunFloor } from '../../../../src/overworld/dungeon/run-floor';
import { checkFloor } from '../../../../src/overworld/dungeon/solver';
import { ACE_TRAINER_GOLD, ELITE_GOLD } from '../../../../src/overworld/stop/gold';

beforeAll(() => {
  registerGameData();
});

/** Seeds per floor: each draw runs the puzzle searches, so a few are enough */
const SEEDS = 4;

function createRun(floor: number, window: number): DungeonRunRecord {
  return asDungeonRunRecord({
    id: `run-${window}`,
    ref: {
      kind: DungeonKind.EliteFour,
      key: getDungeonKey(1, DungeonKind.EliteFour, 0, 4, -2, 7),
      cell: 7,
      windowAt: window * 10800000,
    },
    floor,
    status: 'active',
    party: ['a'],
  });
}

describe('Victory Road', () => {
  it('lists boulders, ledges and ice for floors 1 to 3', () => {
    expect(VICTORY_ROAD_THEMES).toEqual([
      PuzzleTheme.Boulders,
      PuzzleTheme.Ledges,
      PuzzleTheme.Ice,
    ]);
    expect(VICTORY_ROAD_THEMES).toHaveLength(VICTORY_ROAD_FLOORS);
    expect(LANDING_FLOOR).toBe(VICTORY_ROAD_FLOORS);
    for (let floor = 0; floor < LANDING_FLOOR; floor++) {
      expect(isRoadFloor(floor)).toBe(true);
      expect(getRoadTheme(floor)).toBe(VICTORY_ROAD_THEMES[floor]);
    }
    expect(isRoadFloor(LANDING_FLOOR)).toBe(false);
    expect(getRoadTheme(LANDING_FLOOR)).toBeNull();
  });

  it('draws Boulders or Stones for the first floor by seed, and the listed theme for the others', () => {
    const seen = new Set<PuzzleTheme | null>();

    for (let window = 0; window < 40; window++) {
      const { seedKey } = createRun(0, window);

      seen.add(getRoadTheme(0, seedKey));
      expect(getRoadTheme(0, seedKey)).toBe(getRoadTheme(0, seedKey));
      expect(getRoadTheme(1, seedKey)).toBe(PuzzleTheme.Ledges);
      expect(getRoadTheme(2, seedKey)).toBe(PuzzleTheme.Ice);
    }
    expect([...seen].toSorted((one, two) => Number(one) - Number(two))).toEqual([
      PuzzleTheme.Boulders,
      PuzzleTheme.Stones,
    ]);
  });

  it('draws each road floor with its own theme, aces in the rooms and on the stairs, and no stash', () => {
    for (let floor = 0; floor < LANDING_FLOOR; floor++) {
      for (let window = 0; window < SEEDS; window++) {
        const drawn = drawRunFloor(createRun(floor, window));
        const tiers = drawn.foes.map((foe) => `${foe.tier}:${foe.label}`).sort();

        // The floor passes the solver walk, with stairs up to the next floor
        expect(checkFloor(drawn).ok).toBe(true);
        expect(drawn.stairs).not.toBeNull();

        // Every puzzle room on the floor is the floor's theme, and the way on has one
        expect(drawn.puzzles.length).toBeGreaterThan(0);
        for (const puzzle of drawn.puzzles) {
          expect(puzzle.theme).toBe(
            floor === 0
              ? getRoadTheme(0, createRun(0, window).seedKey)
              : VICTORY_ROAD_THEMES[floor],
          );
        }
        expect(drawn.puzzles.some((puzzle) => puzzle.gate)).toBe(true);

        // An ace on the stairs and two in the rooms, and nothing to claim
        expect(tiers).toEqual([
          `guard:${ACE_LABEL}`,
          ...Array.from({ length: ROAD_TRAINERS }, () => `room:${ACE_LABEL}`),
        ]);
        expect(drawn.stashes).toEqual([]);
      }
    }
  });

  it('ends every side branch in a room fight, so no road floor has an empty dead end', () => {
    for (let floor = 0; floor < LANDING_FLOOR; floor++) {
      for (let window = 0; window < SEEDS * 2; window++) {
        const drawn = drawRunFloor(createRun(floor, window));
        const held = new Set<number>();

        for (const foe of drawn.foes) {
          held.add(foe.room);
        }
        // A branch room is a dead end: each holds a fight, behind a block or a puzzle alike
        for (const room of drawn.rooms) {
          if (room.role === 'branch') {
            expect(held.has(room.id)).toBe(true);
          }
        }
        // No key or lock, since a key room would be a dead end with no fight
        expect(drawn.doors.filter((door) => door.kind === 'key' || door.kind === 'lock')).toEqual(
          [],
        );
        expect(drawn.stashes).toEqual([]);
      }
    }
  });

  it('draws the same road floor for the same run, and another for the next window', () => {
    const one = drawRunFloor(createRun(1, 0));
    const two = drawRunFloor(createRun(1, 0));

    // A puzzle carries its `solved` closure, so the parts are compared
    expect(two.tiles).toEqual(one.tiles);
    expect(two.foes).toEqual(one.foes);
    expect(two.rooms).toEqual(one.rooms);
    expect(two.puzzles.map((puzzle) => puzzle.built.extra)).toEqual(
      one.puzzles.map((puzzle) => puzzle.built.extra),
    );
    expect(drawRunFloor(createRun(1, 1)).tiles).not.toEqual(drawRunFloor(createRun(1, 0)).tiles);
  });

  it('pays and stages every road fight, rooms and stairs alike, as an ace trainer', () => {
    let low = 0;
    let high = 0;

    for (let floor = 0; floor < LANDING_FLOOR; floor++) {
      const run = createRun(floor, 0);
      const drawn = drawRunFloor(run);

      for (const foe of drawn.foes) {
        const band = getDungeonPurse(DungeonKind.EliteFour, foe.tier, floor);
        const purse = rollFightPurse(run, drawn, foe, 'player-a');

        expect(isPayingFoe(drawn, foe)).toBe(true);
        expect(band).toEqual(ACE_TRAINER_GOLD);
        expect(stageDungeonFoe(DungeonKind.EliteFour, foe.tier, floor).levels).toEqual(
          stageDungeonFoe(DungeonKind.EliteFour, 'room', LANDING_FLOOR).levels,
        );
        expect(purse).toBeGreaterThanOrEqual(ACE_TRAINER_GOLD[0]);
        expect(purse).toBeLessThanOrEqual(ACE_TRAINER_GOLD[1]);
        low += band?.[0] ?? 0;
        high += band?.[1] ?? 0;
      }
    }
    // Three floors of three paying aces each
    expect(low).toBe(9 * ACE_TRAINER_GOLD[0]);
    expect(high).toBe(9 * ACE_TRAINER_GOLD[1]);
  });

  it('puts the landing above floor 3: floor 4 is the League floor, five halls', () => {
    const drawn = drawRunFloor(createRun(LANDING_FLOOR, 0));
    const guards = drawn.foes.filter((foe) => foe.tier === 'guard');

    expect(drawn.puzzles).toEqual([]);
    expect(drawn.rooms).toHaveLength(5);
    expect(guards.map((foe) => foe.label)).toEqual(Array(4).fill(MEMBER_LABEL));
    expect(getDungeonPurse(DungeonKind.EliteFour, 'guard', LANDING_FLOOR)).toEqual(ELITE_GOLD);
    expect(getDungeonPurse(DungeonKind.EliteFour, 'guard', LANDING_FLOOR - 1)).toEqual(
      ACE_TRAINER_GOLD,
    );
  });

  it('keeps the road’s record under a key of its own, one per tower', () => {
    const one = getDungeonKey(1, DungeonKind.EliteFour, 0, 4, -2, 7);
    const two = getDungeonKey(1, DungeonKind.EliteFour, 0, 9, 3, 7);

    expect(getRoadClearKey(one)).not.toBe(one);
    expect(getRoadClearKey(one)).not.toBe(getRoadClearKey(two));
    expect(listRoadFoes()).toHaveLength(1 + ROAD_TRAINERS);
  });
});
