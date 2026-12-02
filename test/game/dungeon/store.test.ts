import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Direction } from '../../../src/data/overworld/dungeon-floors';
import Awards from '../../../src/data/ids/awards';
import { Items } from '../../../src/data/ids/items';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
} from '../../../src/model/dungeon-record';
import { type Floor, type FloorDoorKind, FloorTile } from '../../../src/overworld/dungeon/floor';
import type { PositionRecord } from '../../../src/model/position-record';
import type { FakeRuns } from '../../dungeon/fake-runs';
import type { DungeonDeps } from '../../../src/game/dungeon/store';

const held = vi.hoisted(() => ({
  runs: null as FakeRuns | null,
  started: [] as string[],
  /** Answer a start with `'beaten'`, as for a fight whose settle answer never arrived */
  beaten: false,
  /** Answer a start with `'refused'`, failing the run as a fight nobody settled does */
  refuse: false,
  /** How many clear calls fail, after the fake server has cleared the run */
  clearFailures: 0,
  clears: 0,
  /** What a climb answers it paid, as an Endless Stair milestone does */
  prize: null as DungeonClearPrize | null,
  /** The award a `'beaten'` start answers its settled win hung */
  award: null as Awards | null,
}));

function getRuns(): FakeRuns {
  if (held.runs == null) {
    throw new Error('no fake runs');
  }
  return held.runs;
}

vi.mock('../../../src/auth/dungeon', () => ({
  openDungeonRun: async (...args: Parameters<FakeRuns['openDungeonRun']>) =>
    getRuns().openDungeonRun(...args),
  readDungeonRun: async (ref: DungeonRef) => getRuns().readDungeonRun(ref),
  advanceDungeonRun: async (id: string) => {
    const answer = await getRuns().advanceDungeonRun(id);

    return held.prize == null || answer === 'refused' ? answer : { ...answer, prize: held.prize };
  },
  dropDungeonRun: async (id: string) => getRuns().dropDungeonRun(id),
  clearDungeonRun: async (id: string) => {
    held.clears += 1;

    const answer = await getRuns().clearDungeonRun(id);

    if (held.clearFailures > 0) {
      held.clearFailures -= 1;
      throw new Error('the answer never arrived');
    }
    return answer;
  },
  leaveDungeonRun: async (id: string) => getRuns().leaveDungeonRun(id),
  claimDungeonStash: async (id: string, stash: string) => getRuns().claimDungeonStash(id, stash),
  startDungeonFight: async (run: string, foe: string) => {
    held.started.push(foe);
    if (held.refuse) {
      await getRuns().failDungeonRun(run);
      return 'refused';
    }
    if (held.beaten) {
      await getRuns().markDungeonFoeBeaten(run, foe);
      return held.award == null ? 'beaten' : { beaten: 'beaten' as const, award: held.award };
    }
    return Promise.resolve({ battle: `battle-${held.started.length}` });
  },
}));
vi.mock('../../../src/auth/eggs', () => ({ walk: vi.fn().mockResolvedValue(null) }));
vi.mock('../../../src/auth/field-moves', () => ({
  useDig: vi.fn().mockResolvedValue(null),
  useTeleport: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../../src/auth/sight', () => ({
  default: () => ({
    strangers: null,
    stand: () => {},
    setCharset: () => {},
    plan: () => {},
    setSeen: () => {},
    close: () => {},
  }),
}));

const { createFakeRuns } = await import('../../dungeon/fake-runs');
const { corridorFixture } = await import('../../dungeon/fixture-floors');
const { default: createDungeonStore } = await import('../../../src/game/dungeon/store');
const { default: readDungeonEntry } = await import('../../../src/game/dungeon/entry');
const { default: createBoardWalk } = await import('../../../src/game/overworld/walk');
const { SAVE_DELAY } = await import('../../../src/game/overworld/board-metrics');
const { registerPuzzle } = await import('../../../src/overworld/dungeon/puzzles/index');
const { registerRunFloor } = await import('../../../src/overworld/dungeon/run-floor');
const {
  cellAt,
  createCountingPuzzle,
  crackedFixture,
  drawGuardedFloor,
  guardedFixture,
  hordeFixture,
  puzzleFixture,
} = await import('./floors');

const REF: DungeonRef = { kind: DungeonKind.Hideout, key: '1:1:0:0,0:5', cell: 5, windowAt: 0 };

type Store = ReturnType<typeof createDungeonStore>;

interface Harness {
  store: Store;
  runs: FakeRuns;
  /** What the engage form answers */
  answer: { take: boolean };
  engaged: string[];
  fights: string[];
  notices: string[];
  /** Each milestone notice, as its floor and prize */
  milestones: { floor: number; prize: DungeonClearPrize }[];
  found: number;
  closed: string[];
}

function setUp(
  floor: (run: DungeonRunRecord) => Floor,
  fieldMoves?: DungeonDeps['fieldMoves'],
): Harness {
  const runs = createFakeRuns({
    catches: ['a', 'b'],
    floor,
    stash: () => [{ item: 1, amount: 1 }],
  });
  const harness: Omit<Harness, 'store'> = {
    runs,
    answer: { take: true },
    engaged: [],
    fights: [],
    notices: [],
    milestones: [],
    found: 0,
    closed: [],
  };

  held.runs = runs;
  held.started = [];
  held.beaten = false;
  held.refuse = false;
  held.clearFailures = 0;
  held.clears = 0;
  held.prize = null;
  held.award = null;
  registerRunFloor(REF.kind, floor);

  const store = createDungeonStore({
    fieldMoves,
    engage: async (foe) => {
      harness.engaged.push(foe.id);
      return Promise.resolve(harness.answer.take);
    },
    fight: (battle) => {
      harness.fights.push(battle.dungeon?.foe ?? '');
    },
    found: (items) => {
      harness.found += items.length;
    },
    notify: (notice) => {
      harness.notices.push(notice.kind === 'refused' ? `refused:${notice.action}` : notice.kind);
      if (notice.kind === 'milestone') {
        harness.milestones.push({ floor: notice.floor, prize: notice.prize });
      }
    },
    closed: (run) => {
      harness.closed.push(run.status);
    },
  });

  return Object.assign(harness, { store });
}

/** Let the fake server's answers land */
async function settle(): Promise<void> {
  for (let tick = 0; tick < 10; tick++) {
    await Promise.resolve();
  }
}

async function walkSteps(store: Store, ways: Direction[]): Promise<void> {
  for (const way of ways) {
    store.step(way);
    await settle();
  }
}

/** Win the fight with a foe as dungeon-fights would: mark it and hand the store the answer */
async function winFight(harness: Harness, foe: string): Promise<void> {
  const walk = harness.store.walk.get();

  if (walk == null) {
    throw new Error('not in a run');
  }

  const run = await harness.runs.markDungeonFoeBeaten(walk.run.id, foe);

  if (run === 'refused') {
    throw new Error('refused');
  }
  harness.store.fought({ won: true, gold: 0, run });
}

const EAST: Direction[] = [1, 1, 1, 1, 1, 1, 1];

/** The corridor fixture with its trainer made the boss and no stairs */
function createBossFloor(): Floor {
  const floor = corridorFixture();

  return { ...floor, stairs: null, foes: [{ ...floor.foes[0], tier: 'boss' }] };
}

/** The corridor fixture with a lock in its corridor at x 8 and its key on the given cell */
function createLockedFloor(key: number): Floor {
  const floor = corridorFixture();
  const tiles = floor.tiles.slice();

  tiles[cellAt(8, 4)] = FloorTile.Door;
  return {
    ...floor,
    tiles,
    doors: [
      { id: 'l', kind: 'lock', room: 1, cells: [cellAt(8, 4)], pair: 'k' },
      { id: 'k', kind: 'key', room: 0, cells: [key], pair: 'l' },
    ],
  };
}

describe('createDungeonStore', () => {
  it('opens a run and stands on the floor entry', async () => {
    const { store } = setUp(corridorFixture);

    expect(await store.open(REF, ['a'])).toBeNull();
    expect(store.walk.get()?.cell).toBe(corridorFixture().entry);
    expect(store.walk.get()?.run.floor).toBe(0);
  });

  it('opens the blocks the party clears once its read settles, and keeps them shut if it fails', async () => {
    const cleared = setUp(corridorFixture, async () => Promise.resolve(new Set(['cut'] as const)));

    await cleared.store.open(REF, ['a']);
    await settle();
    expect(cleared.store.walk.get()?.fieldMoves.has('cut')).toBe(true);

    const failed = setUp(corridorFixture, async () => Promise.reject(new Error('no party')));

    await failed.store.open(REF, ['a']);
    await settle();
    expect(failed.store.walk.get()?.fieldMoves.size).toBe(0);
  });

  it('applies a late read on a later floor of the same run, seeds the next floor from it, and ignores another run', async () => {
    const reads: ((moves: ReadonlySet<FloorDoorKind>) => void)[] = [];
    const harness = setUp(
      corridorFixture,
      async () =>
        new Promise((resolve) => {
          reads.push(resolve);
        }),
    );
    const { store } = harness;

    await store.open(REF, ['a']);

    const run = store.walk.get()?.run;

    if (run == null) {
      throw new Error('not in a run');
    }
    // Another floor is entered before the read settles
    store.enter(run);
    reads[0](new Set(['smash']));
    await settle();
    expect(store.walk.get()?.fieldMoves.has('smash')).toBe(true);

    // The next floor stands with what the run's read settled, while its own read is out
    store.enter(run);
    expect(store.walk.get()?.fieldMoves.has('smash')).toBe(true);

    // Another run's read, settling late, changes nothing of this walk
    store.enter({ ...run, id: 'other' });
    expect(store.walk.get()?.fieldMoves.size).toBe(0);
    reads[1](new Set(['cut']));
    await settle();
    expect(store.walk.get()?.fieldMoves.size).toBe(0);
  });

  it('says a key picked up on its cell', async () => {
    const harness = setUp(() => createLockedFloor(cellAt(4, 4)));
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, [1, 1, 1]);
    expect(harness.notices).toEqual(['key_taken']);
  });

  it('says why a shut lock holds, once for each bump streak', async () => {
    const harness = setUp(() => createLockedFloor(cellAt(4, 6)));
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, [1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(harness.notices).toEqual(['blocked']);

    // Moving away and bumping again says it again
    await walkSteps(store, [3, 1, 1]);
    expect(harness.notices).toEqual(['blocked', 'blocked']);
  });

  it('passes on the server refusing an open', async () => {
    const { store } = setUp(corridorFixture);

    await store.open(REF, ['a']);
    expect(await store.open(REF, ['b'])).toBe('busy');
  });

  it('engages a trainer once on sight and never twice', async () => {
    const harness = setUp(corridorFixture);
    const { store } = harness;

    harness.answer.take = false;
    await store.open(REF, ['a']);

    // Along the room and down the corridor into the trainer's sight at x 9
    await walkSteps(store, EAST);
    expect(store.walk.get()?.cell).toBe(cellAt(9, 4));
    expect(harness.engaged).toEqual(['0:1:0']);

    // Out of sight and back in: the trainer stays quiet
    await walkSteps(store, [3, 3, 1, 1]);
    expect(harness.engaged).toEqual(['0:1:0']);
    expect(held.started).toEqual([]);
  });

  it('starts the fight the player takes and holds the walk until it settles', async () => {
    const harness = setUp(corridorFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, EAST);
    expect(held.started).toEqual(['0:1:0']);
    expect(harness.fights).toEqual(['0:1:0']);

    // Nothing walks during the fight, and the foe is not beaten before the answer
    expect(store.step(1).moved).toBe(false);
    expect(store.walk.get()?.beaten.size).toBe(0);

    await winFight(harness, '0:1:0');
    expect(store.walk.get()?.beaten.has('0:1:0')).toBe(true);
    expect(store.walk.get()?.fighting).toBeNull();

    // Past the beaten trainer into the second room, and no second engage
    await walkSteps(store, [1, 1, 1, 1]);
    expect(store.walk.get()?.cell).toBe(cellAt(13, 4));
    expect(harness.engaged).toEqual(['0:1:0']);
  });

  it('ends the run on a lost fight', async () => {
    const harness = setUp(corridorFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, EAST);

    const run = store.walk.get()?.run;

    if (run == null) {
      throw new Error('not in a run');
    }

    const failed = await harness.runs.failDungeonRun(run.id);

    store.fought({ won: false, gold: 0, run: failed });
    expect(store.walk.get()).toBeNull();
    expect(harness.closed).toEqual(['failed']);
  });

  it('clears the run when a boss answers beaten on a floor with no stairs', async () => {
    const harness = setUp(createBossFloor);
    const { store } = harness;

    await store.open(REF, ['a']);
    held.beaten = true;
    await walkSteps(store, EAST);
    await settle();
    expect(held.started).toEqual(['0:1:0']);
    expect(store.walk.get()).toBeNull();
    expect(harness.closed).toEqual(['cleared']);
  });

  it('says the award of a win a start settled, and marks the foe beaten', async () => {
    const harness = setUp(createBossFloor);
    const { store } = harness;

    await store.open(REF, ['a']);
    held.beaten = true;
    held.award = Awards.LoreleiDefeated;
    await walkSteps(store, EAST);
    await settle();
    expect(harness.notices).toContain('award');
    expect(harness.closed).toEqual(['cleared']);
  });

  it('asks a failed clear once more at once, then on the next step', async () => {
    const harness = setUp(createBossFloor);
    const { store } = harness;

    await store.open(REF, ['a']);
    held.beaten = true;
    held.clearFailures = 2;
    await walkSteps(store, EAST);
    await settle();
    expect(held.clears).toBe(2);
    expect(store.walk.get()).not.toBeNull();

    store.step(3);
    await settle();
    expect(held.clears).toBe(3);
    expect(store.walk.get()).toBeNull();
    expect(harness.closed).toEqual(['cleared']);
  });

  it('asks a pending clear once when resuming a run the server cleared', async () => {
    const harness = setUp(createBossFloor);
    const { store } = harness;

    await store.open(REF, ['a']);
    held.beaten = true;
    held.clearFailures = 2;
    await walkSteps(store, EAST);
    await settle();

    // Resumed before any action asks again: the server has the run cleared
    expect(await store.resume(REF)).toBe(false);
    expect(store.walk.get()).toBeNull();
    expect(held.clears).toBe(3);
    expect(harness.closed).toEqual(['cleared']);
    expect(await store.resume(REF)).toBe(false);
    expect(held.clears).toBe(3);
  });

  it('closes the layer when a refused start has ended the run', async () => {
    const harness = setUp(corridorFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    held.refuse = true;
    await walkSteps(store, EAST);
    await settle();
    expect(store.walk.get()).toBeNull();
    expect(harness.closed).toEqual(['failed']);
    expect(harness.notices).toEqual([]);
  });

  it('engages a horde on contact', async () => {
    const harness = setUp(hordeFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, [...EAST, 1, 1, 1, 1, 1]);
    expect(store.walk.get()?.cell).toBe(cellAt(14, 4));
    expect(harness.engaged).toEqual([]);

    // The horde's cell is walked into, which holds the step and engages
    await walkSteps(store, [1]);
    expect(store.walk.get()?.cell).toBe(cellAt(14, 4));
    expect(harness.engaged).toEqual(['0:1:0']);
    expect(held.started).toEqual(['0:1:0']);
  });

  it('refuses the stairs until the guard is beaten, then climbs to the next entry', async () => {
    const harness = setUp(guardedFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, EAST);
    await winFight(harness, '0:1:0');

    // Through the trainer's room to the stairs at (17, 6)
    await walkSteps(store, [1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
    expect(store.walk.get()?.cell).toBe(cellAt(17, 6));
    expect(harness.notices).toContain('guarded');
    expect(store.walk.get()?.run.floor).toBe(0);

    await winFight(harness, '0:1:1');
    await walkSteps(store, [0, 2]);
    expect(store.walk.get()?.run.floor).toBe(1);
    expect(store.walk.get()?.cell).toBe(corridorFixture().entry);
    expect(store.walk.get()?.beaten.size).toBe(0);
  });

  it('says a climb that paid as a milestone notice, and walks the run without the prize', async () => {
    const harness = setUp(guardedFixture);
    const { store } = harness;
    const prize: DungeonClearPrize = { gold: 20000, gift: { item: Items.BottleCap } };

    held.prize = prize;
    await store.open(REF, ['a']);
    await walkSteps(store, EAST);
    await winFight(harness, '0:1:0');
    await walkSteps(store, [1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
    await winFight(harness, '0:1:1');
    await walkSteps(store, [0, 2]);

    expect(harness.milestones).toEqual([{ floor: 2, prize }]);
    expect(store.walk.get()?.run.floor).toBe(1);
    expect(store.walk.get()?.run).not.toHaveProperty('prize');
  });

  it('claims a stash once, on the server answer', async () => {
    const harness = setUp(corridorFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, EAST);
    await winFight(harness, '0:1:0');
    await walkSteps(store, [1, 1, 1, 1, 1, 1, 1, 1, 0, 0]);
    expect(store.walk.get()?.cell).toBe(cellAt(17, 2));
    expect(harness.found).toBe(1);
    expect(store.walk.get()?.claimed.has('0:1:stash')).toBe(true);

    // Off and back on: spent, so nothing is asked of the server again
    await walkSteps(store, [2, 0]);
    expect(harness.found).toBe(1);
    expect(harness.notices).not.toContain('taken');
  });

  it('keeps a puzzle room walked back into, and resets it on a new visit to the floor', async () => {
    registerPuzzle(createCountingPuzzle());

    const { store } = setUp(puzzleFixture);

    await store.open(REF, ['a']);
    await walkSteps(store, [...EAST, 1, 1, 1, 1]);
    expect(store.walk.get()?.puzzle?.state.extra).toBe(0);

    await walkSteps(store, [1, 3]);
    expect(store.walk.get()?.puzzle?.state.extra).toBe(2);

    await walkSteps(store, [3, 1]);
    expect(store.walk.get()?.puzzle?.state.extra).toBe(2);

    // Back on the floor from its entry (the stairs): every room starts afresh
    expect(await store.resume(REF)).toBe(true);
    await walkSteps(store, [...EAST, 1, 1, 1, 1]);
    expect(store.walk.get()?.puzzle?.state.extra).toBe(0);
  });

  it('drops the run a floor when the walker falls through a cracked tile, and walks the floor below', async () => {
    const harness = setUp(crackedFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await getRuns().advanceDungeonRun(store.walk.get()?.run.id ?? '');
    expect(await store.resume(REF)).toBe(true);
    expect(store.walk.get()?.run.floor).toBe(1);

    // Onto the tile, off it (it breaks), and back onto it
    await walkSteps(store, [...EAST, 1, 1, 1, 1, 1]);
    expect(store.walk.get()?.puzzle?.state.player).toBe(cellAt(14, 4));
    await walkSteps(store, [1, 3]);
    await settle();

    const now = store.walk.get();

    expect(now?.run.floor).toBe(0);
    expect(now?.run.status).toBe('active');
    expect(now?.cell).toBe(crackedFixture().entry);
    expect(now?.puzzle).toBeNull();
    expect(harness.notices).toEqual(['fell']);
  });

  it('resets floor 0 to its entry when the walker falls, since there is no floor below', async () => {
    const harness = setUp(crackedFixture);
    const { store } = harness;

    await store.open(REF, ['a']);
    await walkSteps(store, [...EAST, 1, 1, 1, 1, 1, 1, 3]);
    await settle();

    const now = store.walk.get();

    expect(now?.run.floor).toBe(0);
    expect(now?.cell).toBe(crackedFixture().entry);
    expect(now?.puzzle).toBeNull();
    expect(harness.notices).toEqual(['fell']);
  });

  it('restores the floor entry after a reload, never mid-puzzle', async () => {
    registerPuzzle(createCountingPuzzle());

    const harness = setUp(puzzleFixture);

    await harness.store.open(REF, ['a']);
    await walkSteps(harness.store, [...EAST, 1, 1, 1, 1, 1]);
    expect(harness.store.walk.get()?.puzzle).not.toBeNull();

    // A reload is a new store reading the same server
    const entry = await readDungeonEntry(REF);

    expect(entry.state).toBe('resume');

    const reloaded = createDungeonStore({
      engage: async () => Promise.resolve(false),
      fight: () => {},
      found: () => {},
      notify: () => {},
      closed: () => {},
    });

    expect(await reloaded.resume(REF)).toBe(true);
    expect(reloaded.walk.get()?.cell).toBe(puzzleFixture().entry);
    expect(reloaded.walk.get()?.puzzle).toBeNull();
  });

  it('restores a climbed floor and its beaten foes after a reload', async () => {
    const harness = setUp(drawGuardedFloor);
    const { store } = harness;

    // Up to floor 1, then a fight won there
    await store.open(REF, ['a']);
    await walkSteps(store, EAST);
    await winFight(harness, '0:1:0');
    await winFight(harness, '0:1:1');
    await walkSteps(store, [1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
    expect(store.walk.get()?.run.floor).toBe(1);
    await walkSteps(store, [1, 1, 1]);

    const floorOne = store.walk.get()?.floor;

    await winFight(harness, '1:1:0');

    // A new store reading the same server
    const reloaded = createDungeonStore({
      engage: async () => Promise.resolve(false),
      fight: () => {},
      found: () => {},
      notify: () => {},
      closed: () => {},
    });

    expect(await reloaded.resume(REF)).toBe(true);

    const walk = reloaded.walk.get();

    expect(walk?.run.floor).toBe(1);
    expect(walk?.cell).toBe(floorOne?.entry);
    expect(walk?.run.beaten).toEqual(['1:1:0']);
    expect([...(walk?.beaten ?? [])]).toEqual(['1:1:0']);
  });

  it('reads the field moves once, for the run it enters', async () => {
    const asked: string[] = [];

    setUp(corridorFixture);

    const store = createDungeonStore({
      fieldMoves: (run) => {
        asked.push(run.id);
        return new Set(['cut']);
      },
      engage: async () => Promise.resolve(false),
      fight: () => {},
      found: () => {},
      notify: () => {},
      closed: () => {},
    });

    await store.open(REF, ['a']);
    await walkSteps(store, [1, 1]);
    expect(asked).toHaveLength(1);
    expect(store.walk.get()?.fieldMoves.has('cut')).toBe(true);
  });

  it('leaves the run and offers a fresh one at the entrance', async () => {
    const harness = setUp(corridorFixture);

    await harness.store.open(REF, ['a']);
    await harness.store.leave();
    expect(harness.store.walk.get()).toBeNull();
    expect(harness.closed).toEqual(['left']);
    expect((await readDungeonEntry(REF)).state).toBe('open');
  });
});

describe('the world position', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is unchanged by walking a floor', async () => {
    const AT: PositionRecord = {
      player: 'me',
      chunkX: 2,
      chunkY: 3,
      cellX: 4,
      cellY: 5,
      depth: 0,
      movedAt: 1,
    };
    const saved: number[][] = [];
    const positions: PositionRecord[] = [];
    const harness = setUp(corridorFixture);
    const world = createBoardWalk({
      uid: () => 'me',
      elsewhere: () => null,
      takeWalk: () => {},
      standHere: () => {},
      setPosition: (at) => {
        positions.push(at);
      },
      settleWalk: async (chunkX, chunkY, cellX, cellY) => {
        saved.push([chunkX, chunkY, cellX, cellY]);
        return Promise.resolve(null);
      },
      setFieldMoves: () => {},
      found: () => {},
      failed: () => {},
    });
    const ground = {
      ground: { role: () => 'ground', biome: () => 0 },
      landmarks: new Set<number>(),
      decorations: new Set<number>(),
      walls: new Set<number>(),
      underground: false,
    };

    // The board holds the world walk while a run is open
    world.attach({
      buddy: () => null,
      view: () => ground,
      engaged: () => harness.store.walk.get() != null,
      holdsSomething: () => false,
      withinReach: () => false,
      reach: () => {},
      askForWindow: () => {},
    });
    world.place(AT);

    const x = world.x.get();
    const y = world.y.get();

    harness.answer.take = false;
    await harness.store.open(REF, ['a']);
    for (const way of [1, 1, 1, 1, 0, 2, 3] as const) {
      harness.store.step(way);
      world.stepBy([[1, 0]]);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    }
    await vi.advanceTimersByTimeAsync(SAVE_DELAY * 10);

    expect(harness.store.walk.get()?.cell).not.toBe(corridorFixture().entry);
    expect(world.x.get()).toBe(x);
    expect(world.y.get()).toBe(y);
    expect(saved).toEqual([]);
    expect(positions).toEqual([]);
  });
});
