import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import { Items } from '../../src/data/ids/items';
import { Species } from '../../src/data/ids/species';
import { PARTNERS, TrailPartner, countTrailFloors } from '../../src/data/overworld/dungeon-trail';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  DUNGEON_WINDOW,
  type DungeonClearAnswer,
  type DungeonGate,
  type DungeonRunRecord,
  isFightStart,
} from '../../src/model/dungeon-record';
import { readRefusal } from '../../src/model/refusal';
import getWorld from '../../src/overworld/current';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { hasTrailGift } from '../../src/server/dungeon-trail';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { finishBattle } from '../../src/server/raids';
import { type TrailGate, findPartnerGates } from '../overworld/dungeon/trail/gates';

/**
 * The Companion Trail against the real tables: the trainer pair and the
 * partner fielded in each fight, the heal after every second win on a
 * floor, the gift on the first clear of each partner and the gold after
 * it, and a failed run that refights for nothing. Fights are stamped
 * through `finishBattle`, as the browser's report does.
 */

let player: Actor;
let mira: DungeonGate;
let miraAgain: DungeonGate;
let riley: DungeonGate;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();
const PARTY = ['tr-a', 'tr-b'];

/** The party's strongest, and a level 1 filler beside it */
const TOP = 34;

async function plant(id: string, level: number): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, player.uid), level, health: 3 })}`;
}

function toGate(gate: TrailGate): DungeonGate {
  return { kind: gate.ref.kind, key: gate.ref.key, cell: gate.ref.cell };
}

async function open(
  gate: DungeonGate,
  partner: TrailPartner,
  now = NOW,
): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(player.uid, gate, PARTY, partner, now);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** The foes of a tier on the run's floor */
function listFoes(run: DungeonRunRecord, tier: FloorFoe['tier']): FloorFoe[] {
  const foes: FloorFoe[] = [];

  for (const foe of getRunFloor(run).foes) {
    if (foe.tier === tier) {
      foes.push(foe);
    }
  }
  if (foes.length === 0) {
    throw new Error(`no ${tier} on floor ${run.floor}`);
  }
  return foes;
}

/** Start a fight, stamp how it went, and settle it. Answers the battle and the gold it paid */
async function fight(
  run: DungeonRunRecord,
  foe: FloorFoe,
  outcome: BattleOutcome,
  now = NOW,
): Promise<{ battle: string; gold: number; healed: boolean }> {
  const started = await startDungeonFight(player.uid, run.id, foe.id, [], now);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(player.uid, started.battle, outcome);

  const result = await settleDungeonFight(player.uid, run.id, foe.id, started.battle, now);

  return { battle: started.battle, gold: result.gold, healed: result.healed === true };
}

/** Walk a trail to its last trainer and beat them. Answers the run and what the fights paid */
async function reachEnd(
  gate: DungeonGate,
  partner: TrailPartner,
  now = NOW,
): Promise<{ run: DungeonRunRecord; fights: number }> {
  let run = await open(gate, partner, now);
  const floors = countTrailFloors(run.seedKey);
  let fights = 0;

  while (run.floor < floors - 1) {
    fights += (await fight(run, listFoes(run, 'guard')[0], BattleOutcome.Won, now)).gold;

    const climbed = await advanceDungeonRun(player.uid, run.id, now);

    if (climbed === 'refused') {
      throw new Error(`the climb from floor ${run.floor} was refused`);
    }
    run = climbed;
  }
  fights += (await fight(run, listFoes(run, 'boss')[0], BattleOutcome.Won, now)).gold;
  return { run, fights };
}

/** Walk a whole trail and clear it. Answers the clear and what the fights paid */
async function clearTrail(
  gate: DungeonGate,
  partner: TrailPartner,
  now = NOW,
): Promise<{ cleared: DungeonClearAnswer; fights: number }> {
  const { run, fights } = await reachEnd(gate, partner, now);
  const cleared = await clearDungeonRunAndReward(player.uid, run.id, now);

  if (cleared === 'refused') {
    throw new Error('the clear was refused');
  }
  return { cleared, fights };
}

async function readItem(item: Items): Promise<number> {
  const rows = await sql`
    select count from bag_items where player = ${player.uid} and item = ${item}
  `;

  return rows.length === 0 ? 0 : Number(rows[0].count);
}

async function readGold(): Promise<number> {
  const rows = await sql`select gold from profiles where id = ${player.uid}`;

  return Number(rows[0].gold);
}

async function readEggs(): Promise<number[]> {
  const rows = await sql`select species from caught where owner = ${player.uid} and egg = true`;
  const eggs: number[] = [];

  for (const row of rows) {
    eggs.push(Number(row.species));
  }
  return eggs;
}

async function readHealth(id: string): Promise<{ health: number; maxHealth: number }> {
  const rows = await sql`select health, max_health from caught where id = ${id}`;

  return { health: Number(rows[0].health), maxHealth: Number(rows[0].max_health) };
}

async function readStatus(run: DungeonRunRecord): Promise<string> {
  const rows = await sql`select status from dungeon_runs where id = ${run.id}`;

  return String(rows[0].status);
}

/** A staged team's catches, only the species and level of each */
function readCatches(stored: unknown): { species: number; level: number }[] {
  const catches: { species: number; level: number }[] = [];

  for (const one of Array.isArray(stored) ? (stored as unknown[]) : []) {
    if (typeof one === 'object' && one != null && 'species' in one && 'level' in one) {
      catches.push({ species: Number(one.species), level: Number(one.level) });
    }
  }
  return catches;
}

/** Every team staged for a battle, with its alliance, owner and party */
async function readTeams(battle: string): Promise<
  {
    alliance: number;
    player: string | null;
    catches: { species: number; level: number }[];
  }[]
> {
  const rows = await sql`
    select ts.alliance, ts.player, ts.catches from battle_teams bt
    join team_snapshots ts on ts.id = bt.snapshot_id
    where bt.battle_id = ${battle} order by bt.position
  `;
  const teams = [];

  for (const row of rows) {
    teams.push({
      alliance: Number(row.alliance),
      player: row.player == null ? null : String(row.player),
      catches: readCatches(row.catches),
    });
  }
  return teams;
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
  player = await actor('trail-player');

  // Real trail gates in the server's own world: two of Mira's, and Riley's for the egg
  const miras = findPartnerGates(getWorld(), TrailPartner.Mira, 2);
  const rileys = findPartnerGates(getWorld(), TrailPartner.Riley, 1);

  if (miras.length < 2 || rileys.length < 1) {
    throw new Error('not enough Mira or Riley trail gates near the origin');
  }
  mira = toGate(miras[0]);
  miraAgain = toGate(miras[1]);
  riley = toGate(rileys[0]);
}, 120_000);

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from bag_items where player = ${player.uid}`;
  await sql`delete from caught where owner = ${player.uid}`;
  await sql`update profiles set gold = 0 where id = ${player.uid}`;
  await plant('tr-a', 1);
  await plant('tr-b', TOP);
});

describe('opening a trail', () => {
  it('opens only with the partner who stands at the gate', async () => {
    expect(await readThrown(openDungeonRun(player.uid, mira, PARTY, TrailPartner.Buck, NOW))).toBe(
      'invalid',
    );
    expect(await readThrown(openDungeonRun(player.uid, mira, PARTY, null, NOW))).toBe('invalid');
    expect((await open(mira, TrailPartner.Mira)).partner).toBe(TrailPartner.Mira);
  });
});

describe('a trail fight', () => {
  it('fields a trainer pair against the party and the partner, named on the battle row', async () => {
    const run = await open(mira, TrailPartner.Mira);
    const { battle } = await fight(run, listFoes(run, 'room')[0], BattleOutcome.Won);
    const teams = await readTeams(battle);
    const mine = teams.filter((team) => team.player === player.uid);
    const ally = teams.filter((team) => team.player == null && team.alliance === mine[0].alliance);
    const foes = teams.filter((team) => team.alliance !== mine[0].alliance);

    expect(teams).toHaveLength(4);
    expect(mine).toHaveLength(1);
    expect(ally).toHaveLength(1);
    expect(ally[0].catches.map((one) => one.species)).toEqual([
      PARTNERS[TrailPartner.Mira].species,
    ]);
    expect(ally[0].catches[0].level).toBe(TOP);
    // Two trainers, a team each, on the foe's side
    expect(foes).toHaveLength(2);
    expect(new Set(foes.map((team) => team.alliance)).size).toBe(1);

    const [row] = await sql`select opponent from battles where id = ${battle}`;

    expect(String(row.opponent)).toContain(' & ');
  });

  it('stages the foes from the party’s strongest, whatever its filler', async () => {
    const run = await open(mira, TrailPartner.Mira);
    const { battle } = await fight(run, listFoes(run, 'guard')[0], BattleOutcome.Won);
    const teams = await readTeams(battle);
    const levels: number[] = [];
    const partnerSpecies: number = PARTNERS[TrailPartner.Mira].species;

    for (const team of teams) {
      if (team.player == null && team.catches[0].species !== partnerSpecies) {
        levels.push(...team.catches.map((one) => one.level));
      }
    }
    expect(levels.length).toBeGreaterThan(0);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(TOP - 5);
      expect(level).toBeLessThanOrEqual(TOP);
    }
  });

  it('heals the party after the second win of the run, fainted ones included', async () => {
    const run = await open(mira, TrailPartner.Mira);
    const [one, two] = listFoes(run, 'room');

    await fight(run, one, BattleOutcome.Won);
    expect((await readHealth('tr-a')).health).toBe(3);
    await sql`update caught set health = 0 where id = 'tr-a'`;
    await sql`update caught set statuses = 1 where id = 'tr-b'`;

    await fight(run, two, BattleOutcome.Won);
    for (const id of PARTY) {
      const { health, maxHealth } = await readHealth(id);

      expect(health).toBeGreaterThan(3);
      expect(health).toBe(maxHealth);
    }
    const [statused] = await sql`select statuses from caught where id = 'tr-b'`;

    expect(Number(statused.statuses)).toBe(0);
  });

  it('heals after every second win of the run, across a climb', async () => {
    const run = await open(mira, TrailPartner.Mira);
    const [one, two] = listFoes(run, 'room');

    // Wins one and two on the first floor heal; win three is the guard's
    expect((await fight(run, one, BattleOutcome.Won)).healed).toBe(false);
    expect((await fight(run, two, BattleOutcome.Won)).healed).toBe(true);
    expect((await fight(run, listFoes(run, 'guard')[0], BattleOutcome.Won)).healed).toBe(false);
    await sql`update caught set health = 0 where id = 'tr-a'`;

    const climbed = await advanceDungeonRun(player.uid, run.id, NOW);

    if (climbed === 'refused') {
      throw new Error('the climb was refused');
    }

    // Win four is the first on the new floor, and it heals
    const fourth = listFoes(climbed, 'room')[0];

    expect((await fight(climbed, fourth, BattleOutcome.Won)).healed).toBe(true);

    const { health, maxHealth } = await readHealth('tr-a');

    expect(health).toBe(maxHealth);
  });

  it('says the heal of a win settled by the next start, after a reload', async () => {
    const run = await open(mira, TrailPartner.Mira);
    const [one, two] = listFoes(run, 'room');

    await fight(run, one, BattleOutcome.Won);

    // The second win is stamped but its settle never lands
    const unsettled = await startDungeonFight(player.uid, run.id, two.id, [], NOW);

    if (!isFightStart(unsettled)) {
      throw new Error(`expected a battle, got ${JSON.stringify(unsettled)}`);
    }
    await finishBattle(player.uid, unsettled.battle, BattleOutcome.Won);

    // Asked for that foe again, the start settles it and says the heal
    expect(await startDungeonFight(player.uid, run.id, two.id, [], NOW)).toBe('beaten-healed');

    const { health, maxHealth } = await readHealth('tr-a');

    expect(health).toBe(maxHealth);
  });

  it('counts only this run’s wins toward the heal after a failed run', async () => {
    const first = await open(mira, TrailPartner.Mira);
    const [room, other] = listFoes(first, 'room');

    await fight(first, room, BattleOutcome.Won);
    await fight(first, other, BattleOutcome.Lost);
    expect(await readStatus(first)).toBe('failed');

    // One win in this run, two over both: no heal yet
    const second = await open(mira, TrailPartner.Mira);

    await fight(second, room, BattleOutcome.Won);
    expect((await readHealth('tr-a')).health).toBe(3);
  });

  it('refights a failed trail for no repeat pay', async () => {
    const first = await open(mira, TrailPartner.Mira);
    const [room, other] = listFoes(first, 'room');
    const paid = (await fight(first, room, BattleOutcome.Won)).gold;

    expect(paid).toBeGreaterThanOrEqual(2500);
    expect(paid).toBeLessThanOrEqual(7500);
    await fight(first, other, BattleOutcome.Lost);
    expect(await readStatus(first)).toBe('failed');

    const second = await open(mira, TrailPartner.Mira);

    expect((await fight(second, room, BattleOutcome.Won)).gold).toBe(0);
    expect(await readGold()).toBe(paid);
  });
});

describe('the end of the trail', () => {
  it('pays the gift once per account and partner, and gold on later clears', async () => {
    // The first clear pays the gift, names it, and pays no gold beyond the fights'
    expect(await hasTrailGift(player.uid, mira.key)).toBe(false);

    const first = await clearTrail(mira, TrailPartner.Mira);

    expect(first.cleared.prize).toEqual({ gold: 0, gift: { item: Items.TwistedSpoon } });
    expect(await readItem(Items.TwistedSpoon)).toBe(1);
    expect(await readGold()).toBe(first.fights);
    expect(await hasTrailGift(player.uid, mira.key)).toBe(true);

    // A clear asked again, as after a lost answer, pays nothing more and names the same gift
    const again = await clearDungeonRunAndReward(player.uid, first.cleared.id, NOW);

    expect(again !== 'refused' && again.prize).toEqual({
      gold: 0,
      gift: { item: Items.TwistedSpoon },
    });
    expect(await readItem(Items.TwistedSpoon)).toBe(1);
    expect(await readGold()).toBe(first.fights);

    // A later window: no second spoon, and the clear pays a little gold of its own
    const before = await readGold();
    const later = await clearTrail(mira, TrailPartner.Mira, NOW + DUNGEON_WINDOW);
    const clearPay = (await readGold()) - before - later.fights;

    expect(await readItem(Items.TwistedSpoon)).toBe(1);
    expect(later.cleared.prize?.gift).toBeUndefined();
    expect(later.cleared.prize?.gold).toBe(clearPay);

    // A later clear asked again names no gift: it was another run's
    const laterAgain = await clearDungeonRunAndReward(player.uid, later.cleared.id, NOW);

    expect(laterAgain !== 'refused' && laterAgain.prize).toBeFalsy();
    expect(clearPay).toBeGreaterThanOrEqual(2500);
    expect(clearPay).toBeLessThanOrEqual(7500);
  });

  it('pays no second gift at another gate of the same partner', async () => {
    await clearTrail(mira, TrailPartner.Mira);

    const other = await clearTrail(miraAgain, TrailPartner.Mira);

    expect(await readItem(Items.TwistedSpoon)).toBe(1);
    expect(other.cleared.prize?.gift).toBeUndefined();
    expect(other.cleared.prize?.gold).toBeGreaterThanOrEqual(2500);
  });

  it('pays once for two clears racing', async () => {
    const { run } = await reachEnd(mira, TrailPartner.Mira);
    const answers = await Promise.all([
      clearDungeonRunAndReward(player.uid, run.id, NOW),
      clearDungeonRunAndReward(player.uid, run.id, NOW),
    ]);
    // Both answers name the one gift this run paid, and the bag holds one
    for (const answer of answers) {
      expect(answer).not.toBe('refused');
      expect(answer !== 'refused' && answer.prize?.gift).toEqual({ item: Items.TwistedSpoon });
    }
    expect(await readItem(Items.TwistedSpoon)).toBe(1);
  });

  it('lays Riley’s Riolu egg in the nursery once, never again', async () => {
    const first = await clearTrail(riley, TrailPartner.Riley);

    expect(first.cleared.prize?.gift).toEqual({ egg: Species.Riolu });
    expect(await readEggs()).toEqual([Species.Riolu]);

    // Asked again, and cleared again in a later window: still one egg
    await clearDungeonRunAndReward(player.uid, first.cleared.id, NOW);
    await clearTrail(riley, TrailPartner.Riley, NOW + DUNGEON_WINDOW);
    expect(await readEggs()).toEqual([Species.Riolu]);
  });
});
