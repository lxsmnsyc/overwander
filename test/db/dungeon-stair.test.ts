import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import { Items } from '../../src/data/ids/items';
import { getStairLevels } from '../../src/data/overworld/dungeon-stair';
import { LEGENDS, LEGEND_HONORS } from '../../src/data/overworld/experts';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  type DungeonClearAnswer,
  type DungeonGate,
  type DungeonRunRecord,
  isFightStart,
} from '../../src/model/dungeon-record';
import { readRefusal } from '../../src/model/refusal';
import getWorld, { WORLD_GENERATION } from '../../src/overworld/current';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import { settleDungeonFight, startDungeonFight } from '../../src/server/dungeon-fights';
import { readDungeonGates } from '../../src/server/dungeon-gates';
import { readStairBoard } from '../../src/server/dungeon-stair';
import { readCaughtMany } from '../../src/server/caught-io';
import { asCaughtPokemon } from '../../src/model/caught-record';
import { getMaxHealth, isFainted } from '../../src/model/health';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { finishBattle } from '../../src/server/raids';
import { findStairGates } from '../overworld/dungeon/stair/gates';

/**
 * The Endless Stair against the real tables: its legend's lock, the
 * climb with its best floor and milestones, the heal after each 8th
 * floor, the foes' levels off the party, another player's run, and the
 * leaderboard. Fights are stamped through `finishBattle`, as the
 * browser's report does.
 */

let player: Actor;
let rival: Actor;
let gate: DungeonGate;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();

const MARK = LEGEND_HONORS[LEGENDS[0]];

async function plant(id: string, owner: string, level: number): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), level, health: 400 })}`;
}

async function grantMark(who: Actor = player): Promise<void> {
  await sql`
    insert into awards (player, award, earned_at, wins) values (${who.uid}, ${MARK}, ${NOW}, 1)
    on conflict do nothing
  `;
}

async function open(
  who: Actor = player,
  at: DungeonGate = gate,
  party: string[] = who === player ? ['st-a', 'st-b'] : ['st-r'],
): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(who.uid, at, party, null, NOW);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** The floor's one ace */
function findGuard(run: DungeonRunRecord): FloorFoe {
  const guard = getRunFloor(run).foes.at(0);

  if (guard?.tier !== 'guard') {
    throw new Error(`no guard on floor ${run.floor}`);
  }
  return guard;
}

/** Start a fight, stamp how it went, and settle it. Answers whether the settle healed */
async function fight(
  run: DungeonRunRecord,
  outcome: BattleOutcome,
  who: Actor = player,
): Promise<{ healed: boolean; gold: number }> {
  const foe = findGuard(run);
  const started = await startDungeonFight(who.uid, run.id, foe.id, [], NOW);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(who.uid, started.battle, outcome);

  const result = await settleDungeonFight(who.uid, run.id, foe.id, started.battle, NOW);

  return { healed: result.healed === true, gold: result.gold };
}

/** Beat the floor's ace and climb one floor */
async function climb(run: DungeonRunRecord, who: Actor = player): Promise<DungeonClearAnswer> {
  await fight(run, BattleOutcome.Won, who);

  const climbed = await advanceDungeonRun(who.uid, run.id, NOW);

  if (climbed === 'refused') {
    throw new Error(`the climb from floor ${run.floor} was refused`);
  }
  return climbed;
}

/** Climb until the run stands on `floor` (counted from 1) */
async function climbTo(start: DungeonRunRecord, floor: number): Promise<DungeonRunRecord> {
  let run = start;

  while (run.floor + 1 < floor) {
    const { prize: _, ...next } = await climb(run);

    run = next;
  }
  return run;
}

async function readBest(who: Actor = player): Promise<number | null> {
  const rows = await sql`
    select best from stair_best where generation = ${WORLD_GENERATION} and player = ${who.uid}
  `;

  return rows.length === 0 ? null : Number(rows[0].best);
}

async function readCaps(item: Items): Promise<number> {
  const rows = await sql`
    select count from bag_items where player = ${player.uid} and item = ${item}
  `;

  return rows.length === 0 ? 0 : Number(rows[0].count);
}

async function readGold(): Promise<number> {
  const rows = await sql`select gold from profiles where id = ${player.uid}`;

  return Number(rows[0].gold);
}

async function readThrown(call: Promise<unknown>): Promise<string | null> {
  try {
    await call;
  } catch (error) {
    return readRefusal(error)?.code ?? null;
  }
  return null;
}

/** A snapshot catch's level, or NaN for anything else */
function readLevel(caught: unknown): number {
  return typeof caught === 'object' && caught != null && 'level' in caught
    ? Number(caught.level)
    : Number.NaN;
}

/** The level a fresh foe party fields on the run's floor, one per pokemon */
async function readFoeLevels(run: DungeonRunRecord): Promise<number[]> {
  const started = await startDungeonFight(player.uid, run.id, findGuard(run).id, [], NOW);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle, got ${JSON.stringify(started)}`);
  }

  const rows = await sql`
    select s.catches from battle_teams t join team_snapshots s on s.id = t.snapshot_id
    where t.battle_id = ${started.battle} and t.player is null
  `;
  const catches: unknown = rows[0].catches;
  const levels: number[] = [];

  for (const caught of Array.isArray(catches) ? catches : []) {
    levels.push(readLevel(caught));
  }
  return levels;
}

/** Hurt the party: one health left and poisoned */
async function hurtParty(): Promise<void> {
  await sql`update caught set health = 1, statuses = 1 where id in ('st-a', 'st-b')`;
}

async function readParty(): Promise<{ health: number; statuses: number }[]> {
  const rows = await sql`
    select health, statuses from caught where id in ('st-a', 'st-b') order by id
  `;
  const party: { health: number; statuses: number }[] = [];

  for (const row of rows) {
    party.push({ health: Number(row.health), statuses: Number(row.statuses) });
  }
  return party;
}

beforeAll(async () => {
  registerData();
  await clearAll();
  player = await actor('stair-player');
  rival = await actor('stair-rival');

  // A real Stair gate in the server's own world
  const found = findStairGates(getWorld(), 1).at(0);

  if (found == null) {
    throw new Error('no Endless Stair gate near the origin');
  }
  gate = { kind: found.ref.kind, key: found.ref.key, cell: found.ref.cell };
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from stair_best`;
  await sql`delete from stair_milestones`;
  await sql`delete from awards`;
  await sql`delete from bag_items`;
  await sql`delete from caught_items where caught_id like 'st-%'`;
  await sql`update profiles set buddy_id = null`;
  await sql`delete from caught where id like 'st-%'`;
  await sql`update profiles set gold = 0`;
  await plant('st-a', player.uid, 40);
  await plant('st-b', player.uid, 60);
  await plant('st-r', rival.uid, 50);
});

describe('the Stair gate', () => {
  it('stays shut, and shows locked, without a legend’s mark, and opens with one', async () => {
    expect(await openDungeonRun(player.uid, gate, ['st-a'], null, NOW)).toBe('barred');
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([
      [gate.key, 'locked'],
    ]);

    await grantMark();

    const run = await open();

    expect(run.floor).toBe(0);
    expect(run.ref.windowAt).toBe(0);
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([]);
  });
});

describe('the climb', () => {
  beforeEach(async () => {
    await grantMark();
    await grantMark(rival);
  });

  it('fields the floor’s ace at the party’s strongest plus a step a floor', async () => {
    // The party is 40 and 60: the floors follow the 60
    const levels = await readFoeLevels(await open());
    const [low, high] = getStairLevels(60, 1);

    // As many as the party
    expect(levels).toHaveLength(2);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(low);
      expect(level).toBeLessThanOrEqual(high);
    }
  });

  it('keeps the floors at the strongest when the rest are fillers', async () => {
    const fillers = ['st-f1', 'st-f2', 'st-f3', 'st-f4', 'st-f5'];

    await plant('st-top', player.uid, 100);
    for (const id of fillers) {
      await plant(id, player.uid, 1);
    }

    // A mean of about 17 would field the first floor near 12; the strongest fields it at 92 to 95
    const levels = await readFoeLevels(await open(player, gate, ['st-top', ...fillers]));

    expect(getStairLevels(100, 1)).toEqual([92, 95]);
    expect(levels).toHaveLength(6);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(92);
      expect(level).toBeLessThanOrEqual(95);
    }
  });

  it('keeps the best floor, which only rises, and a failed climb starts again from floor 1', async () => {
    const first = await climbTo(await open(), 4);

    expect(await readBest()).toBe(4);
    await fight(first, BattleOutcome.Lost);

    const again = await open();

    expect(again.floor).toBe(0);
    const lower = await climbTo(again, 3);

    expect(await readBest()).toBe(4);
    await climbTo(lower, 5);
    expect(await readBest()).toBe(5);
  });

  it('pays floor 8 once per account: a Bottle Cap and 20,000 gold, and no gold a fight', async () => {
    const below = await climbTo(await open(), 7);

    expect(await readGold()).toBe(0);

    const reached = await climb(below);

    expect(reached.floor).toBe(7);
    expect(reached.prize).toEqual({ gold: 20000, gift: { item: Items.BottleCap } });
    expect(await readCaps(Items.BottleCap)).toBe(1);
    expect(await readGold()).toBe(20000);

    // Lost on floor 8, then climbed to it again: nothing more
    await fight(reached, BattleOutcome.Lost);

    const again = await climbTo(await open(), 7);
    const second = await climb(again);

    expect(second.prize).toBeUndefined();
    expect(await readCaps(Items.BottleCap)).toBe(1);
    expect(await readGold()).toBe(20000);
  });

  it('boosts the milestone gold with a Luck Incense buddy', async () => {
    await plant('st-buddy', player.uid, 30);
    await sql`insert into caught_items (caught_id, slot, item) values ('st-buddy', 0, ${Items.LuckIncense})`;
    await sql`update profiles set buddy_id = 'st-buddy' where id = ${player.uid}`;

    const reached = await climb(await climbTo(await open(), 7));

    await sql`update profiles set buddy_id = null where id = ${player.uid}`;
    expect(reached.prize).toEqual({ gold: 40000, gift: { item: Items.BottleCap } });
    expect(await readGold()).toBe(40000);
  });

  it('pays floor 8 once when two climbs race', async () => {
    const second = findStairGates(getWorld(), 2).at(1);

    if (second == null) {
      throw new Error('no second Endless Stair gate near the origin');
    }

    // Two runs at two gates, each one fight short of floor 8
    await plant('st-c', player.uid, 50);

    const one = await climbTo(await open(), 7);
    const two = await climbTo(
      await open(player, { kind: second.ref.kind, key: second.ref.key, cell: second.ref.cell }, [
        'st-c',
      ]),
      7,
    );

    await fight(one, BattleOutcome.Won);
    await fight(two, BattleOutcome.Won);

    const answers = await Promise.all([
      advanceDungeonRun(player.uid, one.id, NOW),
      advanceDungeonRun(player.uid, two.id, NOW),
    ]);
    let paid = 0;

    for (const answer of answers) {
      if (answer === 'refused') {
        throw new Error('a climb was refused');
      }
      paid += answer.prize == null ? 0 : 1;
    }
    expect(paid).toBe(1);
    expect(await readCaps(Items.BottleCap)).toBe(1);
    expect(await readGold()).toBe(20000);
  });

  it('heals the party only after an 8th floor', async () => {
    const seventh = await climbTo(await open(), 7);

    await hurtParty();
    expect((await fight(seventh, BattleOutcome.Won)).healed).toBe(false);
    expect(await readParty()).toEqual([
      { health: 1, statuses: 1 },
      { health: 1, statuses: 1 },
    ]);

    const climbed = await advanceDungeonRun(player.uid, seventh.id, NOW);

    if (climbed === 'refused') {
      throw new Error('the climb was refused');
    }
    expect(climbed.floor).toBe(7);

    // One of the party fainted on the way up
    await sql`update caught set health = 0 where id = 'st-a'`;

    const healed = await fight(climbed, BattleOutcome.Won);

    expect(healed.healed).toBe(true);

    const stored = await readCaughtMany(sql, ['st-a', 'st-b']);

    for (const id of ['st-a', 'st-b']) {
      const caught = stored.get(id);

      if (caught == null) {
        throw new Error(`no ${id}`);
      }

      const pokemon = asCaughtPokemon(caught);

      expect(pokemon.health).toBe(getMaxHealth(pokemon));
      expect(isFainted(pokemon)).toBe(false);
      expect(pokemon.statuses).toBe(0);
    }
  });

  it('refuses another player’s run', async () => {
    const run = await open();
    const guard = findGuard(run);

    expect(await readThrown(startDungeonFight(rival.uid, run.id, guard.id, [], NOW))).toBe(
      'not-yours',
    );
    expect(await readThrown(advanceDungeonRun(rival.uid, run.id, NOW))).toBe('not-yours');
  });
});

describe('the leaderboard', () => {
  it('lists the best floors highest first, the earlier reach first on a tie', async () => {
    const third = await actor('stair-third');
    const fourth = await actor('stair-fourth');

    for (const [who, best, at] of [
      [player, 12, 300],
      [rival, 20, 500],
      [third, 12, 100],
      [fourth, 12, 100],
    ] as const) {
      await sql`
        insert into stair_best (generation, player, best, reached_at)
        values (${WORLD_GENERATION}, ${who.uid}, ${best}, ${at})
      `;
    }

    const board = await readStairBoard(player.uid);
    const ranks: [number, number][] = [];

    for (const entry of board.top) {
      ranks.push([entry.best, entry.rank]);
    }
    // Two who reached floor 12 at one moment share second place
    expect(ranks).toEqual([
      [20, 1],
      [12, 2],
      [12, 2],
      [12, 4],
    ]);
    expect(board.top[0].nickname).toBe('stair-rival');
    expect(board.top[3].nickname).toBe('stair-player');
    expect(board.own).toEqual({ best: 12, rank: 4 });
    expect((await readStairBoard(rival.uid)).own).toEqual({ best: 20, rank: 1 });

    const none = await actor('stair-none');

    expect((await readStairBoard(none.uid)).own).toBeNull();
  });

  it('puts a climb on the board as it goes', async () => {
    await grantMark();
    await climbTo(await open(), 3);

    const board = await readStairBoard(player.uid);

    expect(board.own).toEqual({ best: 3, rank: 1 });
    expect(board.top).toEqual([{ nickname: 'stair-player', best: 3, rank: 1 }]);
  });
});
