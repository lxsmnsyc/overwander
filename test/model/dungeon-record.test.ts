import { describe, expect, it } from 'vitest';
import { Depth } from '../../src/overworld/depth';
import {
  DUNGEON_WINDOW,
  DungeonKind,
  type DungeonRunRecord,
  RUN_IDLE_LIMIT,
  asDungeonRunRecord,
  canReopenRun,
  getDungeonKey,
  getDungeonWindow,
  getSeedKey,
  isRunIdle,
  isRunLive,
  readDungeonKey,
} from '../../src/model/dungeon-record';

const NOW = Date.UTC(2026, 10, 28, 13, 30);
const WINDOW = getDungeonWindow(DungeonKind.Hideout, NOW);
const KEY = getDungeonKey(1, DungeonKind.Hideout, Depth.Surface, -3, 7, 40);

function createRun(fields: Partial<DungeonRunRecord> = {}): DungeonRunRecord {
  const ref = fields.ref ?? { kind: DungeonKind.Hideout, key: KEY, cell: 40, windowAt: WINDOW };

  return {
    id: 'run',
    ref,
    floor: 0,
    status: 'active',
    party: ['a'],
    partner: null,
    seedKey: getSeedKey(ref),
    startedAt: NOW,
    updatedAt: NOW,
    beaten: [],
    ...fields,
  };
}

describe('the dungeon key', () => {
  it('reads generation, kind, layer, chunk and cell', () => {
    expect(KEY).toBe('1:1:0:-3,7:40');
    expect(readDungeonKey(KEY)).toEqual({
      generation: 1,
      kind: DungeonKind.Hideout,
      depth: Depth.Surface,
      chunkX: -3,
      chunkY: 7,
      cell: 40,
    });
  });

  it('refuses a string that names an entrance two ways or none', () => {
    expect(readDungeonKey('1:1:0:03,7:40')).toBeNull();
    expect(readDungeonKey('1:1:0:-0,7:40')).toBeNull();
    expect(readDungeonKey('1:1:0:3,7')).toBeNull();
    expect(readDungeonKey('1:1:0:3,7:40:x')).toBeNull();
    expect(readDungeonKey('')).toBeNull();
    // A key without its layer, or with one the world does not have
    expect(readDungeonKey('1:1:3,7:40')).toBeNull();
    expect(readDungeonKey('1:1:2:3,7:40')).toBeNull();
    expect(readDungeonKey('1:1:00:3,7:40')).toBeNull();
  });

  it('keys a cave entrance apart from the surface one on the same cell', () => {
    const cave = getDungeonKey(1, DungeonKind.Hideout, Depth.Cave, -3, 7, 40);

    expect(cave).not.toBe(KEY);
    expect(readDungeonKey(cave)?.depth).toBe(Depth.Cave);
  });

  it('seeds floors by entrance and window', () => {
    expect(getSeedKey({ kind: DungeonKind.Hideout, key: KEY, cell: 40, windowAt: 9 })).toBe(
      `${KEY}:9`,
    );
  });
});

describe('the window', () => {
  it('is three hours on the UTC clock', () => {
    expect(WINDOW).toBe(Date.UTC(2026, 10, 28, 12));
    expect(getDungeonWindow(DungeonKind.Lair, WINDOW + DUNGEON_WINDOW - 1)).toBe(WINDOW);
    expect(getDungeonWindow(DungeonKind.Lair, WINDOW + DUNGEON_WINDOW)).toBe(
      WINDOW + DUNGEON_WINDOW,
    );
  });

  it('is always 0 for the Endless Stair, so a climb stays live while written to', () => {
    expect(getDungeonWindow(DungeonKind.EndlessStair, NOW)).toBe(0);
    expect(getDungeonWindow(DungeonKind.EndlessStair, NOW + 10 * DUNGEON_WINDOW)).toBe(0);
    const climb = createRun({
      ref: { kind: DungeonKind.EndlessStair, key: KEY, cell: 40, windowAt: 0 },
    });

    expect(
      isRunLive({ ...climb, updatedAt: NOW + 10 * DUNGEON_WINDOW }, NOW + 10 * DUNGEON_WINDOW),
    ).toBe(true);
  });

  it('never ends a run when it turns over', () => {
    const later = WINDOW + DUNGEON_WINDOW + 60_000;
    const run = createRun({ updatedAt: later - RUN_IDLE_LIMIT });

    expect(getDungeonWindow(DungeonKind.Hideout, later)).not.toBe(run.ref.windowAt);
    expect(isRunLive(run, later)).toBe(true);
    expect(isRunLive(run, later + 1)).toBe(false);
  });
});

describe('the idle rule', () => {
  it('ends an active run with no write for longer than the limit', () => {
    const run = createRun();

    expect(isRunIdle(run, NOW + RUN_IDLE_LIMIT)).toBe(false);
    expect(isRunIdle(run, NOW + RUN_IDLE_LIMIT + 1)).toBe(true);
    expect(isRunLive(run, NOW + RUN_IDLE_LIMIT + 1)).toBe(false);
  });

  it('never calls an ended run idle', () => {
    expect(isRunIdle(createRun({ status: 'failed' }), NOW + 2 * RUN_IDLE_LIMIT)).toBe(false);
  });

  it('ends the Endless Stair by idleness alone', () => {
    const climb = createRun({
      ref: { kind: DungeonKind.EndlessStair, key: KEY, cell: 40, windowAt: 0 },
    });

    expect(isRunLive(climb, NOW + RUN_IDLE_LIMIT)).toBe(true);
    expect(isRunLive(climb, NOW + RUN_IDLE_LIMIT + 1)).toBe(false);
  });
});

describe('reopening', () => {
  it('opens a gate with no run', () => {
    expect(canReopenRun(null, NOW)).toBe('open');
  });

  it('is busy while a live run stands', () => {
    expect(canReopenRun(createRun(), NOW)).toBe('busy');
  });

  it('reopens a failed or left run in the same window', () => {
    expect(canReopenRun(createRun({ status: 'failed' }), NOW)).toBe('open');
    expect(canReopenRun(createRun({ status: 'left' }), NOW)).toBe('open');
  });

  it('reopens over an idle run', () => {
    expect(canReopenRun(createRun(), NOW + RUN_IDLE_LIMIT + 1)).toBe('open');
  });

  it('is busy while a run from an earlier window still climbs', () => {
    const later = WINDOW + DUNGEON_WINDOW;

    expect(canReopenRun(createRun({ updatedAt: later }), later)).toBe('busy');
    expect(canReopenRun(createRun({ updatedAt: later }), later + RUN_IDLE_LIMIT + 1)).toBe('open');
  });

  it('opens over a run cleared or failed in an earlier window', () => {
    const later = WINDOW + DUNGEON_WINDOW;

    expect(canReopenRun(createRun({ status: 'cleared', updatedAt: later }), later)).toBe('open');
    expect(canReopenRun(createRun({ status: 'failed', updatedAt: later }), later)).toBe('open');
  });

  it('keeps a cleared gate shut until the window turns', () => {
    const cleared = createRun({ status: 'cleared' });

    expect(canReopenRun(cleared, WINDOW + DUNGEON_WINDOW - 1)).toBe('cleared');
    expect(canReopenRun(cleared, WINDOW + DUNGEON_WINDOW)).toBe('open');
  });
});

describe('the stored run', () => {
  it('reads back what it was written as', () => {
    const run = createRun({ floor: 2, party: ['a', 'b'], beaten: ['2:1:0'], partner: 4 });

    expect(asDungeonRunRecord(run)).toEqual(run);
  });

  it('reads junk as an empty active run', () => {
    const run = asDungeonRunRecord(null);

    expect(run.status).toBe('active');
    expect(run.party).toEqual([]);
    expect(run.partner).toBeNull();
    expect(run.seedKey).toBe(':0');
  });

  it('derives the seed key rather than trusting a stored one', () => {
    const run = asDungeonRunRecord({ ...createRun(), seedKey: 'forged' });

    expect(run.seedKey).toBe(`${KEY}:${WINDOW}`);
  });
});
