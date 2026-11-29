import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import loadDungeonKinds from '../../src/server/dungeon-kinds';
import { dropDungeonEntrance } from '../../src/overworld/dungeon/entrances';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import BATTLE_TIMEOUT from '../../src/model/battle-lock';
import BattleOutcome from '../../src/model/battle-outcome';
import { asCatchSnapshot } from '../../src/model/catch-snapshot';
import {
  type DungeonFightResult,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getDungeonKey,
  isFightStart,
} from '../../src/model/dungeon-record';
import { readRefusal } from '../../src/model/refusal';
import { WORLD_GENERATION } from '../../src/overworld/current';
import { Depth } from '../../src/overworld/depth';
import { ladderFloor } from '../../src/overworld/dungeon/floor';
import { registerRunFloor } from '../../src/overworld/dungeon/run-floor';
import { ROCKET_GRUNT_GOLD } from '../../src/overworld/stop/gold';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { advanceDungeonRun, openDungeonRun } from '../../src/server/dungeons';
import type * as Profile from '../../src/server/profile';
import { moveGoldIn } from '../../src/server/profile';
import { finishBattle } from '../../src/server/raids';
import { corridorFixture } from '../dungeon/fixture-floors';
import { type TestKindCalls, registerTestKind } from '../dungeon/test-kind';

// Every gold move is let through and written down, so the reason a
// purse is paid under can be read back
vi.mock('../../src/server/profile', async (original) => {
  const actual = await original<typeof Profile>();

  return { ...actual, moveGoldIn: vi.fn(actual.moveGoldIn) };
});

/**
 * Fights in a run against the real tables: what a start stages, what a
 * settle pays and when, and who may do either. The battle's outcome is
 * stamped through `finishBattle`, as the browser's report does.
 */

let player: Actor;
let rival: Actor;
let calls: TestKindCalls;

// The battle lock reads the real clock, so the fights start on it
const NOW = Date.now();
const ROOM_FOE = '0:1:0';
const GUARD = '1:0:0';
const BOSS = '2:0:0';

/**
 * A hideout of three floors: the corridor fixture (one room foe, stairs
 * with no guard), a ladder with a guard, then a ladder with the boss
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

function createRef(cell: number): DungeonGate {
  return {
    kind: DungeonKind.Hideout,
    key: getDungeonKey(WORLD_GENERATION, DungeonKind.Hideout, Depth.Surface, 4, -2, cell),
    cell,
  };
}

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql(caughtRow(id, owner))}`;
}

async function open(party: string[], who: Actor = player, cell = 1): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(who.uid, createRef(cell), party, null, NOW);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

async function start(run: DungeonRunRecord, foe: string, who: Actor = player): Promise<string> {
  const started = await startDungeonFight(who.uid, run.id, foe, [], NOW);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle, got ${JSON.stringify(started)}`);
  }
  return started.battle;
}

/** Start a fight, stamp how it went, and settle it */
async function fight(
  run: DungeonRunRecord,
  foe: string,
  outcome: BattleOutcome,
): Promise<DungeonFightResult> {
  const battle = await start(run, foe);

  await finishBattle(player.uid, battle, outcome);
  return settleDungeonFight(player.uid, run.id, foe, battle, NOW);
}

/** Beat every foe up to the boss, climbing as each floor allows */
async function climbToBoss(run: DungeonRunRecord): Promise<void> {
  await fight(run, ROOM_FOE, BattleOutcome.Won);
  await advanceDungeonRun(player.uid, run.id, NOW);
  await fight(run, GUARD, BattleOutcome.Won);
  await advanceDungeonRun(player.uid, run.id, NOW);
  await fight(run, BOSS, BattleOutcome.Won);
}

async function readStatus(run: DungeonRunRecord): Promise<string> {
  const rows = await sql`select status from dungeon_runs where id = ${run.id}`;

  return String(rows[0].status);
}

async function readOutcome(battle: string): Promise<number> {
  const rows = await sql`select outcome from battles where id = ${battle}`;

  return Number(rows[0].outcome);
}

async function readGold(who: Actor = player): Promise<number> {
  const rows = await sql`select gold from profiles where id = ${who.uid}`;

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
  // These fixtures open Hideout runs at made-up keys, which no Team Rocket cell stands at,
  // and stand in for the kind's server side, which has to be loaded before they are
  dropDungeonEntrance(DungeonKind.Hideout);
  loadDungeonKinds();
  registerData();
  registerRunFloor(DungeonKind.Hideout, drawFloor);
  await clearAll();
  player = await actor('fights-player');
  rival = await actor('fights-rival');
});

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from caught where id like 'df-%'`;
  calls = registerTestKind(DungeonKind.Hideout);
  vi.mocked(moveGoldIn).mockClear();
  await plant('df-a', player.uid);
  await plant('df-b', player.uid);
});

describe('starting a fight', () => {
  it('fields the run party, held by the run, against the foe', async () => {
    const run = await open(['df-a', 'df-b']);
    const battle = await start(run, ROOM_FOE);
    const teams = await sql`
      select bt.position, bt.player, ts.catches from battle_teams bt
      join team_snapshots ts on ts.id = bt.snapshot_id
      where bt.battle_id = ${battle} order by bt.position
    `;
    const fielded: string[] = [];

    const catches: unknown = teams[1].catches;

    for (const entry of Array.isArray(catches) ? catches : []) {
      fielded.push(asCatchSnapshot(entry).caught);
    }
    expect(teams).toHaveLength(2);
    expect(teams[0].player).toBeNull();
    expect(teams[1].player).toBe(player.uid);
    expect(fielded).toEqual(['df-a', 'df-b']);
    // The run still holds them, and the battle has them too
    const held = await sql`select dungeon_run, locked_at from caught where id = 'df-a'`;

    expect(held[0].dungeon_run).toBe(run.id);
    expect(Number(held[0].locked_at)).toBe(NOW);
  });

  it('counts a fight still going as fled when the next starts, and fails the run', async () => {
    const run = await open(['df-a']);
    const battle = await start(run, ROOM_FOE);

    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [], NOW)).toBe('refused');
    expect(await readStatus(run)).toBe('failed');
    expect(await readOutcome(battle)).toBe(BattleOutcome.Lost);
  });

  it('stamps a fight left going past the battle timeout lost, and fails the run', async () => {
    const run = await open(['df-a']);
    const battle = await start(run, ROOM_FOE);

    // Asked once the battle timeout has passed on the server's clock
    const later = NOW + BATTLE_TIMEOUT + 1;

    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [], later)).toBe('refused');
    expect(await readStatus(run)).toBe('failed');
    expect(await readOutcome(battle)).toBe(BattleOutcome.Lost);
  });

  it('settles a win nobody settled on the next start, paying it once', async () => {
    const run = await open(['df-a']);
    const before = await readGold();
    const battle = await start(run, ROOM_FOE);

    // The fight is won and the settle never arrives
    await finishBattle(player.uid, battle, BattleOutcome.Won);
    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [], NOW)).toBe('beaten');

    const paid = await readGold();

    expect(paid).toBeGreaterThan(before);
    expect(calls.won).toEqual([ROOM_FOE]);
    expect(await readStatus(run)).toBe('active');
    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [], NOW)).toBe('beaten');

    const late = await settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW);

    expect(late.gold).toBe(0);
    expect(await readGold()).toBe(paid);
    expect(calls.won).toEqual([ROOM_FOE]);
  });

  it('fails the run on a lost fight nobody settled', async () => {
    const run = await open(['df-a']);
    const battle = await start(run, ROOM_FOE);

    await finishBattle(player.uid, battle, BattleOutcome.Lost);
    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [], NOW)).toBe('refused');
    expect(await readStatus(run)).toBe('failed');
  });

  it('refuses a foe that is not on the floor', async () => {
    const run = await open(['df-a']);

    expect(await startDungeonFight(player.uid, run.id, GUARD, [], NOW)).toBe('refused');
    expect(await startDungeonFight(player.uid, run.id, '0:9:0', [], NOW)).toBe('refused');
  });

  it('answers beaten for a foe already beaten this run', async () => {
    const run = await open(['df-a']);

    await fight(run, ROOM_FOE, BattleOutcome.Won);
    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [], NOW)).toBe('beaten');
  });

  it('refuses a rented hand where the kind takes none', async () => {
    const run = await open(['df-a']);

    expect(await startDungeonFight(player.uid, run.id, ROOM_FOE, [0, 1, 2], NOW)).toBe('refused');
  });

  it('refuses a fight in another player run', async () => {
    const run = await open(['df-a']);

    expect(await readThrown(startDungeonFight(rival.uid, run.id, ROOM_FOE, [], NOW))).toBe(
      'not-yours',
    );
  });
});

describe('settling a fight', () => {
  it('pays a won fight once, through grantGold with reason dungeon-reward', async () => {
    const run = await open(['df-a']);
    const before = await readGold();
    const battle = await start(run, ROOM_FOE);

    await finishBattle(player.uid, battle, BattleOutcome.Won);

    const settled = await settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW);
    const again = await settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW);

    expect(settled.won).toBe(true);
    expect(settled.run.beaten).toEqual([ROOM_FOE]);
    expect(settled.gold).toBeGreaterThanOrEqual(ROCKET_GRUNT_GOLD[0]);
    expect(settled.gold).toBeLessThanOrEqual(ROCKET_GRUNT_GOLD[1]);
    expect(again.gold).toBe(0);
    expect(await readGold()).toBe(before + settled.gold);
    expect(calls.won).toEqual([ROOM_FOE]);

    const reasons: unknown[] = [];

    for (const call of vi.mocked(moveGoldIn).mock.calls) {
      reasons.push([call[2], call[3]]);
    }
    expect(reasons).toEqual([[settled.gold, 'dungeon-reward']]);
  });

  it('fails the run on a loss, keeping what the won fights paid', async () => {
    const run = await open(['df-a']);
    const won = await fight(run, ROOM_FOE, BattleOutcome.Won);
    const climbed = await advanceDungeonRun(player.uid, run.id, NOW);

    expect(climbed).not.toBe('refused');

    const lost = await fight(run, GUARD, BattleOutcome.Lost);
    const lock = await sql`select dungeon_run from caught where id = 'df-a'`;

    expect(lost.won).toBe(false);
    expect(lost.gold).toBe(0);
    expect(lost.run.status).toBe('failed');
    expect(lock[0].dungeon_run).toBeNull();
    expect(won.gold).toBeGreaterThan(0);
    expect(await sql`select 1 from dungeon_paid`).toHaveLength(1);
  });

  it('pays nothing for a foe refought after a failed run in the same window', async () => {
    const first = await open(['df-a']);
    const paid = await fight(first, ROOM_FOE, BattleOutcome.Won);

    await advanceDungeonRun(player.uid, first.id, NOW);
    await fight(first, GUARD, BattleOutcome.Lost);

    const gold = await readGold();
    const second = await open(['df-a']);
    const refought = await fight(second, ROOM_FOE, BattleOutcome.Won);

    expect(paid.gold).toBeGreaterThan(0);
    expect(refought.won).toBe(true);
    expect(refought.gold).toBe(0);
    expect(refought.run.beaten).toEqual([ROOM_FOE]);
    expect(await readGold()).toBe(gold);
  });

  it('counts a fight walked out of as a loss, and frees the battle lock', async () => {
    const run = await open(['df-a']);
    const battle = await start(run, ROOM_FOE);
    const fled = await settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW);
    const rows = await sql`select outcome from battles where id = ${battle}`;
    const lock = await sql`select locked_at from caught where id = 'df-a'`;

    expect(fled.won).toBe(false);
    expect(fled.run.status).toBe('failed');
    expect(Number(rows[0].outcome)).toBe(BattleOutcome.Lost);
    expect(Number(lock[0].locked_at)).toBe(0);
  });

  it('refuses a battle staged for another foe or another run', async () => {
    const run = await open(['df-a']);
    const other = await open(['df-b'], player, 2);
    const battle = await start(run, ROOM_FOE);

    expect(await readThrown(settleDungeonFight(player.uid, run.id, GUARD, battle, NOW))).toBe(
      'invalid',
    );
    expect(await readThrown(settleDungeonFight(player.uid, other.id, ROOM_FOE, battle, NOW))).toBe(
      'invalid',
    );
    expect(await readThrown(settleDungeonFight(player.uid, run.id, ROOM_FOE, 'made-up', NOW))).toBe(
      'invalid',
    );
  });

  it('refuses a fight in another player run', async () => {
    const run = await open(['df-a']);
    const battle = await start(run, ROOM_FOE);

    expect(await readThrown(settleDungeonFight(rival.uid, run.id, ROOM_FOE, battle, NOW))).toBe(
      'not-yours',
    );
  });
});

describe('racing and retried settles', () => {
  it('pays two racing winning settles one purse and one hook', async () => {
    const run = await open(['df-a']);
    const before = await readGold();
    const battle = await start(run, ROOM_FOE);

    await finishBattle(player.uid, battle, BattleOutcome.Won);

    const settled = await Promise.all([
      settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW),
      settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW),
    ]);
    const golds = [settled[0].gold, settled[1].gold].sort((a, b) => a - b);

    expect(golds[0]).toBe(0);
    expect(golds[1]).toBeGreaterThan(0);
    expect(await readGold()).toBe(before + golds[1]);
    expect(calls.won).toEqual([ROOM_FOE]);
  });

  it('undoes a win whose hook throws, and pays it once when sent again', async () => {
    let failures = 1;
    const won: string[] = [];

    registerTestKind(DungeonKind.Hideout, {
      onFoeWon: async (_run, foe) => {
        await Promise.resolve();
        if (failures > 0) {
          failures -= 1;
          throw new Error('hook failed');
        }
        won.push(foe.id);
      },
    });

    const run = await open(['df-a']);
    const before = await readGold();
    const battle = await start(run, ROOM_FOE);

    await finishBattle(player.uid, battle, BattleOutcome.Won);
    await expect(settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW)).rejects.toThrow(
      'hook failed',
    );
    expect(await readGold()).toBe(before);

    const settled = await settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW);
    const again = await settleDungeonFight(player.uid, run.id, ROOM_FOE, battle, NOW);

    expect(settled.gold).toBeGreaterThan(0);
    expect(again.gold).toBe(0);
    expect(await readGold()).toBe(before + settled.gold);
    expect(won).toEqual([ROOM_FOE]);
  });
});

describe('the kind hooks', () => {
  it('write through the transaction they are handed, the run row included', async () => {
    const touched: string[] = [];

    registerTestKind(DungeonKind.Hideout, {
      onFoeWon: async (won, _foe, transaction) => {
        // The settle holds this row: a write on another connection would wait on itself
        await transaction`update dungeon_runs set updated_at = updated_at where id = ${won.id}`;
        touched.push('won');
      },
      onCleared: async (done, transaction) => {
        await transaction`update dungeon_runs set updated_at = updated_at where id = ${done.id}`;
        touched.push('cleared');
      },
    });

    const run = await open(['df-a']);

    await climbToBoss(run);
    expect(await clearDungeonRunAndReward(player.uid, run.id, NOW)).not.toBe('refused');
    expect(touched).toEqual(['won', 'won', 'won', 'cleared']);
  });
});

describe('clearing a run', () => {
  it('hands the cleared run to the kind once', async () => {
    const run = await open(['df-a']);

    await climbToBoss(run);

    const cleared = await clearDungeonRunAndReward(player.uid, run.id, NOW);

    expect(cleared).not.toBe('refused');
    expect(calls.cleared).toEqual([run.id]);
  });

  it('runs the hook again on a clear asked after the hook threw', async () => {
    let failures = 1;
    const cleared: string[] = [];

    registerTestKind(DungeonKind.Hideout, {
      onCleared: async (done) => {
        await Promise.resolve();
        if (failures > 0) {
          failures -= 1;
          throw new Error('hook failed');
        }
        cleared.push(done.id);
      },
    });

    const run = await open(['df-a']);

    await climbToBoss(run);
    await expect(clearDungeonRunAndReward(player.uid, run.id, NOW)).rejects.toThrow('hook failed');
    expect(await readStatus(run)).toBe('cleared');

    const retried = await clearDungeonRunAndReward(player.uid, run.id, NOW);

    expect(retried === 'refused' ? null : retried.status).toBe('cleared');
    expect(cleared).toEqual([run.id]);
  });

  it('refuses a clear of a run that is not cleared and cannot be', async () => {
    const run = await open(['df-a']);

    expect(await clearDungeonRunAndReward(player.uid, run.id, NOW)).toBe('refused');
    expect(calls.cleared).toEqual([]);
  });
});
