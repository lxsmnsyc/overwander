import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import loadDungeonKinds from '../../src/server/dungeon-kinds';
import { dropDungeonEntrance } from '../../src/overworld/dungeon/entrances';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import Awards from '../../src/data/ids/awards';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getDungeonKey,
  getSharedWindow,
} from '../../src/model/dungeon-record';
import getWorld, { WORLD_GENERATION } from '../../src/overworld/current';
import { findStairGates } from '../overworld/dungeon/stair/gates';
import { Depth } from '../../src/overworld/depth';
import { Generation } from '../../src/overworld/world';
import { ladderFloor } from '../../src/overworld/dungeon/floor';
import { registerRunFloor } from '../../src/overworld/dungeon/run-floor';
import {
  clearDungeonRun,
  failDungeonRun,
  markDungeonFoeBeaten,
  openDungeonRun,
} from '../../src/server/dungeons';
import {
  readDungeonGates,
  registerDungeonLock,
  resetDungeonLocks,
} from '../../src/server/dungeon-gates';

/**
 * How a board's gates stand for one player, against the real tables:
 * a clear counts in its run's own window, a kind's lock check refuses
 * an account without what it asks for, and another player's clears
 * say nothing about this one's gates.
 */

let player: Actor;
let rival: Actor;

const NOW = Date.UTC(2026, 10, 28, 13);
const LAST_WINDOW = NOW - DUNGEON_WINDOW;
/** The boss on floor 0, room 0, the only foe of these one-floor dungeons */
const BOSS = '0:0:0';
const OTHER_GENERATION =
  WORLD_GENERATION === Generation.First ? Generation.Second : Generation.First;

/** One floor holding the boss and no stairs, so a run clears once the boss is beaten */
function drawFloor(run: DungeonRunRecord): ReturnType<typeof ladderFloor> {
  return ladderFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: run.ref.kind,
    theme: null,
    foes: [{ tier: 'boss', label: 'boss' }],
  });
}

function createRef(cell: number, kind = DungeonKind.Hideout): DungeonGate {
  return { kind, key: getDungeonKey(WORLD_GENERATION, kind, Depth.Surface, 4, -2, cell), cell };
}

/** Open a run with a fresh catch of the player's and beat its boss; clear it when asked */
async function climb(
  who: Actor,
  ref: DungeonGate,
  openAt: number,
  clearAt: number | null,
): Promise<DungeonRunRecord> {
  const id = `dg-${who.uid.slice(0, 8)}-${ref.cell}-${openAt}`;

  await sql`insert into caught ${sql(caughtRow(id, who.uid))}`;

  const run = await openDungeonRun(who.uid, ref, [id], null, openAt);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  if (clearAt == null) {
    return run;
  }
  await markDungeonFoeBeaten(who.uid, run.id, BOSS, clearAt);

  const cleared = await clearDungeonRun(who.uid, run.id, clearAt);

  if (cleared === 'refused') {
    throw new Error('the clear was refused');
  }
  return cleared;
}

/** The answers as a plain record, for comparing */
async function readGates(who: Actor, keys: string[], now = NOW): Promise<Record<string, string>> {
  return Object.fromEntries((await readDungeonGates(who.uid, keys, now)).gates);
}

beforeAll(async () => {
  // These fixtures open Hideout runs at made-up keys, which no Team Rocket cell stands at,
  // and stand in for the kind's server side, which has to be loaded before they are
  dropDungeonEntrance(DungeonKind.Hideout);
  dropDungeonEntrance(DungeonKind.Lair);
  loadDungeonKinds();
  registerRunFloor(DungeonKind.Hideout, drawFloor);
  registerRunFloor(DungeonKind.Lair, drawFloor);
  registerRunFloor(DungeonKind.EndlessStair, drawFloor);
  await clearAll();
  player = await actor('gate-player');
  rival = await actor('gate-rival');
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  resetDungeonLocks();
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from caught where id like 'dg-%'`;
  await sql`delete from awards where player in ${sql([player.uid, rival.uid])}`;
});

describe('how the gates stand', () => {
  it('answers a gate cleared this window as cleared and leaves the rest open', async () => {
    await climb(player, createRef(1), NOW, NOW);

    expect(await readGates(player, [createRef(1).key, createRef(2).key])).toEqual({
      [createRef(1).key]: 'cleared',
    });
  });

  it('leaves a gate cleared last window open', async () => {
    await climb(player, createRef(1), LAST_WINDOW, LAST_WINDOW);

    expect(await readGates(player, [createRef(1).key])).toEqual({});
    expect(await readGates(player, [createRef(1).key], LAST_WINDOW)).toEqual({
      [createRef(1).key]: 'cleared',
    });
  });

  it('answers in the shared window it read', async () => {
    expect((await readDungeonGates(player.uid, [createRef(1).key], NOW)).windowAt).toBe(
      getSharedWindow(NOW),
    );
    expect((await readDungeonGates(player.uid, ['not-a-key'], NOW)).windowAt).toBe(
      getSharedWindow(NOW),
    );
  });

  it('keeps an Endless Stair cleared in an old window cleared, since its window is always 0', async () => {
    // A real Stair gate: the Stair opens only where one stands
    const found = findStairGates(getWorld(), 1).at(0);

    if (found == null) {
      throw new Error('no Endless Stair gate near the origin');
    }

    const stair: DungeonGate = { kind: found.ref.kind, key: found.ref.key, cell: found.ref.cell };

    await climb(player, stair, NOW - 10 * DUNGEON_WINDOW, NOW - 10 * DUNGEON_WINDOW);

    expect(await readGates(player, [stair.key])).toEqual({ [stair.key]: 'cleared' });
  });

  it('counts a run cleared after the turn in the window it opened in', async () => {
    // Opened ten minutes before the turn and cleared five after it, inside the idle limit
    const turn = getSharedWindow(NOW);

    await climb(player, createRef(1), turn - 10 * 60 * 1000, turn + 5 * 60 * 1000);

    expect(await readGates(player, [createRef(1).key])).toEqual({});
  });

  it('leaves a gate open after a failed or an active run', async () => {
    const failed = await climb(player, createRef(1), NOW, null);

    await failDungeonRun(player.uid, failed.id, NOW);
    await climb(player, createRef(2), NOW, null);

    expect(await readGates(player, [createRef(1).key, createRef(2).key])).toEqual({});
  });

  it("does not count another player's clears", async () => {
    await climb(rival, createRef(1), NOW, NOW);

    expect(await readGates(player, [createRef(1).key])).toEqual({});
    expect(await readGates(rival, [createRef(1).key])).toEqual({
      [createRef(1).key]: 'cleared',
    });
  });

  it('locks the gates of a kind whose check refuses the account, over a clear', async () => {
    // Cleared before the kind asked for a title
    await climb(player, createRef(3, DungeonKind.Lair), NOW, NOW);
    registerDungeonLock(DungeonKind.Lair, (account) => account.awards.has(Awards.KantoChampion));

    const keys = [createRef(1).key, createRef(3, DungeonKind.Lair).key];

    expect(await readGates(player, keys)).toEqual({
      [createRef(3, DungeonKind.Lair).key]: 'locked',
    });

    // The rival's title opens nothing for the player
    await sql`insert into awards (player, award, earned_at) values (${rival.uid}, ${Awards.KantoChampion}, ${NOW})`;
    expect(await readGates(player, keys)).toEqual({
      [createRef(3, DungeonKind.Lair).key]: 'locked',
    });

    await sql`insert into awards (player, award, earned_at) values (${player.uid}, ${Awards.KantoChampion}, ${NOW})`;
    expect(await readGates(player, keys)).toEqual({
      [createRef(3, DungeonKind.Lair).key]: 'cleared',
    });
  });

  it('refuses a second lock check for one kind', () => {
    registerDungeonLock(DungeonKind.Lair, () => true);

    expect(() => {
      registerDungeonLock(DungeonKind.Lair, () => true);
    }).toThrow();
  });

  it("answers nothing for a malformed key or another generation's", async () => {
    await climb(player, createRef(1), NOW, NOW);

    const foreign = getDungeonKey(OTHER_GENERATION, DungeonKind.Hideout, Depth.Surface, 4, -2, 1);

    expect(await readGates(player, ['not-a-key', foreign])).toEqual({});
  });

  it('bars an open the kind refuses, and locks no catch', async () => {
    registerDungeonLock(DungeonKind.Lair, (account) => account.awards.has(Awards.KantoChampion));
    await sql`insert into caught ${sql(caughtRow('dg-barred', player.uid))}`;

    expect(
      await openDungeonRun(player.uid, createRef(5, DungeonKind.Lair), ['dg-barred'], null, NOW),
    ).toBe('barred');

    const lock = await sql`select dungeon_run from caught where id = 'dg-barred'`;

    expect(lock.at(0)?.dungeon_run).toBeNull();
    expect(await sql`select id from dungeon_runs`).toHaveLength(0);

    // Another kind is not barred by it, and the title opens the Lair
    await climb(player, createRef(5), NOW, null);
    await sql`insert into awards (player, award, earned_at) values (${player.uid}, ${Awards.KantoChampion}, ${NOW})`;
    await climb(player, createRef(6, DungeonKind.Lair), NOW, null);
  });
});
