import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import { asNumber, asNumberArray, asRecordArray } from '../../src/model/normalize';
import { MAX_LEVEL } from '../../src/data/constants/levels';
import { MAX_IV, STAT_ORDER, unpackIVs } from '../../src/data/constants/stats';
import Abilities from '../../src/data/ids/abilities';
import { Items } from '../../src/data/ids/items';
import { LAIR_LEGEND_LABEL, countLairFloors } from '../../src/data/overworld/dungeon-lair';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getSharedWindow,
  isFightStart,
} from '../../src/model/dungeon-record';
import BattleOutcome from '../../src/model/battle-outcome';
import ChunkSnapshot from '../../src/overworld/chunk-snapshot';
import type Chunk from '../../src/overworld/chunk';
import getWorld from '../../src/overworld/current';
import { asOffset, toLocalTime } from '../../src/model/local-time';
import { RaidKind, raidId } from '../../src/model/raid-record';
import { writeRaid } from '../../src/server/raids/io';
import { tx } from '../../src/server/db';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import { rollKeyLegend } from '../../src/overworld/dungeon/lair';
import { EncounterType } from '../../src/overworld/encounter';
import { LEGENDARY_RAID_REWARD_LEVEL } from '../../src/overworld/raid';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { retireEncounter } from '../../src/server/overworld';
import loadDungeonKinds from '../../src/server/dungeon-kinds';
import { findDungeonKindSpec } from '../../src/server/dungeon-registry';
import { readDungeonGates } from '../../src/server/dungeon-gates';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { claimRaidReward, finishBattle, peekRaid } from '../../src/server/raids';
import { findLairGates } from '../overworld/dungeon/lair/gates';

/**
 * The legendary lairs against the real tables: the guarded legendary at
 * the end, what the hordes pay and leave and how often, the catch the
 * clear leaves, and a raid on the lair beside the gate. Fights are
 * stamped through `finishBattle`, as the browser's report does.
 */

let player: Actor;
let gate: DungeonGate;
let lairCell: number;
let chunkAt: [number, number];
let lairChunk: Chunk;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();

async function plant(id: string, owner: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, owner), level: 100, health: 400 })}`;
}

async function open(now = NOW): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(player.uid, gate, ['la-a', 'la-b'], null, now);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** The foes of a tier on the run's floor */
function listFoes(run: DungeonRunRecord, tier: FloorFoe['tier']): FloorFoe[] {
  const found: FloorFoe[] = [];

  for (const foe of getRunFloor(run).foes) {
    if (foe.tier === tier) {
      found.push(foe);
    }
  }
  return found;
}

/** Start a fight, stamp how it went, and settle it. Answers the settle and the battle id */
async function fight(
  run: DungeonRunRecord,
  foe: FloorFoe,
  outcome: BattleOutcome,
  now = NOW,
): Promise<{ gold: number; items: { item: Items; amount: number }[]; battle: string }> {
  const started = await startDungeonFight(player.uid, run.id, foe.id, [], now);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(player.uid, started.battle, outcome);

  const result = await settleDungeonFight(player.uid, run.id, foe.id, started.battle, now);

  return { gold: result.gold, items: result.prize?.items ?? [], battle: started.battle };
}

/** Beat every horde of each floor and climb, to the last floor */
async function climbToLegend(start: DungeonRunRecord, now = NOW): Promise<DungeonRunRecord> {
  let run = start;
  const last = countLairFloors(run.seedKey) - 1;

  while (run.floor < last) {
    for (const foe of [...listFoes(run, 'horde'), ...listFoes(run, 'guard')]) {
      await fight(run, foe, BattleOutcome.Won, now);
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

async function readItem(item: Items): Promise<number> {
  const rows = await sql`
    select count from bag_items where player = ${player.uid} and item = ${item}
  `;

  return rows.length === 0 ? 0 : Number(rows[0].count);
}

/** The catches of the side the server staged against the player, as stored */
async function readFoeSide(battle: string): Promise<Record<string, unknown>[]> {
  const rows = await sql`
    select ts.catches from battle_teams bt
    join team_snapshots ts on ts.id = bt.snapshot_id
    where bt.battle_id = ${battle} and bt.player is null
  `;
  const catches: Record<string, unknown>[] = [];

  for (const row of rows) {
    catches.push(...asRecordArray(row.catches));
  }
  return catches;
}

/** Whether a window has a legend for the gate, which the lock needs */
function hasLegend(key: string): boolean {
  return rollKeyLegend(key, 0) != null;
}

beforeAll(async () => {
  registerData();
  await clearAll();
  player = await actor('lair-player');

  // A real lair gate in the server's own world, whose lair can host a legendary
  for (const found of findLairGates(getWorld(), 12, 30)) {
    if (hasLegend(found.ref.key)) {
      gate = { kind: found.ref.kind, key: found.ref.key, cell: found.ref.cell };
      lairCell = found.lair;
      chunkAt = [found.chunk.x, found.chunk.y];
      lairChunk = found.chunk;
      return;
    }
  }
  throw new Error('no lair gate near the origin');
}, 120_000);

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from encounters`;
  await sql`delete from fled_encounters`;
  await sql`delete from bag_items`;
  await sql`delete from pokedex_entries`;
  await sql`delete from battles where id = 'la-raid-battle'`;
  await sql`delete from raids`;
  await sql`delete from caught where id like 'la-%'`;
  await plant('la-a', player.uid);
  await plant('la-b', player.uid);
});

describe('the lair gate', () => {
  it('opens on floor 1 for anyone and shows open', async () => {
    expect(gate.kind).toBe(DungeonKind.Lair);

    const run = await open();

    expect(run.floor).toBe(0);
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([]);
  });
});

describe('the legendary at the end', () => {
  it('is fielded at the ceiling, perfect, with the guardian ability and not Boss', async () => {
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');

    expect(legend.label).toBe(LAIR_LEGEND_LABEL);

    const started = await startDungeonFight(player.uid, top.id, legend.id, [], NOW);

    if (!isFightStart(started)) {
      throw new Error(`expected a battle, got ${JSON.stringify(started)}`);
    }

    const [boss] = await readFoeSide(started.battle);
    const abilities = asNumberArray(boss.abilities);
    const ivs = unpackIVs(asNumber(boss.ivs));

    expect(boss.level).toBe(MAX_LEVEL);
    expect(abilities).toContain(Abilities.Guardian);
    expect(abilities).not.toContain(Abilities.Boss);
    for (const stat of STAT_ORDER) {
      expect(ivs[stat]).toBe(MAX_IV);
    }
    expect(boss.species).toBe(rollKeyLegend(gate.key, top.ref.windowAt)?.species);
  });

  it('cannot be fled: walking out of its fight fails the run', async () => {
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');
    const started = await startDungeonFight(player.uid, top.id, legend.id, [], NOW);

    if (!isFightStart(started)) {
      throw new Error('expected a battle');
    }

    const result = await settleDungeonFight(player.uid, top.id, legend.id, started.battle, NOW);

    expect(result.won).toBe(false);
    expect(result.run.status).toBe('failed');
  });

  it('leaves a catch with three perfect stats, once per window, that never bolts', async () => {
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');

    await fight(top, legend, BattleOutcome.Won);

    const cleared = await clearDungeonRunAndReward(player.uid, top.id, NOW);

    if (cleared === 'refused') {
      throw new Error('the clear was refused');
    }

    const encounter = cleared.prize?.encounter;

    expect(encounter).toBeDefined();
    expect(encounter?.type).toBe(EncounterType.LegendaryRaid);
    expect(encounter?.level).toBe(LEGENDARY_RAID_REWARD_LEVEL);
    expect(encounter?.species).toBe(rollKeyLegend(gate.key, top.ref.windowAt)?.species);

    const ivs = unpackIVs(encounter?.ivs ?? 0);
    let perfect = 0;

    for (const stat of STAT_ORDER) {
      perfect += ivs[stat] === MAX_IV ? 1 : 0;
    }
    expect(perfect).toBeGreaterThanOrEqual(3);

    // A clear asked again names the same pokemon, and stages no second
    const again = await clearDungeonRunAndReward(player.uid, top.id, NOW);

    expect(again === 'refused' ? null : again.prize?.encounter?.spawn).toBe(encounter?.spawn);

    const rows = await sql`select count(*)::int as n from encounters where player = ${player.uid}`;

    expect(rows[0].n).toBe(1);

    // The gate stays shut for the window
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([
      [gate.key, 'cleared'],
    ]);
    expect(await openDungeonRun(player.uid, gate, ['la-a'], null, NOW)).toBe('cleared');
  });

  it('is not named again once it has been caught or has run', async () => {
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');

    await fight(top, legend, BattleOutcome.Won);

    const cleared = await clearDungeonRunAndReward(player.uid, top.id, NOW);
    const encounter = cleared === 'refused' ? undefined : cleared.prize?.encounter;

    if (encounter == null) {
      throw new Error('expected a catch');
    }
    // Caught or let go, the pokemon is retired and no clear names it again
    await retireEncounter(player.uid, encounter);

    const again = await clearDungeonRunAndReward(player.uid, top.id, NOW);

    expect(again === 'refused' ? 'refused' : again.prize?.encounter).toBeUndefined();
  });

  it('leaves the lair’s raid alone: it is a lobby of its own', async () => {
    const before = await peekRaid(
      player.uid,
      chunkAt[0],
      chunkAt[1],
      lairCell,
      RaidKind.Legendary,
      NOW,
      0,
    );
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');

    await fight(top, legend, BattleOutcome.Won);
    await clearDungeonRunAndReward(player.uid, top.id, NOW);

    const after = await peekRaid(
      player.uid,
      chunkAt[0],
      chunkAt[1],
      lairCell,
      RaidKind.Legendary,
      NOW,
      0,
    );

    expect(after?.action).toBe(before?.action);
    expect(after?.species).toBe(before?.species);
  });
});

describe('the dex note', () => {
  async function readSeen(species: number): Promise<number> {
    const rows = await sql`
      select seen, seen_shiny from pokedex_entries where player = ${player.uid} and species = ${species}
    `;

    return rows.length === 0 ? 0 : Number(rows[0].seen) + Number(rows[0].seen_shiny);
  }

  async function winLair(): Promise<DungeonRunRecord> {
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');

    await fight(top, legend, BattleOutcome.Won);
    return top;
  }

  it('is written once after a clear, and a clear asked again does not double it', async () => {
    const top = await winLair();
    const species = rollKeyLegend(gate.key, top.ref.windowAt)?.species ?? 0;

    // The fight already counted the legendary as an opponent seen
    const before = await readSeen(species);

    await clearDungeonRunAndReward(player.uid, top.id, NOW);
    expect(await readSeen(species)).toBe(before + 1);
    await clearDungeonRunAndReward(player.uid, top.id, NOW);
    await clearDungeonRunAndReward(player.uid, top.id, NOW);
    expect(await readSeen(species)).toBe(before + 1);
  });

  it('leaves a clear standing when the follow-up fails, and is written by the clear asked again', async () => {
    loadDungeonKinds();

    const spec = findDungeonKindSpec(DungeonKind.Lair);
    const real = spec?.afterCleared;

    if (spec == null || real == null) {
      throw new Error('the lair registers no follow-up');
    }

    const top = await winLair();
    const species = rollKeyLegend(gate.key, top.ref.windowAt)?.species ?? 0;

    const before = await readSeen(species);

    spec.afterCleared = async () => {
      await Promise.resolve();
      throw new Error('the dex is down');
    };

    try {
      const cleared = await clearDungeonRunAndReward(player.uid, top.id, NOW);

      expect(cleared).not.toBe('refused');
      expect(cleared === 'refused' ? null : cleared.prize?.encounter).toBeDefined();
    } finally {
      spec.afterCleared = real;
    }
    expect(await readSeen(species)).toBe(before);

    await clearDungeonRunAndReward(player.uid, top.id, NOW);
    expect(await readSeen(species)).toBe(before + 1);
  });
});

describe('the lair and its raid', () => {
  it('both pay out in one window: the raid’s prize and the lair’s catch are separate', async () => {
    // The raid beside the gate, won by this player
    const at = toLocalTime(NOW, asOffset(0));
    const snapshot = new ChunkSnapshot(lairChunk, at);
    const roll = snapshot.getLegendaryLairs().get(lairCell);

    if (roll == null) {
      throw new Error('the lair stages no raid in this window');
    }

    const lobby = raidId(lairChunk, snapshot.raidTimestamp, lairCell, RaidKind.Legendary, 0);
    const battle = 'la-raid-battle';

    await tx(async (transaction) => {
      await writeRaid(transaction, lobby, {
        kind: RaidKind.Legendary,
        lair: roll.lair,
        species: roll.species,
        traitValue: roll.traitValue,
        host: player.uid,
        teams: [],
        battle: null,
        timestamp: snapshot.raidTimestamp,
        offset: asOffset(0),
        chunk: { seed: lairChunk.seed, x: lairChunk.x, y: lairChunk.y },
        biome: snapshot.biomeAt(lairCell),
        cell: lairCell,
        cleared: false,
      });
    });
    await sql`
      insert into battles (id, raid_id, species, outcome, started_at, limits)
      values (${battle}, ${lobby}, ${roll.species}, ${BattleOutcome.Won}, ${NOW}, 0)
    `;
    await sql`
      insert into team_snapshots (id, player, alliance, catches)
      values (${`${battle}-team`}, ${player.uid}, 1, '[]'::jsonb)
    `;
    await sql`
      insert into battle_teams (battle_id, position, snapshot_id, player)
      values (${battle}, 1, ${`${battle}-team`}, ${player.uid})
    `;
    await sql`update raids set battle_id = ${battle} where id = ${lobby}`;

    const raidPrize = await claimRaidReward(player.uid, lobby);

    expect(raidPrize?.encounter).not.toBeNull();

    // And the lair's own run, cleared in the same window
    const top = await climbToLegend(await open());
    const [legend] = listFoes(top, 'boss');

    await fight(top, legend, BattleOutcome.Won);

    const cleared = await clearDungeonRunAndReward(player.uid, top.id, NOW);
    const catchPrize = cleared === 'refused' ? undefined : cleared.prize?.encounter;

    expect(catchPrize).toBeDefined();
    expect(catchPrize?.spawn).not.toBe(raidPrize?.encounter?.spawn);

    const rows = await sql`select count(*)::int as n from encounters where player = ${player.uid}`;

    expect(rows[0].n).toBe(2);
  });
});

describe('what the hordes pay and leave', () => {
  it('pays each horde once per window, and again for nothing after a failed run', async () => {
    const run = await open();
    const [first] = listFoes(run, 'horde');
    const before = await readGold();
    const paid = await fight(run, first, BattleOutcome.Won);

    expect(paid.gold).toBeGreaterThanOrEqual(10000);
    expect(paid.gold).toBeLessThanOrEqual(25000);
    expect(await readGold()).toBe(before + paid.gold);

    // Lose the next fight, start again, and the same horde pays nothing more
    const [, second] = listFoes(run, 'horde');

    await fight(run, second, BattleOutcome.Lost);

    const fresh = await open();
    const [again] = listFoes(fresh, 'horde');

    expect((await fight(fresh, again, BattleOutcome.Won)).gold).toBe(0);
  });

  it('leaves each floor’s items once: Heart Scales on the first floor, from the first horde beaten', async () => {
    const run = await open();
    const [first, second] = listFoes(run, 'horde');
    const one = await fight(run, first, BattleOutcome.Won);

    expect(one.items).toEqual([{ item: Items.HeartScale, amount: 2 }]);
    expect(await readItem(Items.HeartScale)).toBe(2);

    const two = await fight(run, second, BattleOutcome.Won);

    expect(two.items).toEqual([]);
    expect(await readItem(Items.HeartScale)).toBe(2);
  });

  it('keeps the window it opened in when the clock turns mid-run', async () => {
    const turning = getSharedWindow(NOW) + DUNGEON_WINDOW - 1000;
    const run = await open(turning);
    const [first] = listFoes(run, 'horde');

    await fight(run, first, BattleOutcome.Won, turning + 5000);

    const rows = await sql`
      select window_at from dungeon_paid where player = ${player.uid} limit 1
    `;

    expect(Number(rows[0].window_at)).toBe(run.ref.windowAt);
  });
});
