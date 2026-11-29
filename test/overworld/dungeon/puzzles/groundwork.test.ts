import { describe, expect, it } from 'vitest';
import { generateFloor } from '../../../../src/overworld/dungeon/floor';
import { registerPuzzle } from '../../../../src/overworld/dungeon/puzzles/index';
import { checkFloor } from '../../../../src/overworld/dungeon/solver';
import expectPuzzleContract, { expectWingContract } from './contract';
import {
  SIZED_ROOM,
  SIZED_THEME,
  WING_ROOM,
  WING_THEME,
  createSizedTestPuzzle,
  createWingTestPuzzle,
} from './fixture-themes';

/**
 * The groundwork the reworked themes stand on: a theme's own room size,
 * and a theme laid out at the floor's level. Both are checked through the
 * stand-in themes in `fixture-themes.ts`.
 */

describe('a theme with its own room size', () => {
  registerPuzzle(createSizedTestPuzzle());

  it('gets one room in its range on floors 1, 3 and 5', () => {
    const [minW, maxW, minH, maxH] = SIZED_ROOM;
    for (const depth of [1, 3, 5]) {
      for (let seed = 0; seed < 12; seed++) {
        const floor = generateFloor({
          seedKey: `sized:${seed}`,
          floor: depth,
          kind: 2,
          theme: SIZED_THEME,
          foes: [{ tier: 'guard', label: 'guard' }],
        });
        const where = `depth ${depth} seed ${seed}`;
        expect(floor.puzzles, where).toHaveLength(1);
        const { room } = floor.puzzles[0].built;
        expect(room.w, where).toBeGreaterThanOrEqual(minW);
        expect(room.w, where).toBeLessThanOrEqual(maxW);
        expect(room.h, where).toBeGreaterThanOrEqual(minH);
        expect(room.h, where).toBeLessThanOrEqual(maxH);
        expect(floor.puzzles[0].gate).toBe(true);
        expect(checkFloor(floor).ok).toBe(true);
      }
    }
  });

  it('builds rooms of its size through the room contract', () => {
    expectPuzzleContract(createSizedTestPuzzle());
  });
});

describe('a floor-level theme', () => {
  registerPuzzle(createWingTestPuzzle());

  it('lays the floor out as its wing, with stashes and fights as dead ends', () => {
    expectWingContract(createWingTestPuzzle());
  });

  it('holds the floor fights and a stash in rooms of their own', () => {
    const floor = generateFloor({
      seedKey: 'wing:rooms',
      floor: 3,
      kind: 2,
      theme: WING_THEME,
      foes: [
        { tier: 'room', label: 'one' },
        { tier: 'horde', label: 'two' },
        { tier: 'guard', label: 'guard' },
      ],
    });
    const rooms = new Set<number>();
    let fights = 0;
    for (const foe of floor.foes) {
      if (foe.tier === 'room' || foe.tier === 'horde') {
        rooms.add(foe.room);
        fights++;
      }
    }
    for (const stash of floor.stashes) {
      rooms.add(stash.room);
    }
    expect(fights).toBe(2);
    expect(floor.stashes.length).toBeGreaterThan(0);
    expect(rooms.size).toBe(fights + floor.stashes.length);
    for (const room of rooms) {
      expect(floor.rooms[room].role).toBe('branch');
    }
    expect(floor.stairs).not.toBeNull();

    // The theme's own rooms reach its size, past what a plain partition's leaf holds
    const [minW, maxW, minH, maxH] = WING_ROOM;
    let themed = 0;
    for (const room of floor.rooms) {
      if (room.role === 'puzzle') {
        themed++;
        expect(room.w).toBeGreaterThanOrEqual(minW);
        expect(room.w).toBeLessThanOrEqual(maxW);
        expect(room.h).toBeGreaterThanOrEqual(minH);
        expect(room.h).toBeLessThanOrEqual(maxH);
      }
    }
    expect(themed).toBeGreaterThan(0);
  });

  it('refuses a size the floor cannot hold', () => {
    const tooWide = { ...createWingTestPuzzle(), size: [20, 60, 20, 20] as const };
    expect(() => {
      registerPuzzle(tooWide);
    }).toThrow();
  });
});
