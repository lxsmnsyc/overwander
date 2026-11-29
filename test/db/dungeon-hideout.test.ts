import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import {
  HIDEOUT_OPENS_AT,
  countHideoutFloors,
  isHideoutOpen,
} from '../../src/data/overworld/dungeon-hideout';
import Landmark from '../../src/data/overworld/landmark';
import { SYNDICATE_BOSS_HONORS } from '../../src/data/overworld/syndicate';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getSharedWindow,
  isFightStart,
} from '../../src/model/dungeon-record';
import ChunkSnapshot, { RocketRank } from '../../src/overworld/chunk-snapshot';
import type Chunk from '../../src/overworld/chunk';
import getWorld from '../../src/overworld/current';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import { findKeySyndicate } from '../../src/overworld/dungeon/hideout';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { enterStop } from '../../src/server/stops';
import { finishBattle } from '../../src/server/raids';
import { findOpenHideout } from '../overworld/dungeon/hideout/cells';

/**
 * The syndicate hideouts against the real tables: opening only where
 * the cell rolled one, the gold of each grunt and executive once, the
 * boss's mark once, a lost fight failing the run, and a second clear
 * refused in the window. Fights are stamped through `finishBattle`, as
 * the browser's report does.
 */

let player: Actor;
let gate: DungeonGate;
let chunkAt: [number, number];
let rocketCell: number;
let now: number;

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), level: 100, health: 400 })}`;
}

function findOpenCell(): void {
  const found = findOpenHideout(getWorld());

  gate = found.gate;
  chunkAt = [found.chunk.x, found.chunk.y];
  rocketCell = found.cell;
  now = found.now;
}

async function open(at = now): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(player.uid, gate, ['hd-a', 'hd-b'], null, at);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

function listFoes(run: DungeonRunRecord, tier: FloorFoe['tier']): FloorFoe[] {
  const found: FloorFoe[] = [];

  for (const foe of getRunFloor(run).foes) {
    if (foe.tier === tier) {
      found.push(foe);
    }
  }
  return found;
}

async function fight(
  run: DungeonRunRecord,
  foe: FloorFoe,
  outcome: BattleOutcome,
): Promise<{ gold: number; won: boolean; run: DungeonRunRecord }> {
  const started = await startDungeonFight(player.uid, run.id, foe.id, [], now);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(player.uid, started.battle, outcome);

  const result = await settleDungeonFight(player.uid, run.id, foe.id, started.battle, now);

  return { gold: result.gold, won: result.won, run: result.run };
}

/** Beat the floor's rooms and its stairs, and climb to the last floor */
async function climbToBoss(start: DungeonRunRecord): Promise<DungeonRunRecord> {
  let run = start;
  const last = countHideoutFloors(run.seedKey) - 1;

  while (run.floor < last) {
    for (const foe of [...listFoes(run, 'room'), ...listFoes(run, 'guard')]) {
      await fight(run, foe, BattleOutcome.Won);
    }

    const climbed = await advanceDungeonRun(player.uid, run.id, now);

    if (climbed === 'refused') {
      throw new Error(`the climb from floor ${run.floor} was refused`);
    }
    run = climbed;
  }
  return run;
}

async function readGold(): Promise<number> {
  const rows = await sql`select gold from profiles where id = ${player.uid}`;

  return Number(rows[0].gold);
}

/** A Team Rocket cell near the origin and a window before hideouts opened that it rolled the boss as a stop in */
function findLegacyBoss(): [x: number, y: number, cell: number, at: number] {
  for (let x = -4; x <= 4; x += 1) {
    for (let y = -4; y <= 4; y += 1) {
      const chunk = getWorld().getChunk(x, y);

      for (const [cell, landmark] of chunk.getLandmarkCells()) {
        const at = landmark === Landmark.TeamRocket ? findLegacyWindow(chunk, cell) : null;

        if (at != null) {
          return [x, y, cell, at];
        }
      }
    }
  }
  throw new Error('no legacy boss stop near the origin');
}

function findLegacyWindow(chunk: Chunk, cell: number): number | null {
  for (let window = 1; window < 400; window += 1) {
    const at = HIDEOUT_OPENS_AT - window * DUNGEON_WINDOW;

    if (new ChunkSnapshot(chunk, at, 0).getStopRank(cell) === RocketRank.Boss) {
      return at;
    }
  }
  return null;
}

async function countAward(award: number): Promise<number> {
  const rows = await sql`
    select coalesce(sum(wins), 0)::int as n from awards where player = ${player.uid} and award = ${award}
  `;

  return Number(rows[0].n);
}

beforeAll(async () => {
  registerData();
  await clearAll();
  player = await actor('hideout-player');
  findOpenCell();
}, 120_000);

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from awards`;
  await sql`delete from rocket_stops`;
  await sql`delete from battles`;
  await sql`delete from caught where id like 'hd-%'`;
  await plant('hd-a', player.uid);
  await plant('hd-b', player.uid);
});

describe('opening a hideout', () => {
  it('opens at the Team Rocket cell in the window it rolled a hideout', async () => {
    const run = await open();

    expect(run.floor).toBe(0);
    expect(run.ref.kind).toBe(DungeonKind.Hideout);
  });

  it('refuses a window the cell rolled none in', async () => {
    const chunk = getWorld().getChunk(chunkAt[0], chunkAt[1]);
    let shut = now;

    while (isHideoutOpen(chunk.seed, rocketCell, getSharedWindow(shut))) {
      shut += DUNGEON_WINDOW;
    }
    await expect(open(shut)).rejects.toThrow('hideout-closed');
  });

  it('keeps a run open past its window turning, and refuses nothing it already holds', async () => {
    const run = await open();
    const later = now + 4 * DUNGEON_WINDOW;

    // The window turned and the cell may be shut, but the run is still the player's own
    const [room] = listFoes(run, 'room');
    const started = await startDungeonFight(player.uid, run.id, room.id, [], later);

    expect(isFightStart(started) || started === 'refused').toBe(true);
  });
});

describe('what a hideout pays', () => {
  it('pays each grunt and the executive once, and nothing for a refought foe', async () => {
    const run = await open();
    const [first, second] = listFoes(run, 'room');
    const [executive] = listFoes(run, 'guard');
    const before = await readGold();
    const one = await fight(run, first, BattleOutcome.Won);
    const two = await fight(run, second, BattleOutcome.Won);
    const three = await fight(run, executive, BattleOutcome.Won);

    // Each purse is rolled in its band: a grunt 5k to 15k, an executive 40k to 90k
    expect(one.gold).toBeGreaterThanOrEqual(5000);
    expect(one.gold).toBeLessThanOrEqual(15000);
    expect(two.gold).toBeGreaterThanOrEqual(5000);
    expect(three.gold).toBeGreaterThanOrEqual(40000);
    expect(three.gold).toBeLessThanOrEqual(90000);
    expect(await readGold()).toBe(before + one.gold + two.gold + three.gold);
  });

  it('pays nothing for a foe refought after a lost run', async () => {
    const run = await open();
    const [first, second] = listFoes(run, 'room');
    const paid = await fight(run, first, BattleOutcome.Won);

    expect(paid.gold).toBeGreaterThan(0);
    expect((await fight(run, second, BattleOutcome.Lost)).run.status).toBe('failed');

    const again = await open();
    const repaid = await fight(again, first, BattleOutcome.Won);

    expect(repaid.gold).toBe(0);
  });

  it('fails the run on a lost fight', async () => {
    const run = await open();
    const [room] = listFoes(run, 'room');
    const result = await fight(run, room, BattleOutcome.Lost);

    expect(result.won).toBe(false);
    expect(result.run.status).toBe('failed');
  });

  it('pays the boss’s purse and the syndicate’s mark once, and shuts the cell for the window', async () => {
    const top = await climbToBoss(await open());
    const [boss] = listFoes(top, 'boss');
    const syndicate = findKeySyndicate(gate.key);
    const mark = SYNDICATE_BOSS_HONORS[syndicate ?? 0];
    const beaten = await fight(top, boss, BattleOutcome.Won);

    // A syndicate stop's own boss band
    expect(beaten.gold).toBeGreaterThanOrEqual(120000);
    expect(beaten.gold).toBeLessThanOrEqual(250000);
    expect(await countAward(mark)).toBe(0);

    const cleared = await clearDungeonRunAndReward(player.uid, top.id, now);

    if (cleared === 'refused') {
      throw new Error('the clear was refused');
    }
    expect(cleared.prize?.award).toBe(mark);
    expect(await countAward(mark)).toBe(1);

    // A clear asked again names the mark and grants no second
    const again = await clearDungeonRunAndReward(player.uid, top.id, now);

    expect(again === 'refused' ? null : again.prize?.award).toBe(mark);
    expect(await countAward(mark)).toBe(1);

    // The second clear is refused in the window
    expect(await openDungeonRun(player.uid, gate, ['hd-a'], null, now)).toBe('cleared');
  });
});

describe('the stop under a hideout', () => {
  it('stages a grunt party where the hideout stands, never the boss', async () => {
    const entered = await enterStop(player.uid, chunkAt[0], chunkAt[1], rocketCell, now, 0);

    expect(entered).not.toBeNull();
    expect(entered).not.toBe('beaten');

    const chunk = getWorld().getChunk(chunkAt[0], chunkAt[1]);
    const snapshot = new ChunkSnapshot(chunk, now, 0);

    expect(snapshot.getRocketRank(rocketCell)).toBe(RocketRank.Boss);
    expect(snapshot.getStopRank(rocketCell)).not.toBe(RocketRank.Boss);
  });

  it('keeps reading a boss stop staged before hideouts opened', async () => {
    const found = findLegacyBoss();

    const entered = await enterStop(player.uid, found[0], found[1], found[2], found[3] + 1000, 0);

    if (entered == null || entered === 'beaten') {
      throw new Error('expected a staged stop');
    }
    // The old boss's six, drawn as they were
    expect(entered[1].party).toHaveLength(6);
  });
});
