import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  LEGEND_FLOOR,
  drawSummitAce,
  rollSummitLegend,
} from '../../src/data/overworld/dungeon-summit';
import { TRAINER_CHARSETS } from '../../src/data/overworld/trainers/classes';
import { trainerNameIn } from '../../src/data/overworld/trainers/names';
import { getTrainerPool } from '../../src/data/overworld/trainers/parties';
import { getFoeSheet } from '../../src/canvas/dungeon/look';
import {
  CHAMPION_TITLES,
  LEGEND_CHARSETS,
  LEGEND_HONORS,
  LEGEND_NAMES,
} from '../../src/data/overworld/experts';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getSharedWindow,
  isFightStart,
} from '../../src/model/dungeon-record';
import { Foe, Metric } from '../../src/model/quest-record';
import { readRefusal } from '../../src/model/refusal';
import getWorld from '../../src/overworld/current';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { readDungeonGates } from '../../src/server/dungeon-gates';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { createSummitAceParty } from '../../src/server/dungeon-summit';
import { finishBattle } from '../../src/server/raids';
import { findSummitGates } from '../overworld/dungeon/summit/gates';

/**
 * The Summit against the real tables: its Champion's lock, the climb
 * of four puzzle floors to the legend, what each win pays and how
 * often, and a run that is not the caller's. Fights are stamped
 * through `finishBattle`, as the browser's report does.
 */

let player: Actor;
let rival: Actor;
let gate: DungeonGate;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();

/** Two titles of different regions, either of which opens the Summit */
const TITLES = Object.values(CHAMPION_TITLES);

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), level: 100, health: 400 })}`;
}

async function grantAward(award: number, who: Actor = player): Promise<void> {
  await sql`
    insert into awards (player, award, earned_at, wins) values (${who.uid}, ${award}, ${NOW}, 1)
    on conflict do nothing
  `;
}

async function open(now = NOW, who: Actor = player): Promise<DungeonRunRecord> {
  const party = who === player ? ['su-a', 'su-b'] : ['su-r'];
  const run = await openDungeonRun(who.uid, gate, party, null, now);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** The foe of a tier on the run's floor, the first one for room fights */
function findFoe(run: DungeonRunRecord, tier: FloorFoe['tier']): FloorFoe {
  for (const foe of getRunFloor(run).foes) {
    if (foe.tier === tier) {
      return foe;
    }
  }
  throw new Error(`no ${tier} on floor ${run.floor}`);
}

/** Start a fight, stamp how it went, and settle it. Answers the gold it paid */
async function fight(
  run: DungeonRunRecord,
  foe: FloorFoe,
  outcome: BattleOutcome,
  now = NOW,
): Promise<number> {
  const started = await startDungeonFight(player.uid, run.id, foe.id, [], now);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(player.uid, started.battle, outcome);

  const result = await settleDungeonFight(player.uid, run.id, foe.id, started.battle, now);

  return result.gold;
}

/** Beat each floor's guard and climb, to the legend's floor */
async function climbToLegend(start: DungeonRunRecord, now = NOW): Promise<DungeonRunRecord> {
  let run = start;

  while (run.floor < LEGEND_FLOOR) {
    await fight(run, findFoe(run, 'guard'), BattleOutcome.Won, now);

    const climbed = await advanceDungeonRun(player.uid, run.id, now);

    if (climbed === 'refused') {
      throw new Error(`the climb from floor ${run.floor} was refused`);
    }
    run = climbed;
  }
  return run;
}

/** Climb, beat the legend and clear. Answers the legend's purse */
async function clearSummit(now = NOW): Promise<number> {
  const top = await climbToLegend(await open(now), now);
  const purse = await fight(top, findFoe(top, 'boss'), BattleOutcome.Won, now);

  expect(await clearDungeonRunAndReward(player.uid, top.id, now)).not.toBe('refused');
  return purse;
}

async function readAward(award: number): Promise<{ wins: number; earnedAt: number } | null> {
  const rows = await sql`
    select wins, earned_at from awards where player = ${player.uid} and award = ${award}
  `;

  return rows.length === 0
    ? null
    : { wins: Number(rows[0].wins), earnedAt: Number(rows[0].earned_at) };
}

async function readCounter(): Promise<number> {
  const rows = await sql`
    select count from quest_progress
    where player = ${player.uid} and metric = ${Metric.BattleWins} and param = ${Foe.Champion}
  `;

  return rows.length === 0 ? 0 : Number(rows[0].count);
}

async function readGold(): Promise<number> {
  const rows = await sql`select gold from profiles where id = ${player.uid}`;

  return Number(rows[0].gold);
}

async function readStatus(run: DungeonRunRecord): Promise<string> {
  const rows = await sql`select status from dungeon_runs where id = ${run.id}`;

  return String(rows[0].status);
}

async function readThrown(call: Promise<unknown>): Promise<string | null> {
  try {
    await call;
  } catch (error) {
    return readRefusal(error)?.code ?? null;
  }
  return null;
}

/** A later time whose window seats the same legend as now's, for a second clear of one mark */
function findSameSeat(): number {
  const seat = rollSummitLegend(`${gate.key}:${getSharedWindow(NOW)}`);

  for (let ahead = 1; ahead < 500; ahead++) {
    const later = NOW + ahead * DUNGEON_WINDOW;

    if (rollSummitLegend(`${gate.key}:${getSharedWindow(later)}`) === seat) {
      return later;
    }
  }
  throw new Error('no later window seats the same legend');
}

beforeAll(async () => {
  registerData();
  await clearAll();
  player = await actor('summit-player');
  rival = await actor('summit-rival');

  // A real Summit gate in the server's own world
  const found = findSummitGates(getWorld(), 1).at(0);

  if (found == null) {
    throw new Error('no Summit gate near the origin');
  }
  gate = { kind: found.ref.kind, key: found.ref.key, cell: found.ref.cell };
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from awards`;
  await sql`delete from quest_progress`;
  await sql`delete from caught where id like 'su-%'`;
  await plant('su-a', player.uid);
  await plant('su-b', player.uid);
  await plant('su-r', rival.uid);
});

describe('the Summit gate', () => {
  it('stays shut, and shows locked, without a Champion title', async () => {
    expect(await openDungeonRun(player.uid, gate, ['su-a'], null, NOW)).toBe('barred');
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([
      [gate.key, 'locked'],
    ]);

    // A legend's mark is not a Champion's title
    await grantAward(LEGEND_HONORS[rollSummitLegend(`${gate.key}:0`)]);
    expect(await openDungeonRun(player.uid, gate, ['su-a'], null, NOW)).toBe('barred');
  });

  it('opens on floor 1 for any region’s Champion title', async () => {
    expect(TITLES.length).toBeGreaterThan(1);
    for (const title of [TITLES[0], TITLES.at(-1) ?? TITLES[0]]) {
      // A fresh account for each title: no run, its party free, one title held
      await sql`delete from dungeon_runs`;
      await sql`update caught set dungeon_run = null where id like 'su-%'`;
      await sql`delete from awards`;
      await grantAward(title);

      const run = await open();

      expect(run.floor).toBe(0);
      expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([]);
    }
  });
});

describe('the climb', () => {
  beforeEach(async () => {
    await grantAward(TITLES[0]);
    await grantAward(TITLES[0], rival);
  });

  it('fails the run on a lost fight, and the next climb starts from floor 1', async () => {
    const run = await open();
    const higher = await climbToLegend(run);

    expect(higher.floor).toBe(LEGEND_FLOOR);
    await fight(higher, findFoe(higher, 'boss'), BattleOutcome.Lost);
    expect(await readStatus(run)).toBe('failed');
    expect(await readAward(LEGEND_HONORS[rollSummitLegend(run.seedKey)])).toBeNull();
    expect((await open()).floor).toBe(0);
  });

  it('pays each ace once per window, however often the climb starts again', async () => {
    const first = await open();
    const guard = findFoe(first, 'guard');
    const paid = await fight(first, guard, BattleOutcome.Won);

    expect(paid).toBeGreaterThanOrEqual(25000);
    expect(paid).toBeLessThanOrEqual(60000);
    await fight(first, findFoe(first, 'room'), BattleOutcome.Lost);
    expect(await readStatus(first)).toBe('failed');

    const second = await open();

    expect(await fight(second, guard, BattleOutcome.Won)).toBe(0);
  });

  it('pays the legend’s mark once per account and the purse once per window', async () => {
    const legend = rollSummitLegend(`${gate.key}:${getSharedWindow(NOW)}`);
    const mark = LEGEND_HONORS[legend];
    const purse = await clearSummit();

    // The purse is in the Gold table's band
    expect(purse).toBeGreaterThanOrEqual(250000);
    expect(purse).toBeLessThanOrEqual(500000);
    expect((await readAward(mark))?.wins).toBe(1);
    expect(await readCounter()).toBe(1);

    // A clear asked again pays nothing more, and the Summit is shut for the window
    const [cleared] = await sql`select id from dungeon_runs where status = 'cleared'`;

    await clearDungeonRunAndReward(player.uid, String(cleared.id), NOW);
    expect((await readAward(mark))?.wins).toBe(1);
    expect(await openDungeonRun(player.uid, gate, ['su-a'], null, NOW)).toBe('cleared');

    // A later window with the same legend pays the purse again; the mark
    // stays the one granted, with the win counted on the shelf
    const granted = await readAward(mark);
    const later = findSameSeat();
    const again = await clearSummit(later);

    expect(again).toBeGreaterThanOrEqual(250000);
    expect(again).toBeLessThanOrEqual(500000);
    expect(await readAward(mark)).toEqual({ wins: 2, earnedAt: granted?.earnedAt });
    const rows = await sql`select 1 from awards where player = ${player.uid} and award = ${mark}`;

    expect(rows).toHaveLength(1);
  });

  it('keeps who each fight was against on the battle row', async () => {
    async function readOpponent(battle: string): Promise<[string, string]> {
      const rows = await sql`select opponent, opponent_sprite from battles where id = ${battle}`;

      return [String(rows[0].opponent), String(rows[0].opponent_sprite)];
    }

    const run = await open();
    const started = await startDungeonFight(player.uid, run.id, findFoe(run, 'guard').id, [], NOW);

    if (!isFightStart(started)) {
      throw new Error(`expected a battle, got ${JSON.stringify(started)}`);
    }

    const [aceName, aceSheet] = await readOpponent(started.battle);

    // An ace by the name of the class their seed draws, in that class's sheet, as the board shows them
    const guard = findFoe(run, 'guard');
    const seed = `${run.seedKey}:${guard.id}`;
    const ace = drawSummitAce(seed);
    const sheet = getFoeSheet(DungeonKind.Summit, getRunFloor(run), guard);

    expect(TRAINER_CHARSETS[ace]).toContain(sheet);
    expect([aceName, aceSheet]).toEqual([trainerNameIn(ace, sheet), sheet]);
    await finishBattle(player.uid, started.battle, BattleOutcome.Won);
    await settleDungeonFight(player.uid, run.id, guard.id, started.battle, NOW);

    const climbed = await advanceDungeonRun(player.uid, run.id, NOW);

    if (climbed === 'refused') {
      throw new Error('the climb was refused');
    }

    const top = await climbToLegend(climbed);
    const legend = rollSummitLegend(top.seedKey);
    const boss = await startDungeonFight(player.uid, top.id, findFoe(top, 'boss').id, [], NOW);

    if (!isFightStart(boss)) {
      throw new Error(`expected a battle, got ${JSON.stringify(boss)}`);
    }
    expect(await readOpponent(boss.battle)).toEqual([
      LEGEND_NAMES[legend],
      LEGEND_CHARSETS[legend][0],
    ]);
  });

  it('refuses another player’s run', async () => {
    const run = await open();
    const guard = findFoe(run, 'guard');

    expect(await readThrown(startDungeonFight(rival.uid, run.id, guard.id, [], NOW))).toBe(
      'not-yours',
    );
    expect(await readThrown(advanceDungeonRun(rival.uid, run.id, NOW))).toBe('not-yours');
    expect(await readThrown(clearDungeonRunAndReward(rival.uid, run.id, NOW))).toBe('not-yours');
  });

  it('fields each ace out of the pool of the class that names them, five each', () => {
    for (let at = 0; at < 20; at++) {
      const seed = `${gate.key}:0:0:0:${at}`;
      const pool = new Set(getTrainerPool(drawSummitAce(seed)));
      const party = createSummitAceParty(seed);

      expect(party).toHaveLength(5);
      expect(createSummitAceParty(seed)).toEqual(party);
      for (const [species] of party) {
        expect(pool.has(species)).toBe(true);
      }
    }
  });

  it('pays the mark and the purse once when two clears race', async () => {
    const top = await climbToLegend(await open());
    const legend = rollSummitLegend(top.seedKey);
    const before = await readGold();

    await fight(top, findFoe(top, 'boss'), BattleOutcome.Won);

    const paid = (await readGold()) - before;
    const answers = await Promise.all([
      clearDungeonRunAndReward(player.uid, top.id, NOW),
      clearDungeonRunAndReward(player.uid, top.id, NOW),
    ]);

    for (const answer of answers) {
      expect(answer).not.toBe('refused');
    }
    expect((await readAward(LEGEND_HONORS[legend]))?.wins).toBe(1);
    expect(await readCounter()).toBe(1);
    // The purse was the fight's, and neither clear paid it again
    expect((await readGold()) - before).toBe(paid);
    expect(paid).toBeGreaterThanOrEqual(250000);
  });
});
