import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  CHAMPION_FLOOR,
  LANDING_FLOOR,
  type TowerLeague,
} from '../../src/data/overworld/dungeon-elite-four';
import { getRoadClearKey } from '../../src/data/overworld/dungeon-victory-road';
import {
  CHAMPION_TITLES,
  ELITE_MEMBER_CHARSETS,
  ELITE_MEMBER_HONORS,
  ELITE_MEMBER_NAMES,
} from '../../src/data/overworld/experts';
import Landmark from '../../src/data/overworld/landmark';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getDungeonKey,
  getSharedWindow,
  isFightStart,
} from '../../src/model/dungeon-record';
import { Foe, Metric } from '../../src/model/quest-record';
import { readRefusal } from '../../src/model/refusal';
import { stopIdOf } from '../../src/model/stop-record';
import getWorld, { WORLD_GENERATION } from '../../src/overworld/current';
import { Depth } from '../../src/overworld/depth';
import { dungeonAt } from '../../src/overworld/dungeon/entrances';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import ChunkSnapshot from '../../src/overworld/chunk-snapshot';
import findKeyTower from '../../src/overworld/dungeon/towers';
import { readHallOfFame } from '../../src/server/dungeon-elite-four';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { readDungeonGates } from '../../src/server/dungeon-gates';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { getFoeSheet } from '../../src/canvas/dungeon/look';
import { finishBattle } from '../../src/server/raids';
import { claimStopReward, enterStop, startStopBattle } from '../../src/server/stops';
import { findTowerLots } from '../overworld/dungeon/elite-four/towers';

/**
 * The League tower against the real tables: its badge gate, the climb
 * from the landing, what each win pays and how often, the Hall of Fame,
 * and the old single fights retired. Fights are stamped through
 * `finishBattle`, as the browser's report does.
 */

let player: Actor;
let rival: Actor;
let gate: DungeonGate;
let tower: TowerLeague;
let chunkX: number;
let chunkY: number;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();

/** The guard (the member, or the Champion on the top floor) of a ladder floor */
function getGuardId(floor: number): string {
  return `${floor}:0:0`;
}

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), level: 100, health: 400 })}`;
}

async function grantBadges(who: Actor): Promise<void> {
  for (const badge of tower.badges) {
    await sql`
      insert into awards (player, award, earned_at, wins) values (${who.uid}, ${badge}, ${NOW}, 1)
      on conflict do nothing
    `;
  }
}

/** Victory Road walked at this tower, so climbs start at the landing */
async function grantRoad(who: Actor): Promise<void> {
  await sql`
    insert into dungeon_clears (generation, player, key, first_at)
    values (${WORLD_GENERATION}, ${who.uid}, ${getRoadClearKey(gate.key)}, ${NOW})
    on conflict do nothing
  `;
}

async function open(who: Actor = player, party = ['e4-a', 'e4-b']): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(who.uid, gate, party, null, NOW);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** Start a fight, stamp how it went, and settle it */
async function fight(run: DungeonRunRecord, foe: string, outcome: BattleOutcome): Promise<void> {
  const started = await startDungeonFight(player.uid, run.id, foe, [], NOW);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(player.uid, started.battle, outcome);
  await settleDungeonFight(player.uid, run.id, foe, started.battle, NOW);
}

/** Beat each member on the way up, climbing after each, to the Champion's floor */
async function climbToChampion(run: DungeonRunRecord): Promise<void> {
  for (let floor = run.floor; floor < CHAMPION_FLOOR; floor++) {
    await fight(run, getGuardId(floor), BattleOutcome.Won);
    expect(await advanceDungeonRun(player.uid, run.id, NOW)).not.toBe('refused');
  }
}

async function readWins(award: number, who: Actor = player): Promise<number> {
  const rows = await sql`select wins from awards where player = ${who.uid} and award = ${award}`;

  return rows.length === 0 ? 0 : Number(rows[0].wins);
}

async function readCounter(foe: Foe): Promise<number> {
  const rows = await sql`
    select count from quest_progress
    where player = ${player.uid} and metric = ${Metric.BattleWins} and param = ${foe}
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

beforeAll(async () => {
  registerData();
  await clearAll();
  player = await actor('league-player');
  rival = await actor('league-rival');

  // A real League gate in the server's own world
  const [lot] = findTowerLots(getWorld(), 1);
  const ref = dungeonAt(lot.chunk, lot.cell);
  const found = ref == null ? null : findKeyTower(ref.key);

  if (ref == null || found == null) {
    throw new Error('no League gate near the origin');
  }
  gate = { kind: ref.kind, key: ref.key, cell: ref.cell };
  tower = found;
  chunkX = lot.chunk.x;
  chunkY = lot.chunk.y;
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
  await sql`delete from caught where id like 'e4-%'`;
  await plant('e4-a', player.uid);
  await plant('e4-b', player.uid);
  await plant('e4-r', rival.uid);
});

describe('the League gate', () => {
  it('stays shut, and shows locked, without the region’s whole badge case', async () => {
    expect(await openDungeonRun(player.uid, gate, ['e4-a'], null, NOW)).toBe('barred');
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([
      [gate.key, 'locked'],
    ]);

    // One badge short is still shut
    for (const badge of tower.badges.slice(1)) {
      await sql`insert into awards (player, award, earned_at, wins) values (${player.uid}, ${badge}, ${NOW}, 1)`;
    }
    expect(await openDungeonRun(player.uid, gate, ['e4-a'], null, NOW)).toBe('barred');
  });

  it('opens at the landing for the whole badge case and the road walked', async () => {
    await grantBadges(player);
    await grantRoad(player);

    const run = await open();

    expect(run.floor).toBe(LANDING_FLOOR);
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([]);
  });

  it('refuses a League key where no gate stands', async () => {
    await grantBadges(player);

    const parts = gate.key.split(':');
    const cell = (Number(parts.at(-1)) + 1) % 256;
    const moved: DungeonGate = {
      kind: DungeonKind.EliteFour,
      key: getDungeonKey(
        WORLD_GENERATION,
        DungeonKind.EliteFour,
        Depth.Surface,
        chunkX,
        chunkY,
        cell,
      ),
      cell,
    };

    expect(await readThrown(openDungeonRun(player.uid, moved, ['e4-a'], null, NOW))).toBe(
      'invalid',
    );
  });
});

describe('the climb', () => {
  beforeEach(async () => {
    await grantBadges(player);
    await grantRoad(player);
  });

  it('fails the run on a lost fight, and the next climb starts at the landing again', async () => {
    const run = await open();

    await fight(run, getGuardId(LANDING_FLOOR), BattleOutcome.Won);
    await advanceDungeonRun(player.uid, run.id, NOW);
    await fight(run, getGuardId(LANDING_FLOOR + 1), BattleOutcome.Lost);

    const rows = await sql`select status from dungeon_runs where id = ${run.id}`;

    expect(rows[0].status).toBe('failed');
    expect((await open()).floor).toBe(LANDING_FLOOR);
  });

  it('keeps the member’s name and sheet on the battle row', async () => {
    const run = await open();
    const member = tower.members[0];
    const started = await startDungeonFight(player.uid, run.id, getGuardId(LANDING_FLOOR), [], NOW);

    if (!isFightStart(started)) {
      throw new Error(`expected a battle, got ${JSON.stringify(started)}`);
    }

    const rows =
      await sql`select opponent, opponent_sprite from battles where id = ${started.battle}`;

    let guard: FloorFoe | null = null;

    for (const foe of getRunFloor(run).foes) {
      if (foe.id === getGuardId(LANDING_FLOOR)) {
        guard = foe;
      }
    }
    expect(guard).not.toBeNull();
    // The board's own sheet, which is the member's
    expect([rows[0].opponent, rows[0].opponent_sprite]).toEqual([
      ELITE_MEMBER_NAMES[member],
      guard == null ? null : getFoeSheet(DungeonKind.EliteFour, getRunFloor(run), guard),
    ]);
    expect(rows[0].opponent_sprite).toBe(ELITE_MEMBER_CHARSETS[member][0]);
  });

  it('pays each member’s mark once per window, and counts the win once', async () => {
    const member = tower.members[0];
    const first = await open();

    await fight(first, getGuardId(LANDING_FLOOR), BattleOutcome.Won);
    expect(await readWins(ELITE_MEMBER_HONORS[member])).toBe(1);
    expect(await readCounter(Foe.EliteFour)).toBe(1);

    // A trainer beats the party, and the member is beaten again in a
    // fresh climb the same window: nothing more
    await fight(first, `${LANDING_FLOOR}:0:1`, BattleOutcome.Lost);

    const second = await open();

    await fight(second, getGuardId(LANDING_FLOOR), BattleOutcome.Won);
    expect(await readWins(ELITE_MEMBER_HONORS[member])).toBe(1);
    expect(await readCounter(Foe.EliteFour)).toBe(1);
  });

  it('pays the title only at the top of a full climb, once, and moves the counters', async () => {
    const run = await open();
    const title = CHAMPION_TITLES[tower.champion];

    await climbToChampion(run);
    // Every member beaten, the Champion not yet: no title
    expect(await readWins(title)).toBe(0);
    expect(await readCounter(Foe.EliteFour)).toBe(4);
    for (const member of tower.members) {
      expect(await readWins(ELITE_MEMBER_HONORS[member])).toBe(1);
    }

    const before = await readGold();

    await fight(run, getGuardId(CHAMPION_FLOOR), BattleOutcome.Won);

    // The Champion's purse is in the Gold table's band
    const purse = (await readGold()) - before;

    expect(purse).toBeGreaterThanOrEqual(150000);
    expect(purse).toBeLessThanOrEqual(600000);

    const cleared = await clearDungeonRunAndReward(player.uid, run.id, NOW);

    expect(cleared).not.toBe('refused');
    expect(await readWins(title)).toBe(1);
    expect(await readCounter(Foe.Champion)).toBe(1);

    // A clear asked again runs the hook again and pays nothing more
    await clearDungeonRunAndReward(player.uid, run.id, NOW);
    expect(await readWins(title)).toBe(1);
    expect(await readCounter(Foe.Champion)).toBe(1);

    // And the tower is shut for the window
    expect(await openDungeonRun(player.uid, gate, ['e4-a'], null, NOW)).toBe('cleared');
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([
      [gate.key, 'cleared'],
    ]);
  });
});

describe('the Hall of Fame', () => {
  it('lists only the clears of this window, in the run’s own window', async () => {
    const windowAt = getSharedWindow(NOW);

    async function plantClear(who: Actor, id: string, at: number, after = 1000): Promise<void> {
      await sql`
        insert into dungeon_runs
          (id, player, key, kind, cell, window_at, floor, status, party, partner, beaten,
           started_at, updated_at, generation)
        values
          (${id}, ${who.uid}, ${gate.key}, ${DungeonKind.EliteFour}, ${gate.cell}, ${at},
           ${CHAMPION_FLOOR}, 'cleared', ${sql.json([`${id}-catch`])}, null, ${sql.json([])},
           ${at}, ${at + after}, ${WORLD_GENERATION})
      `;
    }

    // A clear in the window before, ended after the turn, is not this window's
    await plantClear(rival, 'e4-old', windowAt - DUNGEON_WINDOW);
    expect(await readHallOfFame(gate.key, NOW)).toEqual([]);

    await plantClear(player, 'e4-now', windowAt);
    await plantClear(rival, 'e4-now-2', windowAt, 2000);

    const fame = await readHallOfFame(gate.key, NOW);

    // Names and clear times only: no account id leaves the server
    expect(fame.map((entry) => Object.keys(entry).sort())).toEqual([
      ['clearedAt', 'nickname'],
      ['clearedAt', 'nickname'],
    ]);
    expect(fame.map((entry) => entry.nickname)).toEqual(['league-player', 'league-rival']);
    expect(await readHallOfFame(gate.key, windowAt + DUNGEON_WINDOW)).toEqual([]);
  });
});

describe('the old single fights', () => {
  it('stage nothing from the League lot', async () => {
    await grantBadges(player);
    expect(await enterStop(player.uid, chunkX, chunkY, gate.cell, NOW, 0)).toBeNull();
  });

  it('neither fight nor pay a stored stop at a cell no stop stands on any more', async () => {
    const chunk = getWorld().getChunk(chunkX, chunkY);
    const snapshot = new ChunkSnapshot(chunk, NOW);
    let other = gate.cell;

    // The lot of the town's that is no fighter's: a former Champion lot is one of these
    for (const [cell, landmark] of chunk.getLandmarkCells()) {
      if (landmark === Landmark.Market || landmark === Landmark.WanderingNpc) {
        other = cell;
        break;
      }
    }

    for (const cell of new Set([gate.cell, other])) {
      const stop = stopIdOf(chunk, snapshot.npcTimestamp, cell, 0);
      const battle = `e4-stop-battle-${cell}`;
      const team = `e4-stop-team-${cell}`;

      await sql`
        insert into team_snapshots (id, player, alliance, catches)
        values (${team}, ${player.uid}, 1, '[]')
      `;
      await sql`
        insert into battles (id, raid_id, species, outcome, started_at, biome, weather, limits,
                             rules, opponent, opponent_sprite)
        values (${battle}, null, 25, ${BattleOutcome.Won}, ${NOW}, 0, 0, 0, 0, '', '')
      `;
      await sql`
        insert into battle_teams (battle_id, position, snapshot_id, player)
        values (${battle}, 1, ${team}, ${player.uid})
      `;
      await sql`
        insert into rocket_stops
          (generation, stop_id, player, battle_id, window_at, utc_offset,
           chunk_seed, chunk_x, chunk_y, cell, defeated)
        values
          (${WORLD_GENERATION}, ${stop}, ${player.uid}, ${battle}, ${snapshot.npcTimestamp}, 0,
           ${chunk.seed}, ${chunk.x}, ${chunk.y}, ${cell}, false)
      `;

      const before = await readGold();

      expect(await startStopBattle(player.uid, stop, ['e4-a'], NOW)).toBeNull();
      expect(await claimStopReward(player.uid, stop)).toBeNull();
      expect(await readGold()).toBe(before);

      // The row is still there to read
      const rows = await sql`select defeated from rocket_stops where stop_id = ${stop}`;

      expect(rows).toHaveLength(1);
      expect(rows[0].defeated).toBe(false);
    }
  });
});
