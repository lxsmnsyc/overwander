import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import registerData from '../../src/data';
import BattleOutcome from '../../src/model/battle-outcome';
import { BRAIN_FLOOR } from '../../src/data/overworld/dungeon-frontier';
import {
  ARCADE_PANEL_WEATHER,
  ArcadePanel,
  FRONTIER_BRAIN_GOLD_PARTIES,
  FRONTIER_BRAIN_NAMES,
  FRONTIER_BRAIN_PARTIES,
  FRONTIER_BRAIN_RULES,
  FRONTIER_BRAIN_SYMBOLS,
  FRONTIER_BRAIN_TITLES,
  type FrontierBrain,
  FrontierRule,
  PIKE_CURTAIN_STATUSES,
  PikeCurtain,
  pickArcadePanel,
  pickPikeCurtain,
} from '../../src/data/overworld/experts';
import type { Species } from '../../src/data/ids/species';
import { packStatuses } from '../../src/data/ids/status';
import Weather from '../../src/data/overworld/weather';
import AleaRNG from '../../src/core/alea';
import { type CatchSnapshot, asCatchSnapshot } from '../../src/model/catch-snapshot';
import { getMaxHealth } from '../../src/model/health';
import {
  DUNGEON_WINDOW,
  type DungeonGate,
  type DungeonRunRecord,
  isFightStart,
} from '../../src/model/dungeon-record';
import { readRefusal } from '../../src/model/refusal';
import getWorld from '../../src/overworld/current';
import findKeyBrain from '../../src/overworld/dungeon/brains';
import { getFightPayKey } from '../../src/overworld/dungeon/fights';
import type { FloorFoe } from '../../src/overworld/dungeon/floor';
import { counterParty, rentalOffer } from '../../src/overworld/stop';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { readDungeonGates } from '../../src/server/dungeon-gates';
import { advanceDungeonRun, getRunFloor, openDungeonRun } from '../../src/server/dungeons';
import { finishBattle } from '../../src/server/raids';
import { findFrontierHouses } from '../overworld/dungeon/frontier/houses';

/**
 * The Battle Frontier against the real tables: the crown gate, the
 * climb of seven floors to the Brain, the silver symbol on the first
 * clear and the gold one with the second three on the next, a lost
 * floor, what each win pays and how often, and the house rules every
 * fight is staged under. Fights are stamped through `finishBattle`, as
 * the browser's report does.
 */

let player: Actor;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();

/** The first house of each rule near the origin */
const GATES = new Map<FrontierRule, { gate: DungeonGate; brain: FrontierBrain }>();

async function plant(id: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, player.uid), level: 100, health: 400 })}`;
}

async function grantAward(award: number): Promise<void> {
  await sql`
    insert into awards (player, award, earned_at, wins) values (${player.uid}, ${award}, ${NOW}, 1)
    on conflict do nothing
  `;
}

/** The house of a rule, which every case here finds near the origin */
function readHouse(rule: FrontierRule): { gate: DungeonGate; brain: FrontierBrain } {
  const house = GATES.get(rule);

  if (house == null) {
    throw new Error(`no house of rule ${rule} near the origin`);
  }
  return house;
}

async function open(
  rule: FrontierRule,
  now = NOW,
  party = ['fr-a', 'fr-b'],
): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(player.uid, readHouse(rule).gate, party, null, now);

  if (typeof run === 'string') {
    throw new Error(`expected a run, got ${run}`);
  }
  return run;
}

/** The one foe on the run's floor */
function findFoe(run: DungeonRunRecord): FloorFoe {
  const foe = getRunFloor(run).foes.at(0);

  if (foe == null) {
    throw new Error(`nobody on floor ${run.floor}`);
  }
  return foe;
}

/** Start a fight, stamp how it went, and settle it. Answers the gold it paid */
async function fight(
  run: DungeonRunRecord,
  outcome: BattleOutcome,
  now = NOW,
  rented: number[] = [],
): Promise<{ gold: number; battle: string }> {
  const foe = findFoe(run);
  const started = await startDungeonFight(player.uid, run.id, foe.id, rented, now);

  if (!isFightStart(started)) {
    throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
  }
  await finishBattle(player.uid, started.battle, outcome);

  const result = await settleDungeonFight(player.uid, run.id, foe.id, started.battle, now);

  return { gold: result.gold, battle: started.battle };
}

/** Beat each floor's Factory trainer and climb, to the Brain's floor */
async function climbToBrain(start: DungeonRunRecord, now = NOW): Promise<DungeonRunRecord> {
  let run = start;

  while (run.floor < BRAIN_FLOOR) {
    await fight(run, BattleOutcome.Won, now);

    const climbed = await advanceDungeonRun(player.uid, run.id, now);

    if (climbed === 'refused') {
      throw new Error(`the climb from floor ${run.floor} was refused`);
    }
    run = climbed;
  }
  return run;
}

/** Climb, beat the Brain and clear. Answers the Brain's purse and battle */
async function clearHouse(rule: FrontierRule, now = NOW): Promise<{ gold: number; battle: string }> {
  const top = await climbToBrain(await open(rule, now), now);
  const won = await fight(top, BattleOutcome.Won, now);

  expect(await clearDungeonRunAndReward(player.uid, top.id, now)).not.toBe('refused');
  return won;
}

async function readWins(award: number): Promise<number | null> {
  const rows = await sql`
    select wins from awards where player = ${player.uid} and award = ${award}
  `;

  return rows.length === 0 ? null : Number(rows[0].wins);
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

/** The pokemon on one side of a battle as they were frozen: the house at 0, the player at 1 */
async function readCatches(battle: string, position: number): Promise<CatchSnapshot[]> {
  const rows = await sql`
    select s.catches from battle_teams bt join team_snapshots s on s.id = bt.snapshot_id
    where bt.battle_id = ${battle} and bt.position = ${position}
  `;
  const catches: unknown = rows[0].catches;
  const list: unknown[] = Array.isArray(catches) ? catches : [];
  const side: CatchSnapshot[] = [];

  for (const value of list) {
    side.push(asCatchSnapshot(value));
  }
  return side;
}

/** The species on one side of a battle */
async function readSide(battle: string, position: number): Promise<Species[]> {
  const species: Species[] = [];

  for (const one of await readCatches(battle, position)) {
    species.push(one.species);
  }
  return species;
}

/** Whether a side carries what a curtain or a panel left: its status, or whole health for the kind room */
function isMarked(side: CatchSnapshot[], room: PikeCurtain): boolean {
  const status = PIKE_CURTAIN_STATUSES[room];

  for (const one of side) {
    const marked =
      status == null
        ? one.health === getMaxHealth(one) && one.statuses === 0
        : (one.statuses & packStatuses([status])) !== 0;

    if (!marked) {
      return false;
    }
  }
  return side.length > 0;
}

async function readRules(battle: string): Promise<number> {
  const rows = await sql`select rules from battles where id = ${battle}`;

  return Number(rows[0].rules);
}

/** A fresh start for a case that opens a second house: no runs, the party free */
async function freeParty(): Promise<void> {
  await sql`delete from dungeon_runs`;
  await sql`update caught set dungeon_run = null where id like 'fr-%'`;
}

beforeAll(async () => {
  registerData();
  await clearAll();
  player = await actor('frontier-player');

  // Real houses in the server's own world, one per rule
  for (const { ref } of findFrontierHouses(getWorld(), 40)) {
    const brain = findKeyBrain(ref.key);

    if (brain != null && !GATES.has(FRONTIER_BRAIN_RULES[brain])) {
      GATES.set(FRONTIER_BRAIN_RULES[brain], {
        gate: { kind: ref.kind, key: ref.key, cell: ref.cell },
        brain,
      });
    }
  }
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
  await sql`delete from caught where id like 'fr-%'`;
  await plant('fr-a');
  await plant('fr-b');
  await plant('fr-c');
  await plant('fr-d');
});

describe('the crown gate', () => {
  it('stays shut, and shows locked, without the region’s Champion title', async () => {
    const { gate, brain } = readHouse(FrontierRule.None);

    expect(await openDungeonRun(player.uid, gate, ['fr-a'], null, NOW)).toBe('barred');
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([
      [gate.key, 'locked'],
    ]);

    await grantAward(FRONTIER_BRAIN_TITLES[brain]);

    const run = await open(FrontierRule.None);

    expect(run.floor).toBe(0);
    expect((await readDungeonGates(player.uid, [gate.key], NOW)).gates).toEqual([]);
  });

  it('takes three a side, and one at the Hall', async () => {
    for (const rule of [FrontierRule.None, FrontierRule.Singled]) {
      await grantAward(FRONTIER_BRAIN_TITLES[readHouse(rule).brain]);
    }

    const { gate } = readHouse(FrontierRule.None);
    const hall = readHouse(FrontierRule.Singled).gate;

    expect(
      await readThrown(
        openDungeonRun(player.uid, gate, ['fr-a', 'fr-b', 'fr-c', 'fr-d'], null, NOW),
      ),
    ).toBe('invalid');
    expect(await readThrown(openDungeonRun(player.uid, hall, ['fr-a', 'fr-b'], null, NOW))).toBe(
      'invalid',
    );
    expect(typeof (await open(FrontierRule.None, NOW, ['fr-a', 'fr-b', 'fr-c']))).toBe('object');
    await freeParty();
    expect(typeof (await open(FrontierRule.Singled, NOW, ['fr-a']))).toBe('object');
  });
});

describe('the climb', () => {
  beforeEach(async () => {
    for (const { brain } of GATES.values()) {
      await grantAward(FRONTIER_BRAIN_TITLES[brain]);
    }
  });

  it('pays silver on the first clear, then the gold party and the gold symbol', async () => {
    const { brain } = readHouse(FrontierRule.None);
    const [silver, gold] = FRONTIER_BRAIN_SYMBOLS[brain];
    const first = await clearHouse(FrontierRule.None);

    // The Brain's first three, by name, at the Gold table's purse
    expect(first.gold).toBeGreaterThanOrEqual(200000);
    expect(first.gold).toBeLessThanOrEqual(400000);
    expect(await readSide(first.battle, 0)).toEqual(FRONTIER_BRAIN_PARTIES[brain]);
    const [row] = await sql`select opponent from battles where id = ${first.battle}`;

    expect(String(row.opponent)).toBe(FRONTIER_BRAIN_NAMES[brain]);
    expect(await readWins(silver)).toBe(1);
    expect(await readWins(gold)).toBeNull();

    // The next window: the holder of silver meets the second three and takes gold
    const second = await clearHouse(FrontierRule.None, NOW + DUNGEON_WINDOW);

    expect(await readSide(second.battle, 0)).toEqual(FRONTIER_BRAIN_GOLD_PARTIES[brain]);
    expect(await readWins(silver)).toBe(1);
    expect(await readWins(gold)).toBe(1);
  });

  it('fails the run on a lost floor, and the next climb starts from floor 1', async () => {
    const run = await open(FrontierRule.None);
    const higher = await climbToBrain(run);

    await fight(higher, BattleOutcome.Lost);
    expect(await readStatus(run)).toBe('failed');
    expect(await readWins(FRONTIER_BRAIN_SYMBOLS[readHouse(FrontierRule.None).brain][0])).toBeNull();
    expect((await open(FrontierRule.None)).floor).toBe(0);
  });

  it('pays each guard, the Brain and the symbol once per window', async () => {
    const first = await open(FrontierRule.None);
    const paid = await fight(first, BattleOutcome.Won);

    expect(paid.gold).toBeGreaterThanOrEqual(25000);
    expect(paid.gold).toBeLessThanOrEqual(60000);

    const climbed = await advanceDungeonRun(player.uid, first.id, NOW);

    if (climbed === 'refused') {
      throw new Error('the climb was refused');
    }
    await fight(climbed, BattleOutcome.Lost);

    // The refought guard pays nothing in the same window
    expect((await fight(await open(FrontierRule.None), BattleOutcome.Won)).gold).toBe(0);

    // A clear asked again pays no second symbol, and the house is shut for the window
    await freeParty();
    await clearHouse(FrontierRule.None);

    const [cleared] = await sql`select id from dungeon_runs where status = 'cleared'`;
    const { gate, brain } = readHouse(FrontierRule.None);

    await clearDungeonRunAndReward(player.uid, String(cleared.id), NOW);
    expect(await readWins(FRONTIER_BRAIN_SYMBOLS[brain][0])).toBe(1);
    expect(await readWins(FRONTIER_BRAIN_SYMBOLS[brain][1])).toBeNull();
    expect(await openDungeonRun(player.uid, gate, ['fr-c'], null, NOW)).toBe('cleared');
  });
});

describe('the house rules', () => {
  it('walks the player through the Pike’s curtain, the same one after a lost run', async () => {
    const run = await open(FrontierRule.Curtained);
    const curtain = pickPikeCurtain(
      new AleaRNG(`${getFightPayKey(run, findFoe(run))}:curtain`).random(),
    );
    const lost = await fight(run, BattleOutcome.Lost);

    expect(isMarked(await readCatches(lost.battle, 1), curtain)).toBe(true);
    expect(await readStatus(run)).toBe('failed');

    // Reopened in the same window, the first floor's fight is behind the same curtain
    const again = await open(FrontierRule.Curtained);
    const { battle } = await fight(again, BattleOutcome.Won);

    expect(isMarked(await readCatches(battle, 1), curtain)).toBe(true);
  });

  it('spins the Arcade’s wheel onto both sides, and its sky onto the battle', async () => {
    let run = await open(FrontierRule.Rolled);
    const seen = new Set<ArcadePanel>();

    for (;;) {
      const panel = pickArcadePanel(
        new AleaRNG(`${getFightPayKey(run, findFoe(run))}:panel`).random(),
      );
      const { battle } = await fight(run, BattleOutcome.Won);
      const [row] = await sql`select weather from battles where id = ${battle}`;

      seen.add(panel);
      expect(Number(row.weather)).toBe(ARCADE_PANEL_WEATHER[panel] ?? Weather.Clear);
      for (const position of [0, 1]) {
        const side = await readCatches(battle, position);

        if (panel === ArcadePanel.Stripped) {
          for (const one of side) {
            expect(one.items).toEqual([]);
          }
        } else if (panel === ArcadePanel.Poisoned) {
          expect(isMarked(side, PikeCurtain.Poisoned)).toBe(true);
        } else if (panel === ArcadePanel.Mended) {
          expect(isMarked(side, PikeCurtain.Healed)).toBe(true);
        }
      }
      if (run.floor >= BRAIN_FLOOR) {
        break;
      }

      const climbed = await advanceDungeonRun(player.uid, run.id, NOW);

      if (climbed === 'refused') {
        throw new Error('the climb was refused');
      }
      run = climbed;
    }
    // The climb met a panel that changes the parties, not only the sky
    let changed = false;

    for (const panel of seen) {
      if (ARCADE_PANEL_WEATHER[panel] == null) {
        changed = true;
      }
    }
    expect(changed).toBe(true);
  });

  beforeEach(async () => {
    for (const { brain } of GATES.values()) {
      await grantAward(FRONTIER_BRAIN_TITLES[brain]);
    }
  });

  it('stores the rule on every fight of the run', async () => {
    for (const rule of [FrontierRule.Bare, FrontierRule.Timed, FrontierRule.Natured]) {
      await freeParty();

      const run = await open(rule);
      const { battle } = await fight(run, BattleOutcome.Won);

      expect(await readRules(battle)).toBe(rule);

      const climbed = await advanceDungeonRun(player.uid, run.id, NOW);

      if (climbed === 'refused') {
        throw new Error('the climb was refused');
      }
      expect(await readRules((await fight(climbed, BattleOutcome.Won)).battle)).toBe(rule);
    }
  });

  it('lends the Factory’s three off the fight’s table and takes nothing else', async () => {
    const run = await open(FrontierRule.Rented);
    const foe = findFoe(run);

    expect(await startDungeonFight(player.uid, run.id, foe.id, [], NOW)).toBe('refused');

    const offer = rentalOffer(getFightPayKey(run, foe));
    const { battle } = await fight(run, BattleOutcome.Won, NOW, [0, 2, 4]);

    expect(await readSide(battle, 1)).toEqual([offer[0][0], offer[2][0], offer[4][0]]);
  });

  it('answers what the player brings at the Dome', async () => {
    const run = await open(FrontierRule.Countered);
    const foe = findFoe(run);
    const { battle } = await fight(run, BattleOutcome.Won);
    const brought = await readSide(battle, 1);
    const answer: Species[] = [];

    for (const [species] of counterParty(getFightPayKey(run, foe), brought)) {
      answer.push(species);
    }
    expect(await readSide(battle, 0)).toEqual(answer);
  });
});
