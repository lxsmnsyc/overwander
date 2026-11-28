import { describe, expect, it, vi } from 'vitest';
import { DungeonKind, type DungeonRef } from '../../../src/model/dungeon-record';

const readDungeonRun = vi.hoisted(() => vi.fn());

vi.mock('../../../src/auth/dungeon', () => ({ readDungeonRun }));
vi.mock('../../../src/auth/stops', () => ({
  enterStop: vi.fn().mockResolvedValue(null),
  claimStopReward: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../../src/auth/raids', () => ({
  RaidAction: { Host: 0, Join: 1, Rejoin: 2 },
  canJoinRaids: vi.fn().mockResolvedValue(true),
  getRaidKindAt: () => null,
  peekRaid: vi.fn(),
}));
vi.mock('../../../src/game/overworld/challengers', () => ({
  default: () => null,
  championGate: () => '',
  eliteGate: () => '',
  frontierGate: () => '',
}));

const { createStore } = await import('../../../src/game/store');
const {
  default: createBoardInteractions,
  Opening,
  getOpened,
} = await import('../../../src/game/overworld/interact');
const { default: Landmark } = await import('../../../src/data/overworld/landmark');
const { PLAYER_CELL } = await import('../../../src/game/overworld/board-metrics');

const REF: DungeonRef = { kind: DungeonKind.Hideout, key: '1:1:0:3,4:5', cell: 5, windowAt: 0 };
const CHUNK = { x: 3, y: 4 };

function interactions(
  at: number,
  dungeonAt?: (chunk: unknown, cell: number) => DungeonRef | null,
): ReturnType<typeof createBoardInteractions> {
  const board = {
    at: (index: number) => (index === at ? { snapshot: { chunk: CHUNK }, cell: 5 } : null),
    spawns: new Map(),
    landmarks: new Map([[at, Landmark.TeamRocket]]),
    phenomena: new Map(),
  };
  const acts = createBoardInteractions({
    user: () => ({ uid: 'me', email: null, displayName: null }),
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    walk: { x: createStore(100), y: createStore(100), depth: createStore(0) } as never,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    windows: {
      spent: createStore<Set<string>>(new Set()),
      picked: createStore<Set<string>>(new Set()),
      dug: createStore<Set<string>>(new Set()),
      askForWindow: () => {},
      forgetClaims: () => {},
    } as never,
    setEncounter: () => {},
    setDialog: () => {},
    setBattle: () => {},
    setRaid: () => {},
    touchRecords: () => {},
    remark: () => {},
    announce: () => {},
    tookEgg: () => {},
    dungeonAt,
  });

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  acts.attach({ view: () => board as never, talk: () => {}, recheck: () => {} });
  return acts;
}

describe('a dungeon entrance', () => {
  it('opens the entry with the run to resume', async () => {
    const at = PLAYER_CELL + 1;
    const run = { id: 'run-1', status: 'active' };
    const asked: unknown[] = [];

    readDungeonRun.mockResolvedValueOnce(run);

    const acts = interactions(at, (chunk, cell) => {
      asked.push([chunk, cell]);
      return REF;
    });

    acts.reach(at);
    await vi.waitFor(() => {
      expect(getOpened(acts.opened.get(), Opening.Dungeon)?.entry).toEqual({
        ref: REF,
        run,
        state: 'resume',
      });
    });
    expect(asked).toEqual([[CHUNK, 5]]);
  });

  it('shows a gate cleared this window as cleared', async () => {
    const at = PLAYER_CELL + 1;

    readDungeonRun.mockResolvedValueOnce({ id: 'run-1', status: 'cleared' });

    const acts = interactions(at, () => REF);

    acts.reach(at);
    await vi.waitFor(() => {
      expect(getOpened(acts.opened.get(), Opening.Dungeon)?.entry.state).toBe('cleared');
    });
  });

  it('leaves a landmark no dungeon claims to its own flow', async () => {
    const at = PLAYER_CELL + 1;
    const acts = interactions(at, () => null);

    acts.reach(at);
    await vi.waitFor(() => {
      expect(acts.busy.get()).toBe(false);
    });
    expect(getOpened(acts.opened.get(), Opening.Dungeon)).toBeNull();
    expect(readDungeonRun).not.toHaveBeenCalled();
  });
});
