import { describe, expect, it } from 'vitest';
import { Depth } from '../../src/overworld/depth';
import {
  DUNGEON_WINDOW,
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  RUN_IDLE_LIMIT,
  getDungeonKey,
} from '../../src/model/dungeon-record';
import { ladderFloor } from '../../src/overworld/dungeon/floor';
import { createFakeRuns } from '../dungeon/fake-runs';
import { corridorFixture } from '../dungeon/fixture-floors';

/**
 * The in-memory runs other nodes test against follow the same rules
 * as the server's, checked here on the same three-floor hideout the
 * database suite climbs
 */

const START = Date.UTC(2026, 10, 28, 13);
const REF: DungeonRef = {
  kind: DungeonKind.Hideout,
  key: getDungeonKey(1, DungeonKind.Hideout, Depth.Surface, 0, 0, 5),
  cell: 5,
  windowAt: 0,
};

function drawFloor(run: DungeonRunRecord): ReturnType<typeof ladderFloor> {
  if (run.floor === 0) {
    return corridorFixture();
  }
  return ladderFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: run.ref.kind,
    theme: null,
    foes: [run.floor === 1 ? { tier: 'guard', label: 'guard' } : { tier: 'boss', label: 'boss' }],
  });
}

function createClock(): { now: () => number; set: (at: number) => void } {
  let at = START;

  return {
    now: () => at,
    set: (next) => {
      at = next;
    },
  };
}

async function openRun(runs: ReturnType<typeof createFakeRuns>): Promise<DungeonRunRecord> {
  const run = await runs.openDungeonRun(REF, ['a']);

  if (typeof run === 'string') {
    throw new Error(run);
  }
  return run;
}

describe('the fake runs', () => {
  it('locks the party, refuses a second open and frees it on fail', async () => {
    const runs = createFakeRuns({ now: createClock().now, catches: ['a', 'b'], floor: drawFloor });
    const run = await openRun(runs);

    expect(runs.getLock('a')).toBe(run.id);
    expect(await runs.openDungeonRun(REF, ['b'])).toBe('busy');

    await runs.failDungeonRun(run.id);

    expect(runs.getLock('a')).toBeNull();
    expect((await openRun(runs)).floor).toBe(0);
  });

  it('climbs past the guard, clears past the boss, once per window', async () => {
    const clock = createClock();
    const runs = createFakeRuns({ now: clock.now, catches: ['a'], floor: drawFloor });
    const run = await openRun(runs);

    await runs.advanceDungeonRun(run.id);
    expect(await runs.advanceDungeonRun(run.id)).toBe('refused');
    await runs.markDungeonFoeBeaten(run.id, '1:0:0');
    await runs.advanceDungeonRun(run.id);
    expect(await runs.clearDungeonRun(run.id)).toBe('refused');
    await runs.markDungeonFoeBeaten(run.id, '2:0:0');

    expect(await runs.clearDungeonRun(run.id)).toMatchObject({ status: 'cleared' });
    expect(await runs.openDungeonRun(REF, ['a'])).toBe('cleared');

    clock.set(START + DUNGEON_WINDOW);
    expect(await runs.openDungeonRun(REF, ['a'])).toMatchObject({ status: 'active' });
  });

  it('keeps a run going past the turn of its window', async () => {
    const clock = createClock();
    const runs = createFakeRuns({
      now: clock.now,
      catches: ['a'],
      floor: drawFloor,
      stash: () => [],
    });
    // Opened ten minutes before the turn at 15:00 UTC, and still going
    // a minute after it
    const turn = Date.UTC(2026, 10, 28, 15);

    clock.set(turn - 10 * 60_000);
    const run = await openRun(runs);

    clock.set(turn + 60_000);
    runs.sweep();

    expect(runs.getLock('a')).toBe(run.id);
    expect(await runs.openDungeonRun(REF, ['a'])).toBe('busy');
    expect(await runs.readDungeonRun(REF)).toMatchObject({ id: run.id, status: 'active' });
    expect(await runs.claimDungeonStash(run.id, '0:1:stash')).toEqual({
      stash: '0:1:stash',
      items: [],
    });

    await runs.advanceDungeonRun(run.id);
    await runs.markDungeonFoeBeaten(run.id, '1:0:0');
    await runs.advanceDungeonRun(run.id);
    await runs.markDungeonFoeBeaten(run.id, '2:0:0');
    const cleared = await runs.clearDungeonRun(run.id);

    expect(cleared).toMatchObject({ status: 'cleared', seedKey: run.seedKey });

    const next = await runs.openDungeonRun(REF, ['a']);

    expect(next).toMatchObject({ status: 'active' });
    expect(next).not.toMatchObject({ seedKey: run.seedKey });
  });

  it('pays a stash once per window and sweeps an idle run', async () => {
    const clock = createClock();
    const runs = createFakeRuns({
      now: clock.now,
      catches: ['a'],
      floor: drawFloor,
      stash: () => [],
    });
    const run = await openRun(runs);

    expect(await runs.claimDungeonStash(run.id, '0:1:stash')).toEqual({
      stash: '0:1:stash',
      items: [],
    });
    expect(await runs.claimDungeonStash(run.id, '0:1:stash')).toBe('taken');

    clock.set(START + RUN_IDLE_LIMIT + 1);
    runs.sweep();

    expect(runs.getLock('a')).toBeNull();
    expect(await runs.readDungeonRun(REF)).toMatchObject({ status: 'left' });
  });
});
