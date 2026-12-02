import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DungeonKind, type DungeonRunRecord } from '../../../src/model/dungeon-record';
import { corridorFixture } from '../../dungeon/fixture-floors';
import { registerRunFloor } from '../../../src/overworld/dungeon/run-floor';
import createDungeonStore from '../../../src/game/dungeon/store';
import createHeldWalk from '../../../src/game/dungeon/hold';
import { STEP_PACE } from '../../../src/game/overworld/board-metrics';
import { cellAt } from './floors';

/** A run on the corridor fixture, standing on its entry */
function setUp(): ReturnType<typeof createDungeonStore> {
  registerRunFloor(DungeonKind.Hideout, corridorFixture);

  const store = createDungeonStore({
    engage: async () => Promise.resolve(false),
    fight: () => undefined,
    found: () => undefined,
    notify: () => undefined,
    closed: () => undefined,
  });
  const run: DungeonRunRecord = {
    id: 'hold',
    ref: { kind: DungeonKind.Hideout, key: 'hold', cell: 0, windowAt: 0 },
    floor: 0,
    status: 'active',
    party: ['a'],
    partner: null,
    seedKey: 'hold',
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  };

  store.enter(run);
  return store;
}

describe('a held walk on a dungeon floor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('walks one cell a pace while a direction is held, and stops when it comes up', () => {
    const store = setUp();
    const walking = createHeldWalk(store);
    const start = cellAt(2, 4);

    walking.press(1);
    expect(store.walk.get()?.cell).toBe(start + 1);
    // Nothing moves between paces: each step is one cell, and the board slides it
    vi.advanceTimersByTime(STEP_PACE - 1);
    expect(store.walk.get()?.cell).toBe(start + 1);
    vi.advanceTimersByTime(1);
    expect(store.walk.get()?.cell).toBe(start + 2);
    vi.advanceTimersByTime(STEP_PACE * 2);
    expect(store.walk.get()?.cell).toBe(start + 4);

    walking.release(1);
    vi.advanceTimersByTime(STEP_PACE * 3);
    expect(store.walk.get()?.cell).toBe(start + 4);
  });

  it('hands over to the older key when the newest comes up', () => {
    const store = setUp();
    const walking = createHeldWalk(store);
    const start = cellAt(2, 4);

    walking.press(1);
    walking.press(2);
    expect(store.walk.get()?.cell).toBe(start + 1 + 20);
    walking.release(2);
    vi.advanceTimersByTime(STEP_PACE);
    expect(store.walk.get()?.cell).toBe(start + 2 + 20);
    walking.stop();
  });

  it('walks to a far cell, a step a pace, and stops there', () => {
    const store = setUp();
    const walking = createHeldWalk(store);
    const goal = cellAt(8, 4);

    walking.headFor(goal);
    const seen = [store.walk.get()?.cell];

    for (let pace = 0; pace < 8; pace++) {
      vi.advanceTimersByTime(STEP_PACE);
      seen.push(store.walk.get()?.cell);
    }
    // One cell at a time, never a jump
    expect(seen.slice(0, 7)).toEqual(
      [3, 4, 5, 6, 7, 8]
        .map((x) => cellAt(x, 4))
        .concat([goal])
        .slice(0, 7),
    );
    expect(store.walk.get()?.cell).toBe(goal);
  });

  it('routes along the corridor and stops beside a foe that holds the doorway', () => {
    const store = setUp();

    // The trainer stands at (13, 4): the nearest cell to the second room is the one before it
    expect(store.route(cellAt(15, 3))).toEqual(Array.from({ length: 10 }, () => 1));
    expect(store.route(cellAt(2, 4))).toEqual([]);
  });

  it('walks to the nearest cell when the press is on rock', () => {
    const store = setUp();
    const walking = createHeldWalk(store);

    walking.headFor(cellAt(0, 0));
    vi.advanceTimersByTime(STEP_PACE * 8);
    expect(store.walk.get()?.cell).toBe(cellAt(2, 2));
  });
});
