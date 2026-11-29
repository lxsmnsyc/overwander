import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import loadDungeonKinds from '../../src/server/dungeon-kinds';
import { dropDungeonEntrance } from '../../src/overworld/dungeon/entrances';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import { Items } from '../../src/data/ids/items';
import { Species } from '../../src/data/ids/species';
import { getSpeciesData } from '../../src/data/species/__create';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  RUN_IDLE_LIMIT,
  getDungeonKey,
  getDungeonWindow,
} from '../../src/model/dungeon-record';
import { readRefusal } from '../../src/model/refusal';
import getWorld, { WORLD_GENERATION } from '../../src/overworld/current';
import { LEGENDS, LEGEND_HONORS } from '../../src/data/overworld/experts';
import { findStairGates } from '../overworld/dungeon/stair/gates';
import { Depth } from '../../src/overworld/depth';
import { Generation } from '../../src/overworld/world';
import { ladderFloor } from '../../src/overworld/dungeon/floor';
import { registerRunFloor } from '../../src/overworld/dungeon/run-floor';
import { grantCandy, useCandy } from '../../src/server/candy';
import {
  advanceDungeonRun,
  claimDungeonStash,
  clearDungeonRun,
  failDungeonRun,
  hasClearedDungeon,
  leaveDungeonRun,
  markDungeonFoeBeaten,
  openDungeonRun,
  readDungeonRun,
  registerDungeonStash,
  sweepDungeonRuns,
} from '../../src/server/dungeons';
import evolveCatch from '../../src/server/evolution';
import { grantItem } from '../../src/server/inventory';
import useMint from '../../src/server/mints';
import useHealingItem from '../../src/server/healing';
import { visitNurse } from '../../src/server/npcs/nurse';
import { corridorFixture } from '../dungeon/fixture-floors';

// Nurse Joy stands wherever the test says she does: what is checked
// here is whether she will take a pokemon a run is holding
vi.mock('../../src/server/npcs/visits', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  resolveNpc: () => ({}),
}));

/**
 * The run rules against the real tables: the party lock, the gate's
 * answers in one window, what moves a run, the stash markers and the
 * sweep. Fights are dungeon-fights' to stage, so a beaten foe is
 * marked straight through `markDungeonFoeBeaten`.
 */

let player: Actor;
let rival: Actor;

const NOW = Date.UTC(2026, 10, 28, 13);
const WINDOW = getDungeonWindow(DungeonKind.Hideout, NOW);
const OTHER_GENERATION =
  WORLD_GENERATION === Generation.First ? Generation.Second : Generation.First;
const GUARD = '1:0:0';
const BOSS = '2:0:0';

/**
 * A hideout of three floors: the corridor fixture (one room foe, one
 * stash, stairs with no guard), a ladder with a guard, then a ladder
 * with the boss and no stairs. Its stash holds a Lonely Mint
 */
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

function createRef(cell: number, kind = DungeonKind.Hideout): DungeonGate {
  return { kind, key: getDungeonKey(WORLD_GENERATION, kind, Depth.Surface, 4, -2, cell), cell };
}

/** A real Endless Stair gate in the server's own world: the Stair opens only where one stands */
function findStairGate(): DungeonGate {
  const found = findStairGates(getWorld(), 1).at(0);

  if (found == null) {
    throw new Error('no Endless Stair gate near the origin');
  }
  return { kind: found.ref.kind, key: found.ref.key, cell: found.ref.cell };
}

async function plant(
  id: string,
  owner: string,
  fields: Record<string, unknown> = {},
): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), ...fields })}`;
}

async function readLock(id: string): Promise<string | null> {
  const rows = await sql`select dungeon_run from caught where id = ${id}`;
  const run: unknown = rows.at(0)?.dungeon_run;

  return typeof run === 'string' ? run : null;
}

async function open(
  ref: DungeonGate,
  party: string[],
  now = NOW,
  who: Actor = player,
): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(who.uid, ref, party, null, now);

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
  // These fixtures open Hideout runs at made-up keys, which no Team Rocket cell stands at,
  // and stand in for the kind's server side, which has to be loaded before they are
  dropDungeonEntrance(DungeonKind.Hideout);
  loadDungeonKinds();
  registerData();
  registerRunFloor(DungeonKind.Hideout, drawFloor);
  registerDungeonStash(DungeonKind.Hideout, () => [{ item: Items.LonelyMint, amount: 1 }]);
  await clearAll();
  player = await actor('dungeon-player');
  rival = await actor('dungeon-rival');
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from caught where id like 'dr-%'`;
  await sql`delete from bag_items`;
});

describe('opening a run', () => {
  it('locks the party and starts on floor 0 in the server window', async () => {
    await plant('dr-a', player.uid);
    await plant('dr-b', player.uid);

    const run = await open(createRef(1), ['dr-a', 'dr-b']);

    expect(run.floor).toBe(0);
    expect(run.status).toBe('active');
    expect(run.ref.windowAt).toBe(WINDOW);
    expect(run.seedKey).toBe(`${run.ref.key}:${WINDOW}`);
    expect(await readLock('dr-a')).toBe(run.id);
    expect(await readLock('dr-b')).toBe(run.id);
    expect(await readDungeonRun(player.uid, createRef(1), NOW)).toEqual(run);
  });

  it('refuses a second open at the gate and the same party elsewhere', async () => {
    await plant('dr-a', player.uid);
    await plant('dr-b', player.uid);
    await open(createRef(1), ['dr-a']);

    expect(await openDungeonRun(player.uid, createRef(1), ['dr-b'], null, NOW)).toBe('busy');
    expect(await openDungeonRun(player.uid, createRef(2), ['dr-a'], null, NOW)).toBe('locked');
    expect(await readLock('dr-b')).toBeNull();
  });

  it('answers one of two racing opens at a gate with busy', async () => {
    await plant('dr-a', player.uid);
    await plant('dr-b', player.uid);

    const answers = await Promise.all([
      openDungeonRun(player.uid, createRef(1), ['dr-a'], null, NOW),
      openDungeonRun(player.uid, createRef(1), ['dr-b'], null, NOW),
    ]);
    const runs = await sql`select id from dungeon_runs where status = 'active'`;

    expect(runs).toHaveLength(1);
    expect(answers.filter((answer) => answer === 'busy')).toHaveLength(1);
  });

  it('settles a race the window check missed on the unique index', async () => {
    await plant('dr-a', player.uid);

    // Another open's run is written but not committed, so this open's
    // own read of the gate finds nothing and goes on to insert
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let written = (): void => undefined;
    const inserted = new Promise<void>((resolve) => {
      written = resolve;
    });
    const holder = sql.begin(async (transaction) => {
      await transaction`
        insert into dungeon_runs
          (id, player, key, kind, cell, window_at, party, started_at, updated_at, generation)
        values
          ('dr-held', ${player.uid}, ${createRef(1).key}, ${DungeonKind.Hideout}, 1, ${WINDOW},
           ${sql.json(['dr-x'])}, ${NOW}, ${NOW}, ${WORLD_GENERATION})
      `;
      written();
      await held;
    });

    await inserted;

    const opening = openDungeonRun(player.uid, createRef(1), ['dr-a'], null, NOW);

    // Wait until the insert is blocked on the index, then commit the other
    let blocked = false;

    for (let tries = 0; tries < 250; tries += 1) {
      const waiting = await sql`
        select 1 from pg_stat_activity
        where wait_event_type = 'Lock' and query like '%insert into dungeon_runs%'
      `;

      blocked = waiting.length > 0;
      if (blocked) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    }
    release();
    await holder;

    expect(blocked, 'the open reached the insert past its window check').toBe(true);
    expect(await opening).toBe('busy');
    expect(await readLock('dr-a')).toBeNull();
  });

  it('refuses a party that is not standing, not the player, or not a fighter', async () => {
    await plant('dr-down', player.uid, { health: 0 });
    await plant('dr-egg', player.uid, { egg: true });
    await plant('dr-theirs', rival.uid);

    expect(await readThrown(openDungeonRun(player.uid, createRef(1), ['dr-down'], null, NOW))).toBe(
      'invalid',
    );
    expect(await readThrown(openDungeonRun(player.uid, createRef(1), ['dr-egg'], null, NOW))).toBe(
      'invalid',
    );
    expect(
      await readThrown(openDungeonRun(player.uid, createRef(1), ['dr-theirs'], null, NOW)),
    ).toBe('not-yours');
    expect(await readLock('dr-down')).toBeNull();
  });

  it('refuses a key that is not this world, kind and cell', async () => {
    await plant('dr-a', player.uid);

    const ref = createRef(1);
    const forged: DungeonGate[] = [
      { ...ref, cell: 2 },
      { ...ref, kind: DungeonKind.Lair },
      {
        ...ref,
        key: getDungeonKey(OTHER_GENERATION, DungeonKind.Hideout, Depth.Surface, 4, -2, 1),
      },
      { ...ref, key: 'nonsense' },
    ];

    for (const bad of forged) {
      expect(await readThrown(openDungeonRun(player.uid, bad, ['dr-a'], null, NOW))).toBe(
        'invalid',
      );
    }
    expect(
      await readThrown(openDungeonRun(player.uid, ref, ['dr-a'], 3, NOW)),
      'a partner off the Companion Trail',
    ).toBe('invalid');
  });
});

describe('the party lock', () => {
  it('refuses candy, Nurse Joy, items and evolution until the run ends', async () => {
    await plant('dr-a', player.uid, { health: 5, level: 20, species: Species.Bulbasaur });
    await grantCandy(player.uid, getSpeciesData(Species.Bulbasaur).family, 50);
    await grantItem(player.uid, Items.LonelyMint, 1);

    const run = await open(createRef(1), ['dr-a']);

    expect(await useCandy(player.uid, 'dr-a')).toBeNull();
    expect(await visitNurse(player.uid, 0, 0, 0, ['dr-a'], NOW, 0)).toBeNull();
    expect(await useMint(player.uid, 'dr-a', Items.LonelyMint)).toBeNull();
    expect(await evolveCatch(player.uid, 'dr-a', Species.Ivysaur)).toBeNull();

    // The same calls go through once the run lets the party go, so it
    // was the lock that refused them
    await leaveDungeonRun(player.uid, run.id, NOW);

    expect(await readLock('dr-a')).toBeNull();
    expect(await visitNurse(player.uid, 0, 0, 0, ['dr-a'], NOW, 0)).toEqual(['dr-a']);
    expect(await useCandy(player.uid, 'dr-a')).toBe(21);
    expect(await useMint(player.uid, 'dr-a', Items.LonelyMint)).not.toBeNull();
    expect(await evolveCatch(player.uid, 'dr-a', Species.Ivysaur)).toBe(Species.Ivysaur);
  });
  it("takes the player's own medicine during a run, but not in a live battle", async () => {
    await plant('dr-a', player.uid, { health: 5 });
    await plant('dr-b', player.uid, { health: 5, locked_at: Date.now() });
    await grantItem(player.uid, Items.Potion, 2);
    await open(createRef(1), ['dr-a']);

    expect(await useHealingItem(player.uid, 'dr-a', Items.Potion)).not.toBeNull();
    expect(await visitNurse(player.uid, 0, 0, 0, ['dr-a'], NOW, 0)).toBeNull();
    // A pokemon on the field fights on its frozen snapshot, so it waits
    expect(await useHealingItem(player.uid, 'dr-b', Items.Potion)).toBeNull();
  });
});

describe('climbing', () => {
  it('climbs only past a beaten guard, and clears only past the boss', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);

    // Floor 0 has stairs and no guard
    const first = await advanceDungeonRun(player.uid, run.id, NOW);

    expect(first).toMatchObject({ floor: 1 });
    expect(await clearDungeonRun(player.uid, run.id, NOW)).toBe('refused');
    expect(await advanceDungeonRun(player.uid, run.id, NOW)).toBe('refused');
    expect(await markDungeonFoeBeaten(player.uid, run.id, 'nobody', NOW)).toBe('refused');
    expect(await markDungeonFoeBeaten(player.uid, run.id, GUARD, NOW)).toMatchObject({
      beaten: [GUARD],
    });

    // The boss floor has no stairs, so it is cleared rather than climbed
    expect(await advanceDungeonRun(player.uid, run.id, NOW)).toMatchObject({
      floor: 2,
      beaten: [],
    });
    expect(await advanceDungeonRun(player.uid, run.id, NOW)).toBe('refused');
    expect(await clearDungeonRun(player.uid, run.id, NOW)).toBe('refused');
    await markDungeonFoeBeaten(player.uid, run.id, BOSS, NOW);

    expect(await clearDungeonRun(player.uid, run.id, NOW)).toMatchObject({ status: 'cleared' });
    expect(await readLock('dr-a')).toBeNull();
    expect(await hasClearedDungeon(player.uid, run.ref.key)).toBe(true);
  });

  it('reopens from floor 0 after a failure in the same window', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);

    await advanceDungeonRun(player.uid, run.id, NOW);

    const failed = await failDungeonRun(player.uid, run.id, NOW);

    expect(failed.status).toBe('failed');
    expect(await readLock('dr-a')).toBeNull();
    expect(await advanceDungeonRun(player.uid, run.id, NOW)).toBe('refused');

    const again = await open(createRef(1), ['dr-a'], NOW + 1);

    expect(again.id).not.toBe(run.id);
    expect(again.floor).toBe(0);
    expect(again.ref.windowAt).toBe(WINDOW);
    expect(await readLock('dr-a')).toBe(again.id);
  });

  it('clears once per window', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);

    await advanceDungeonRun(player.uid, run.id, NOW);
    await markDungeonFoeBeaten(player.uid, run.id, GUARD, NOW);
    await advanceDungeonRun(player.uid, run.id, NOW);
    await markDungeonFoeBeaten(player.uid, run.id, BOSS, NOW);
    await clearDungeonRun(player.uid, run.id, NOW);

    expect(await clearDungeonRun(player.uid, run.id, NOW)).toBe('refused');
    expect(await openDungeonRun(player.uid, createRef(1), ['dr-a'], null, NOW + 1)).toBe('cleared');
    expect(await readDungeonRun(player.uid, createRef(1), NOW + 1)).toMatchObject({
      status: 'cleared',
    });

    // The next window's gate is open again, and the read starts fresh
    const next = WINDOW + DUNGEON_WINDOW;

    expect(await readDungeonRun(player.uid, createRef(1), next)).toBeNull();
    expect((await open(createRef(1), ['dr-a'], next)).ref.windowAt).toBe(next);
  });
});

describe('a run past its window', () => {
  // Opened ten minutes before the window turns, then played after it
  const turn = WINDOW + DUNGEON_WINDOW;
  const opened = turn - 10 * 60 * 1000;

  it('keeps climbing, claims a stash and clears on its own window', async () => {
    await plant('dr-a', player.uid);
    await plant('dr-b', player.uid);

    const run = await open(createRef(1), ['dr-a'], opened);
    const after = turn + 60 * 1000;

    expect(run.ref.windowAt).toBe(WINDOW);
    expect(await sweepDungeonRuns(after)).toBe(0);
    expect(await readLock('dr-a')).toBe(run.id);
    expect(await openDungeonRun(player.uid, createRef(1), ['dr-b'], null, after)).toBe('busy');
    expect(await readDungeonRun(player.uid, createRef(1), after)).toMatchObject({
      id: run.id,
      status: 'active',
      seedKey: run.seedKey,
    });

    expect(await claimDungeonStash(player.uid, run.id, '0:1:stash', after)).toMatchObject({
      stash: '0:1:stash',
    });

    const paid = await sql`select pay_key, window_at from dungeon_paid`;

    expect(paid.at(0)?.pay_key).toBe(`${run.seedKey}:0:1:stash`);
    expect(Number(paid.at(0)?.window_at)).toBe(WINDOW);

    expect(await advanceDungeonRun(player.uid, run.id, after)).toMatchObject({ floor: 1 });
    await markDungeonFoeBeaten(player.uid, run.id, GUARD, after);
    expect(await advanceDungeonRun(player.uid, run.id, after)).toMatchObject({ floor: 2 });
    await markDungeonFoeBeaten(player.uid, run.id, BOSS, after);
    expect(await clearDungeonRun(player.uid, run.id, after)).toMatchObject({
      status: 'cleared',
      seedKey: `${run.ref.key}:${WINDOW}`,
    });
    expect(await readLock('dr-a')).toBeNull();
  });

  it('lets a fresh run open in the new window once it ends', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a'], opened);
    const after = turn + 60 * 1000;

    await advanceDungeonRun(player.uid, run.id, after);
    await markDungeonFoeBeaten(player.uid, run.id, GUARD, after);
    await advanceDungeonRun(player.uid, run.id, after);
    await markDungeonFoeBeaten(player.uid, run.id, BOSS, after);
    await clearDungeonRun(player.uid, run.id, after);

    // Cleared in the old window, so the new window's gate is open and
    // the read starts fresh
    expect(await readDungeonRun(player.uid, createRef(1), after)).toBeNull();

    const next = await open(createRef(1), ['dr-a'], after + 1);

    expect(next.ref.windowAt).toBe(turn);
    expect(next.seedKey).toBe(`${next.ref.key}:${turn}`);
    expect(await claimDungeonStash(player.uid, next.id, '0:1:stash', after + 1)).toMatchObject({
      stash: '0:1:stash',
    });

    // A run cleared in this window still shuts the gate until it turns
    await advanceDungeonRun(player.uid, next.id, after + 2);
    await markDungeonFoeBeaten(player.uid, next.id, GUARD, after + 2);
    await advanceDungeonRun(player.uid, next.id, after + 2);
    await markDungeonFoeBeaten(player.uid, next.id, BOSS, after + 2);
    await clearDungeonRun(player.uid, next.id, after + 2);

    expect(await openDungeonRun(player.uid, createRef(1), ['dr-a'], null, after + 3)).toBe(
      'cleared',
    );
  });

  it('reads an idle run from the old window as left', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a'], opened);
    const idle = opened + RUN_IDLE_LIMIT + 1;

    expect(await readDungeonRun(player.uid, createRef(1), idle)).toMatchObject({
      id: run.id,
      status: 'left',
    });
  });

  it('lets a fresh run open in the new window after a failure', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a'], opened);

    await failDungeonRun(player.uid, run.id, turn + 1);

    expect((await open(createRef(1), ['dr-a'], turn + 2)).ref.windowAt).toBe(turn);
  });
});

describe('stashes', () => {
  it('pays once per window, even to a run restarted after a loss', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);

    expect(await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW)).toEqual({
      stash: '0:1:stash',
      items: [{ item: Items.LonelyMint, amount: 1 }],
    });
    expect(await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW)).toBe('taken');
    expect(await claimDungeonStash(player.uid, run.id, '0:9:stash', NOW)).toBe('refused');

    await failDungeonRun(player.uid, run.id, NOW);

    const again = await open(createRef(1), ['dr-a'], NOW + 1);

    expect(await claimDungeonStash(player.uid, again.id, '0:1:stash', NOW + 1)).toBe('taken');

    const held = await sql`
      select count from bag_items where player = ${player.uid} and item = ${Items.LonelyMint}
    `;

    expect(Number(held.at(0)?.count ?? 0)).toBe(1);
  });
  it('pays one of two racing claims and answers the other taken', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);
    const answers = await Promise.all([
      claimDungeonStash(player.uid, run.id, '0:1:stash', NOW),
      claimDungeonStash(player.uid, run.id, '0:1:stash', NOW),
    ]);

    expect(answers.filter((answer) => answer === 'taken')).toHaveLength(1);

    const held = await sql`
      select count from bag_items where player = ${player.uid} and item = ${Items.LonelyMint}
    `;

    expect(Number(held.at(0)?.count ?? 0)).toBe(1);
  });
});

describe("another player's run", () => {
  it('refuses every call', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);
    const calls: [string, () => Promise<unknown>][] = [
      ['advance', async () => advanceDungeonRun(rival.uid, run.id, NOW)],
      ['fail', async () => failDungeonRun(rival.uid, run.id, NOW)],
      ['clear', async () => clearDungeonRun(rival.uid, run.id, NOW)],
      ['leave', async () => leaveDungeonRun(rival.uid, run.id, NOW)],
      ['claim', async () => claimDungeonStash(rival.uid, run.id, '0:1:stash', NOW)],
      ['mark', async () => markDungeonFoeBeaten(rival.uid, run.id, '0:1:0', NOW)],
    ];

    for (const [name, call] of calls) {
      expect(await readThrown(call()), name).toBe('not-yours');
    }
    expect(await readDungeonRun(rival.uid, createRef(1), NOW)).toBeNull();
    expect(await readDungeonRun(player.uid, createRef(1), NOW)).toMatchObject({
      status: 'active',
      floor: 0,
    });
    expect(await readLock('dr-a')).toBe(run.id);
  });
});

describe('the sweep', () => {
  it('ends an idle run and frees its party', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);
    const later = NOW + RUN_IDLE_LIMIT + 1;

    // Before the sweep the read already says what it will do
    expect(await readDungeonRun(player.uid, createRef(1), later)).toMatchObject({
      status: 'left',
    });
    expect(await sweepDungeonRuns(later)).toBe(1);
    expect(await readLock('dr-a')).toBeNull();
    expect(await advanceDungeonRun(player.uid, run.id, later)).toBe('refused');
  });

  it('leaves a run alone when its window turns, and ends it once idle', async () => {
    await plant('dr-a', player.uid);
    await plant('dr-b', player.uid);

    const run = await open(createRef(1), ['dr-a']);
    // A real Endless Stair gate, which opens to a holder of a legend's mark
    await sql`
      insert into awards (player, award, earned_at, wins)
      values (${player.uid}, ${LEGEND_HONORS[LEGENDS[0]]}, ${NOW}, 1)
      on conflict do nothing
    `;

    const climb = await open(findStairGate(), ['dr-b']);

    expect(climb.ref.windowAt).toBe(0);

    // Written to just before the window turns, so neither is idle
    const turned = WINDOW + DUNGEON_WINDOW;

    await sql`update dungeon_runs set updated_at = ${turned - 1}`;

    expect(await sweepDungeonRuns(turned)).toBe(0);
    expect(await readLock('dr-a')).toBe(run.id);
    expect(await readLock('dr-b')).toBe(climb.id);

    // An hour on with nothing written, both have gone idle
    const idle = turned + RUN_IDLE_LIMIT;

    expect(await sweepDungeonRuns(idle)).toBe(2);
    expect(await readLock('dr-a')).toBeNull();
    expect(await readLock('dr-b')).toBeNull();
    expect(await advanceDungeonRun(player.uid, run.id, idle)).toBe('refused');
  });

  it('keeps a stash marker while its run outlives the window', async () => {
    await plant('dr-a', player.uid);

    const run = await open(createRef(1), ['dr-a']);

    await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW);

    // A day and more past its window, still written to, so still active
    const late = WINDOW + 2 * 24 * 60 * 60 * 1000;

    await sql`update dungeon_runs set updated_at = ${late}`;
    await sweepDungeonRuns(late);

    expect(await claimDungeonStash(player.uid, run.id, '0:1:stash', late)).toBe('taken');

    // Once the run ends, the next sweep forgets the old window's marker
    await leaveDungeonRun(player.uid, run.id, late);
    await sweepDungeonRuns(late);

    expect(await sql`select 1 from dungeon_paid`).toHaveLength(0);
  });

  it("forgets another player's old marker while this player's run is active", async () => {
    await plant('dr-a', player.uid);
    await plant('dr-r', rival.uid);

    const run = await open(createRef(1), ['dr-a']);
    const theirs = await open(createRef(1), ['dr-r'], NOW, rival);

    await claimDungeonStash(player.uid, run.id, '0:1:stash', NOW);
    await claimDungeonStash(rival.uid, theirs.id, '0:1:stash', NOW);
    await leaveDungeonRun(rival.uid, theirs.id, NOW);

    // Only the player's run is still written to a day and more on
    const late = WINDOW + 2 * 24 * 60 * 60 * 1000;

    await sql`update dungeon_runs set updated_at = ${late} where id = ${run.id}`;
    await sweepDungeonRuns(late);

    const kept = await sql`select player from dungeon_paid`;

    expect(kept).toHaveLength(1);
    expect(kept.at(0)?.player).toBe(player.uid);
  });

  it('ends a stale run before the same party opens another', async () => {
    await plant('dr-a', player.uid);
    await open(createRef(1), ['dr-a']);

    const later = NOW + RUN_IDLE_LIMIT + 1;
    const again = await open(createRef(2), ['dr-a'], later);

    expect(await readLock('dr-a')).toBe(again.id);
  });
});
