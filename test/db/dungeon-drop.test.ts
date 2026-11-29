import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import { Items } from '../../src/data/ids/items';
import {
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  RUN_IDLE_LIMIT,
  getDungeonKey,
} from '../../src/model/dungeon-record';
import { readRefusal } from '../../src/model/refusal';
import { WORLD_GENERATION } from '../../src/overworld/current';
import { Depth } from '../../src/overworld/depth';
import { ladderFloor } from '../../src/overworld/dungeon/floor';
import { registerRunFloor } from '../../src/overworld/dungeon/run-floor';
import {
  advanceDungeonRun,
  claimDungeonStash,
  dropDungeonRun,
  markDungeonFoeBeaten,
  openDungeonRun,
  readDungeonRun,
  registerDungeonStash,
} from '../../src/server/dungeons';
import { corridorFixture } from '../dungeon/fixture-floors';

/**
 * Falling a floor, against the real tables: the run stays live with its
 * party locked, never goes below floor 0, un-beats no foe, pays nothing,
 * and is another player's to refuse.
 */

let player: Actor;
let rival: Actor;

const NOW = Date.UTC(2026, 10, 28, 13);
const GUARD = '1:0:0';

/** Floor 0 is the corridor fixture (a stash, stairs, no guard); floor 1 a ladder with a guard; floor 2 the boss */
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

function createRef(cell: number): DungeonGate {
  const kind = DungeonKind.Lair;

  return { kind, key: getDungeonKey(WORLD_GENERATION, kind, Depth.Surface, 4, -2, cell), cell };
}

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql(caughtRow(id, owner))}`;
}

async function readLock(id: string): Promise<string | null> {
  const rows = await sql`select dungeon_run from caught where id = ${id}`;
  const run: unknown = rows.at(0)?.dungeon_run;

  return typeof run === 'string' ? run : null;
}

async function open(ref: DungeonGate, party: string[]): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(player.uid, ref, party, null, NOW);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** The refusal code a call throws, or null when it does not throw one */
async function readThrown(call: Promise<unknown>): Promise<string | null> {
  try {
    await call;
  } catch (error) {
    return readRefusal(error)?.code ?? null;
  }
  return null;
}

beforeAll(async () => {
  registerData();
  registerRunFloor(DungeonKind.Lair, drawFloor);
  registerDungeonStash(DungeonKind.Lair, () => [{ item: Items.LonelyMint, amount: 1 }]);
  await clearAll();
  player = await actor('drop-player');
  rival = await actor('drop-rival');
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from caught where id like 'dd-%'`;
  await sql`delete from bag_items`;
});

describe('dropping a floor', () => {
  it('drops one floor and keeps the run and its lock', async () => {
    await plant('dd-a', player.uid);

    const run = await open(createRef(1), ['dd-a']);

    await advanceDungeonRun(player.uid, run.id, NOW);

    const dropped = await dropDungeonRun(player.uid, run.id, NOW + 1000);

    expect(dropped).toMatchObject({ id: run.id, status: 'active', floor: 0 });
    expect(await readDungeonRun(player.uid, createRef(1), NOW + 1000)).toMatchObject({
      status: 'active',
      floor: 0,
    });
    expect(await readLock('dd-a')).toBe(run.id);
  });

  it('never goes below floor 0 and never ends the run', async () => {
    await plant('dd-a', player.uid);

    const run = await open(createRef(1), ['dd-a']);

    for (let fall = 0; fall < 3; fall++) {
      expect(await dropDungeonRun(player.uid, run.id, NOW)).toMatchObject({
        status: 'active',
        floor: 0,
      });
    }
    expect(await readLock('dd-a')).toBe(run.id);
  });

  it('puts the guards of the floor fallen to in beaten, as the stairs were climbed past them', async () => {
    await plant('dd-a', player.uid);

    const run = await open(createRef(1), ['dd-a']);

    await advanceDungeonRun(player.uid, run.id, NOW);
    await markDungeonFoeBeaten(player.uid, run.id, GUARD, NOW);
    expect(await advanceDungeonRun(player.uid, run.id, NOW)).toMatchObject({
      floor: 2,
      beaten: [],
    });

    const dropped = await dropDungeonRun(player.uid, run.id, NOW);

    expect(dropped).toMatchObject({ floor: 1, status: 'active', beaten: [GUARD] });
    expect(await readDungeonRun(player.uid, createRef(1), NOW)).toMatchObject({
      floor: 1,
      beaten: [GUARD],
    });
  });

  it('pays nothing, and a stash stays taken however often the walker falls to its floor', async () => {
    await plant('dd-a', player.uid);

    const run = await open(createRef(1), ['dd-a']);

    await advanceDungeonRun(player.uid, run.id, NOW);

    const before = await sql`select count(*)::int as paid from dungeon_paid`;

    await dropDungeonRun(player.uid, run.id, NOW);
    expect(await sql`select count(*)::int as paid from dungeon_paid`).toEqual(before);

    const first = await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW);
    const second = await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW);

    expect(first).not.toBe('refused');
    expect(second).toBe('taken');
    await dropDungeonRun(player.uid, run.id, NOW);
    expect(await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW)).toBe('taken');
  });

  it("refuses another player's run and a run that has ended or gone idle", async () => {
    await plant('dd-a', player.uid);

    const run = await open(createRef(1), ['dd-a']);

    expect(await readThrown(dropDungeonRun(rival.uid, run.id, NOW))).toBe('not-yours');
    expect(await readDungeonRun(player.uid, createRef(1), NOW)).toMatchObject({ status: 'active' });

    // Idle past the limit, the run counts as left and cannot be dropped
    expect(await dropDungeonRun(player.uid, run.id, NOW + RUN_IDLE_LIMIT + 1)).toBe('refused');
    expect(await readLock('dd-a')).toBeNull();
    expect(await dropDungeonRun(player.uid, run.id, NOW)).toBe('refused');
  });
});
