import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import loadDungeonKinds from '../../src/server/dungeon-kinds';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  CHAMPION_FLOOR,
  LANDING_FLOOR,
  TOWER_FLOORS,
  type TowerLeague,
} from '../../src/data/overworld/dungeon-elite-four';
import { getRoadClearKey } from '../../src/data/overworld/dungeon-victory-road';
import { CHAMPION_TITLES } from '../../src/data/overworld/experts';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getDungeonKey,
  isFightStart,
} from '../../src/model/dungeon-record';
import getWorld, { WORLD_GENERATION } from '../../src/overworld/current';
import { Depth } from '../../src/overworld/depth';
import { dropDungeonEntrance, dungeonAt } from '../../src/overworld/dungeon/entrances';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import findKeyTower from '../../src/overworld/dungeon/towers';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import {
  advanceDungeonRun,
  claimDungeonStash,
  getRunFloor,
  leaveDungeonRun,
  markDungeonFoeBeaten,
  openDungeonRun,
  readDungeonStart,
} from '../../src/server/dungeons';
import { finishBattle } from '../../src/server/raids';
import { registerTestKind } from '../dungeon/test-kind';
import { findTowerLots } from '../overworld/dungeon/elite-four/towers';

/**
 * Victory Road against the real tables: floors 1 to 3 of the League
 * tower, the record the landing writes, where each climb starts after
 * a win or a loss, and what the road pays. Fights are stamped through
 * `finishBattle`, as the browser's report does.
 */

let player: Actor;
let gate: DungeonGate;
let tower: TowerLeague;
let other: { gate: DungeonGate; tower: TowerLeague };

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), level: 100, health: 400 })}`;
}

async function grantAward(award: number): Promise<void> {
  await sql`
    insert into awards (player, award, earned_at, wins) values (${player.uid}, ${award}, ${NOW}, 1)
    on conflict do nothing
  `;
}

async function grantBadges(of: TowerLeague): Promise<void> {
  for (const badge of of.badges) {
    await grantAward(badge);
  }
}

async function open(at: DungeonGate = gate, now = NOW, from?: 'start'): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(player.uid, at, ['vr-a', 'vr-b'], null, now, from);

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

/** Beat the guard and climb, floor by floor, until the run stands on `to` */
async function climbTo(start: DungeonRunRecord, to: number): Promise<DungeonRunRecord> {
  let run = start;

  while (run.floor < to) {
    await fight(run, findFoe(run, 'guard'), BattleOutcome.Won);

    const climbed = await advanceDungeonRun(player.uid, run.id, NOW);

    if (climbed === 'refused') {
      throw new Error(`the climb from floor ${run.floor} was refused`);
    }
    run = climbed;
  }
  return run;
}

async function readRoadKeys(): Promise<string[]> {
  const rows = await sql`
    select key from dungeon_clears where player = ${player.uid} and key like '%:road' order by key
  `;
  const keys: string[] = [];

  for (const row of rows) {
    keys.push(String(row.key));
  }
  return keys;
}

async function readStatus(run: DungeonRunRecord): Promise<string> {
  const rows = await sql`select status from dungeon_runs where id = ${run.id}`;

  return String(rows[0].status);
}

beforeAll(async () => {
  // These fixtures open Hideout runs at made-up keys, which no Team Rocket cell stands at,
  // and stand in for the kind's server side, which has to be loaded before they are
  dropDungeonEntrance(DungeonKind.Hideout);
  loadDungeonKinds();
  registerData();
  await clearAll();
  player = await actor('road-player');

  // Two real League gates in the server's own world, each its own region's
  const lots = findTowerLots(getWorld(), 2);
  const gates: { gate: DungeonGate; tower: TowerLeague }[] = [];

  for (const lot of lots) {
    const ref = dungeonAt(lot.chunk, lot.cell);
    const found = ref == null ? null : findKeyTower(ref.key);

    if (ref != null && found != null) {
      gates.push({ gate: { kind: ref.kind, key: ref.key, cell: ref.cell }, tower: found });
    }
  }
  if (gates.length < 2) {
    throw new Error('two League gates near the origin are needed');
  }
  gate = gates[0].gate;
  tower = gates[0].tower;
  other = gates[1];
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from awards`;
  await sql`delete from caught where id like 'vr-%'`;
  await plant('vr-a', player.uid);
  await plant('vr-b', player.uid);
  await grantBadges(tower);
});

describe('the first climb', () => {
  it('starts at floor 1 and runs through Victory Road to the Champion in one run', async () => {
    const run = await open();

    expect(run.floor).toBe(0);

    const top = await climbTo(run, CHAMPION_FLOOR);

    expect(top.id).toBe(run.id);
    expect(top.floor).toBe(TOWER_FLOORS - 1);
    await fight(top, findFoe(top, 'boss'), BattleOutcome.Won);
    expect(await clearDungeonRunAndReward(player.uid, top.id, NOW)).not.toBe('refused');
    expect(await readStatus(top)).toBe('cleared');
  });

  it('starts at floor 1 for a holder of the region’s Champion title without the road', async () => {
    await grantAward(CHAMPION_TITLES[tower.champion]);
    expect((await open()).floor).toBe(0);
  });
});

describe('the landing', () => {
  it('records the road for this region only, and for good', async () => {
    const run = await open();

    // Floors 1 and 2 record nothing, and neither does the win over
    // floor 3's stairs ace: the climb onto the landing does
    const third = await climbTo(run, LANDING_FLOOR - 1);

    expect(await readRoadKeys()).toEqual([]);
    await fight(third, findFoe(third, 'guard'), BattleOutcome.Won);
    expect(await readRoadKeys()).toEqual([]);
    expect(await readDungeonStart(player.uid, gate)).toBe(0);
    expect(await advanceDungeonRun(player.uid, third.id, NOW)).not.toBe('refused');
    expect(await readRoadKeys()).toEqual([getRoadClearKey(gate.key)]);
    expect(await readDungeonStart(player.uid, gate)).toBe(LANDING_FLOOR);

    // Later climbs start at the landing, windows later too
    await leaveDungeonRun(player.uid, run.id, NOW);

    const later = await open();

    expect(later.floor).toBe(LANDING_FLOOR);
    await leaveDungeonRun(player.uid, later.id, NOW);

    const turned = await open(gate, NOW + 9 * DUNGEON_WINDOW);

    expect(turned.floor).toBe(LANDING_FLOOR);
    await leaveDungeonRun(player.uid, turned.id, NOW + 9 * DUNGEON_WINDOW);

    // Another region's tower still starts at floor 1
    expect(other.gate.key).not.toBe(gate.key);
    await grantBadges(other.tower);
    expect((await open(other.gate)).floor).toBe(0);
  });
});

describe('a loss', () => {
  it('after floor 3’s stairs ace but before the climb records no road', async () => {
    const run = await climbTo(await open(), LANDING_FLOOR - 1);

    await fight(run, findFoe(run, 'guard'), BattleOutcome.Won);
    await fight(run, findFoe(run, 'room'), BattleOutcome.Lost);
    expect(await readStatus(run)).toBe('failed');
    expect(await readRoadKeys()).toEqual([]);
    expect((await open()).floor).toBe(0);
  });

  it('below the landing restarts the next climb at floor 1', async () => {
    const run = await climbTo(await open(), 1);

    await fight(run, findFoe(run, 'guard'), BattleOutcome.Lost);
    expect(await readStatus(run)).toBe('failed');
    expect((await open()).floor).toBe(0);
  });

  it('above the landing restarts the next climb at the landing', async () => {
    const run = await climbTo(await open(), LANDING_FLOOR + 1);

    await fight(run, findFoe(run, 'guard'), BattleOutcome.Lost);
    expect(await readStatus(run)).toBe('failed');
    expect((await open()).floor).toBe(LANDING_FLOOR);
  });
});

describe('what the road pays', () => {
  it('pays each room fight once per window, and nothing on a refight', async () => {
    const first = await open();
    const room = findFoe(first, 'room');
    const paid = await fight(first, room, BattleOutcome.Won);

    expect(paid).toBeGreaterThanOrEqual(25000);
    expect(paid).toBeLessThanOrEqual(120000);

    // The party loses to the stairs' ace, and a fresh climb the same
    // window beats the same trainer for nothing
    await fight(first, findFoe(first, 'guard'), BattleOutcome.Lost);

    const second = await open();

    expect(second.floor).toBe(0);
    expect(await fight(second, room, BattleOutcome.Won)).toBe(0);
    await leaveDungeonRun(player.uid, second.id, NOW);

    // The next window pays the same trainer again
    const later = NOW + DUNGEON_WINDOW;
    const next = await open(gate, later);

    expect(next.ref.windowAt).toBeGreaterThan(first.ref.windowAt);
    // The window's own floor is drawn from its own seed, so it has its own room foe
    expect(await fight(next, findFoe(next, 'room'), BattleOutcome.Won, later)).toBeGreaterThan(0);
  });

  it('opens from floor 1 when a road holder asks, and pays its room fights once per window', async () => {
    const run = await climbTo(await open(), LANDING_FLOOR);

    expect(await readRoadKeys()).toEqual([getRoadClearKey(gate.key)]);
    await leaveDungeonRun(player.uid, run.id, NOW);

    // The road holder asks for the start: floor 1, and its room fights
    // pay, since the first climb beat only the stairs' aces
    const first = await open(gate, NOW, 'start');

    expect(first.floor).toBe(0);

    const room = findFoe(first, 'room');
    const paid = await fight(first, room, BattleOutcome.Won);

    expect(paid).toBeGreaterThanOrEqual(25000);
    await leaveDungeonRun(player.uid, first.id, NOW);

    // Asked again the same window, the same trainer pays nothing
    const second = await open(gate, NOW, 'start');

    expect(second.floor).toBe(0);
    expect(await fight(second, room, BattleOutcome.Won)).toBe(0);
    await leaveDungeonRun(player.uid, second.id, NOW);

    // Without asking, the climb starts at the landing
    expect((await open()).floor).toBe(LANDING_FLOOR);
  });

  it('holds no stash and pays no item', async () => {
    let run = await open();

    for (let floor = 0; floor < LANDING_FLOOR; floor++) {
      const drawn = getRunFloor(run);

      expect(drawn.stashes).toEqual([]);
      // Where the generator would have put a stash, nothing is claimed
      for (const room of drawn.rooms) {
        expect(await claimDungeonStash(player.uid, run.id, `${floor}:${room.id}:stash`, NOW)).toBe(
          'refused',
        );
      }
      run = await climbTo(run, floor + 1);
    }

    const paid = await sql`select pay_key from dungeon_paid where pay_key like '%stash%'`;

    expect(paid).toEqual([]);
  });
});

describe('the climb hook', () => {
  it('undoes the climb when a kind’s onClimbed throws', async () => {
    // A kind of its own, so the League's hooks stay as they are
    registerTestKind(DungeonKind.Hideout, {
      onClimbed: async () => {
        await Promise.resolve();
        throw new Error('the climb hook failed');
      },
    });

    const hideout: DungeonGate = {
      kind: DungeonKind.Hideout,
      key: getDungeonKey(WORLD_GENERATION, DungeonKind.Hideout, Depth.Surface, 4, -2, 9),
      cell: 9,
    };
    const run = await open(hideout);
    const guard = findFoe(run, 'guard');

    expect(await markDungeonFoeBeaten(player.uid, run.id, guard.id, NOW)).not.toBe('refused');
    await expect(advanceDungeonRun(player.uid, run.id, NOW)).rejects.toThrow(
      'the climb hook failed',
    );

    const rows = await sql`select floor, beaten from dungeon_runs where id = ${run.id}`;

    expect(Number(rows[0].floor)).toBe(0);
    expect(rows[0].beaten).toEqual([guard.id]);
  });
});
