import { describe, expect, it, vi } from 'vitest';
import type { DungeonBoard } from '../../../src/components/overworld/dungeon/run';
import Awards from '../../../src/data/ids/awards';
import { Items } from '../../../src/data/ids/items';
import { DungeonKind, type DungeonRunRecord } from '../../../src/model/dungeon-record';

/**
 * The game's one dungeon store, with the server answered here: a run
 * that closes with no board mounted is still said to the next board,
 * and an open whose call fails says so rather than passing for inside
 */

const answers = vi.hoisted(() => ({ failOpen: false }));

vi.mock('../../../src/auth/dungeon', () => ({
  openDungeonRun: async () => {
    if (answers.failOpen) {
      throw new Error('offline');
    }
    return Promise.resolve('busy');
  },
  readDungeonRun: async () => Promise.resolve(null),
  advanceDungeonRun: async () => Promise.resolve('refused'),
  clearDungeonRun: async () => Promise.resolve('refused'),
  leaveDungeonRun: async () => Promise.resolve(),
  claimDungeonStash: async () => Promise.resolve('refused'),
  startDungeonFight: async () => Promise.resolve('refused'),
}));

// Every run here walks one partner's trail, so a heal has someone to say it
vi.mock('../../../src/overworld/npcs/partners', () => ({ findKeyPartner: () => 2 }));

const {
  attachDungeonBoard,
  dungeonRun,
  dungeonTally,
  readCovered,
  settleDungeonWalk,
  tallyMilestone,
} = await import('../../../src/components/overworld/dungeon/run');

const REF = { kind: DungeonKind.EliteFour, key: '1:3:0:0,0:5', cell: 5, windowAt: 0 };

const RUN: DungeonRunRecord = {
  id: 'run',
  ref: REF,
  floor: 0,
  status: 'active',
  party: ['a'],
  partner: null,
  seedKey: 'seed',
  startedAt: 0,
  updatedAt: 0,
  beaten: [],
};

function createBoard(
  closed: DungeonRunRecord[],
  failed: unknown[],
  heard: string[] = [],
): DungeonBoard {
  return {
    engage: async () => Promise.resolve(false),
    fight: () => {},
    found: () => {},
    notify: (notice) => {
      heard.push(notice.kind);
      if (notice.kind === 'failed') {
        failed.push(notice.error);
      }
    },
    closed: (run) => {
      closed.push(run);
    },
  };
}

describe('the dungeon run', () => {
  it('says a run that closed with no board mounted to the next board, once', async () => {
    dungeonRun.enter(RUN);
    // No board: the battle screen has the page
    await dungeonRun.leave();
    expect(dungeonRun.walk.get()).toBeNull();

    const closed: DungeonRunRecord[] = [];
    const detach = attachDungeonBoard(createBoard(closed, []));

    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({ id: 'run', status: 'left' });
    detach();

    // Said once: the next board hears nothing of it
    const again: DungeonRunRecord[] = [];

    attachDungeonBoard(createBoard(again, []))();
    expect(again).toEqual([]);
  });

  it('starts a board covered while a run is open, so the world is not built to be put away', () => {
    expect(readCovered(dungeonRun.walk.get())).toBe(false);
    dungeonRun.enter(RUN);
    expect(readCovered(dungeonRun.walk.get())).toBe(true);
  });

  it('answers a failed open as failed, not as inside', async () => {
    const failed: unknown[] = [];
    const detach = attachDungeonBoard(createBoard([], failed));

    answers.failOpen = true;
    await expect(dungeonRun.open(REF, ['a'])).resolves.toBe('failed');
    expect(failed).toHaveLength(1);

    answers.failOpen = false;
    await expect(dungeonRun.open(REF, ['a'])).resolves.toBe('busy');
    detach();
  });

  it('says a heal kept off the board only to the same run, never a later one', () => {
    const heal = { won: true, gold: 0, run: RUN, healed: true };

    // Kept while the battle screen has the page, said when the board comes back
    dungeonRun.enter(RUN);
    settleDungeonWalk(heal);

    const heard: string[] = [];

    attachDungeonBoard(createBoard([], [], heard))();
    expect(heard).toEqual(['healed']);

    // A heal kept for another run is dropped once this one is walked
    settleDungeonWalk({ ...heal, run: { ...RUN, id: 'other' } });
    dungeonRun.enter(RUN);

    const later: string[] = [];

    attachDungeonBoard(createBoard([], [], later))();
    expect(later).toEqual([]);
  });

  it('says an award won on the battle screen once the board comes back', () => {
    const run = { ...RUN, id: 'award-run' };

    dungeonRun.enter(run);
    settleDungeonWalk({ won: true, gold: 0, run, award: Awards.LoreleiDefeated });

    const heard: string[] = [];

    attachDungeonBoard(createBoard([], [], heard))();
    expect(heard).toEqual(['award']);
  });

  it('counts a milestone’s gold and cap toward the result', () => {
    const run = { ...RUN, id: 'milestone-run' };

    tallyMilestone(run, { gold: 20000, gift: { item: Items.BottleCap } });
    tallyMilestone(run, { gold: 40000, gift: { item: Items.BottleCap } });
    expect(dungeonTally.get()).toMatchObject({
      run: 'milestone-run',
      gold: 60000,
      items: [
        { item: Items.BottleCap, amount: 1 },
        { item: Items.BottleCap, amount: 1 },
      ],
    });
  });
});
