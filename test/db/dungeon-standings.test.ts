import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { findLairGates } from '../overworld/dungeon/lair/gates';
import { rollKeyLegend } from '../../src/overworld/dungeon/lair';
import { findOpenHideout } from '../overworld/dungeon/hideout/cells';
import { type Actor, actor, caughtRow, clearAll, sql } from './clients';
import type Awards from '../../src/data/ids/awards';
import { getRoadClearKey } from '../../src/data/overworld/dungeon-victory-road';
import {
  DUNGEON_PRIZES,
  getChampionTitle,
  getMemberMark,
} from '../../src/data/overworld/dungeon-prizes';
import type { TowerLeague } from '../../src/data/overworld/dungeon-elite-four';
import { TrailPartner, getTrailGiftKey } from '../../src/data/overworld/dungeon-trail';
import {
  CHAMPIONS,
  CHAMPION_TITLES,
  FRONTIER_BRAIN_RULES,
  FRONTIER_BRAIN_SYMBOLS,
  FRONTIER_BRAIN_TITLES,
  FrontierRule,
  LEGENDS,
  LEGEND_HONORS,
} from '../../src/data/overworld/experts';
import BattleOutcome from '../../src/model/battle-outcome';
import {
  DUNGEON_WINDOW,
  type DungeonClearAnswer,
  type DungeonGate,
  DungeonKind,
  type DungeonRunRecord,
  getDungeonKey,
  isFightStart,
} from '../../src/model/dungeon-record';
import getWorld, { WORLD_GENERATION } from '../../src/overworld/current';
import { Depth } from '../../src/overworld/depth';
import findKeyBrain from '../../src/overworld/dungeon/brains';
import { dungeonAt } from '../../src/overworld/dungeon/entrances';
import { type FloorFoe, ladderFloor } from '../../src/overworld/dungeon/floor';
import { registerRunFloor } from '../../src/overworld/dungeon/run-floor';
import findKeyTower from '../../src/overworld/dungeon/towers';
import {
  clearDungeonRunAndReward,
  settleDungeonFight,
  startDungeonFight,
} from '../../src/server/dungeon-fights';
import { readDungeonGates } from '../../src/server/dungeon-gates';
import {
  advanceDungeonRun,
  clearDungeonRun,
  failDungeonRun,
  getRunFloor,
  markDungeonFoeBeaten,
  openDungeonRun,
} from '../../src/server/dungeons';
import { LedgerKind } from '../../src/server/ledger';
import { finishBattle } from '../../src/server/raids';
import { findTowerLots } from '../overworld/dungeon/elite-four/towers';
import { findFrontierHouses } from '../overworld/dungeon/frontier/houses';
import { findStairGates } from '../overworld/dungeon/stair/gates';
import { findSummitGates } from '../overworld/dungeon/summit/gates';
import { findPartnerGates } from '../overworld/dungeon/trail/gates';

/**
 * Dungeon standings and pay against the real tables.
 *
 * The board's Cleared mark is the gate read of dungeon-gate-states
 * (`readDungeonGates`), laid over each gate by `standGates`, so the
 * standings cases here pin that read: a clear marks only its own
 * entrance, only in the window it counts for, only for its player, and
 * a failed run marks nothing. The ledger case walks one run of each
 * built kind and reads the reasons its gold moved under, and the awards
 * each win or clear names for the run screen's toast.
 */

let player: Actor;
let rival: Actor;

// The battle lock reads the real clock, so the fights run on it
const NOW = Date.now();
const NEXT_WINDOW = NOW + DUNGEON_WINDOW;
/** The boss on floor 0, room 0, the only foe of the fixture's one-floor dungeons */
const BOSS = '0:0:0';

/** One floor holding the boss and no stairs, so a run clears once the boss is beaten */
function drawFloor(run: DungeonRunRecord): ReturnType<typeof ladderFloor> {
  return ladderFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: run.ref.kind,
    theme: null,
    foes: [{ tier: 'boss', label: 'boss' }],
  });
}

/** A fixture entrance: the reserved Victory Road kind has no entrance, so any cell opens */
function createRef(cell: number): DungeonGate {
  return {
    kind: DungeonKind.VictoryRoad,
    key: getDungeonKey(WORLD_GENERATION, DungeonKind.VictoryRoad, Depth.Surface, 6, -3, cell),
    cell,
  };
}

async function plant(who: Actor, id: string): Promise<void> {
  await sql`insert into caught ${sql({ ...caughtRow(id, who.uid), level: 100, health: 400 })}`;
}

async function grantAward(who: Actor, award: Awards): Promise<void> {
  await sql`
    insert into awards (player, award, earned_at, wins) values (${who.uid}, ${award}, ${NOW}, 1)
    on conflict do nothing
  `;
}

async function open(
  who: Actor,
  gate: DungeonGate,
  party: string,
  at = NOW,
  partner: number | null = null,
): Promise<DungeonRunRecord> {
  const run = await openDungeonRun(who.uid, gate, [party], partner, at);

  if (typeof run === 'string') {
    throw new Error(`expected a run at ${gate.key}, got ${run}`);
  }
  return run;
}

/** Open a fixture run with a fresh catch, beat its boss and clear it, all at `at` */
async function clearFixture(who: Actor, gate: DungeonGate, at = NOW): Promise<void> {
  const id = `ds-${who.uid.slice(0, 8)}-${gate.cell}-${at}`;

  await plant(who, id);

  const run = await open(who, gate, id, at);

  await markDungeonFoeBeaten(who.uid, run.id, BOSS, at);
  expect(await clearDungeonRun(who.uid, run.id, at)).not.toBe('refused');
}

/** The gate answers as a plain record, for comparing */
async function readGates(who: Actor, keys: string[], now = NOW): Promise<Record<string, string>> {
  return Object.fromEntries((await readDungeonGates(who.uid, keys, now)).gates);
}

describe('a cleared entrance on the board', () => {
  beforeAll(() => {
    registerRunFloor(DungeonKind.VictoryRoad, drawFloor);
  });

  it('marks only the entrance the run cleared', async () => {
    await clearFixture(player, createRef(1));

    expect(await readGates(player, [createRef(1).key, createRef(2).key])).toEqual({
      [createRef(1).key]: 'cleared',
    });
  });

  it('marks it only for the window the clear counts in', async () => {
    await clearFixture(player, createRef(1));

    expect(await readGates(player, [createRef(1).key], NOW)).toEqual({
      [createRef(1).key]: 'cleared',
    });
    expect(await readGates(player, [createRef(1).key], NEXT_WINDOW)).toEqual({});
  });

  it('marks it only for the player who cleared it', async () => {
    await clearFixture(player, createRef(1));

    expect(await readGates(rival, [createRef(1).key])).toEqual({});
  });

  it('leaves a failed run’s entrance unmarked', async () => {
    await plant(player, 'ds-failed');

    const run = await open(player, createRef(3), 'ds-failed');

    await failDungeonRun(player.uid, run.id, NOW);
    expect(await readGates(player, [createRef(3).key])).toEqual({});
  });
});

describe('what a run of each kind pays', () => {
  /** The gold reasons the ledger holds for a player */
  async function readReasons(who: Actor): Promise<string[]> {
    const rows = await sql`
      select distinct reason from ledger where player = ${who.uid} and kind = ${LedgerKind.Gold}
    `;
    const reasons: string[] = [];

    for (const row of rows) {
      reasons.push(String(row.reason));
    }
    return reasons.sort();
  }

  /** Beat every foe of a tier on the run's floor. Answers the awards the wins named */
  async function beat(
    who: Actor,
    run: DungeonRunRecord,
    tier: FloorFoe['tier'],
    at: number,
  ): Promise<Awards[]> {
    const awards: Awards[] = [];

    for (const foe of getRunFloor(run).foes) {
      if (foe.tier !== tier) {
        continue;
      }

      const started = await startDungeonFight(who.uid, run.id, foe.id, [], at);

      if (!isFightStart(started)) {
        throw new Error(`expected a battle for ${foe.id}, got ${JSON.stringify(started)}`);
      }
      await finishBattle(who.uid, started.battle, BattleOutcome.Won);

      const result = await settleDungeonFight(who.uid, run.id, foe.id, started.battle, at);

      if (result.award != null) {
        awards.push(result.award);
      }
    }
    return awards;
  }

  /** Beat each floor's guards and climb, until the run stands on `floor` */
  async function climb(
    who: Actor,
    start: DungeonRunRecord,
    floor: number,
    awards: Awards[],
    at = NOW,
  ): Promise<DungeonClearAnswer> {
    let run: DungeonClearAnswer = start;

    while (run.floor < floor) {
      awards.push(...(await beat(who, run, 'guard', at)));

      const climbed = await advanceDungeonRun(who.uid, run.id, at);

      if (climbed === 'refused') {
        throw new Error(`the climb from floor ${run.floor} was refused`);
      }
      run = climbed;
    }
    return run;
  }

  /** Clear a run whose bosses are beaten. Answers the award the clear named, if any */
  async function clearFor(who: Actor, run: DungeonRunRecord, at: number): Promise<Awards | null> {
    const cleared = await clearDungeonRunAndReward(who.uid, run.id, at);

    if (cleared === 'refused') {
      throw new Error('the clear was refused');
    }
    return cleared.prize?.award ?? null;
  }

  /**
   * Climb to the floor with no stairs, beat its bosses and clear, then
   * ask the clear once more as a browser whose answer was lost would.
   * Answers every award the wins and the first clear named, and the
   * award the clear asked again named
   */
  async function walkToClear(
    who: Actor,
    start: DungeonRunRecord,
    at = NOW,
  ): Promise<{ awards: Awards[]; retried: Awards | null }> {
    const awards: Awards[] = [];
    let run: DungeonRunRecord = start;

    while (getRunFloor(run).stairs != null) {
      run = await climb(who, run, run.floor + 1, awards, at);
    }
    awards.push(...(await beat(who, run, 'boss', at)));

    const cleared = await clearFor(who, run, at);

    if (cleared != null) {
      awards.push(cleared);
    }
    return { awards, retried: await clearFor(who, run, at) };
  }

  /** The nearest League gate and its tower */
  function findLeague(): { gate: DungeonGate; tower: TowerLeague } {
    const [lot] = findTowerLots(getWorld(), 1);
    const ref = dungeonAt(lot.chunk, lot.cell);
    const tower = ref == null ? null : findKeyTower(ref.key);

    if (ref == null || tower == null) {
      throw new Error('no League gate near the origin');
    }
    return { gate: toGate(ref), tower };
  }

  /** The whole badge case and the road walked, so a climb opens at the landing */
  async function admitToLeague(who: Actor, gate: DungeonGate, tower: TowerLeague): Promise<void> {
    for (const badge of tower.badges) {
      await grantAward(who, badge);
    }
    await sql`
      insert into dungeon_clears (generation, player, key, first_at)
      values (${WORLD_GENERATION}, ${who.uid}, ${getRoadClearKey(gate.key)}, ${NOW})
    `;
  }

  function toGate(ref: DungeonGate): DungeonGate {
    return { kind: ref.kind, key: ref.key, cell: ref.cell };
  }

  it('pays gold only as a dungeon reward or a Stair milestone, and names each award it hangs', async () => {
    process.env.ECONOMY_LEDGER = '1';

    const world = getWorld();
    const runners = new Map<DungeonKind, Actor>();

    for (const kind of DUNGEON_PRIZES.keys()) {
      runners.set(kind, await actor(`standings-${kind}`));
    }

    function getRunner(kind: DungeonKind): Actor {
      const who = runners.get(kind);

      if (who == null) {
        throw new Error(`no prize row for kind ${kind}`);
      }
      return who;
    }

    // The League tower, from the landing: the members' marks in floor
    // order, then the title, which a clear asked again names again
    const league = getRunner(DungeonKind.EliteFour);
    const { gate: leagueGate, tower } = findLeague();
    const marks: Awards[] = [];

    for (const member of tower.members) {
      marks.push(getMemberMark(member));
    }
    await admitToLeague(league, leagueGate, tower);
    await plant(league, 'ds-league');
    expect(await walkToClear(league, await open(league, leagueGate, 'ds-league'))).toEqual({
      awards: [...marks, getChampionTitle(tower.champion)],
      retried: getChampionTitle(tower.champion),
    });

    // The next window pays the marks and the title again, but grants none, so names none
    expect(
      await walkToClear(
        league,
        await open(league, leagueGate, 'ds-league', NEXT_WINDOW),
        NEXT_WINDOW,
      ),
    ).toEqual({ awards: [], retried: null });

    // The Summit, with a Champion's title: the legend's mark
    const summit = getRunner(DungeonKind.Summit);
    const summitGate = findSummitGates(world, 1).at(0);

    if (summitGate == null) {
      throw new Error('no Summit gate near the origin');
    }
    await grantAward(summit, CHAMPION_TITLES[CHAMPIONS[0]]);
    await plant(summit, 'ds-summit');

    const summitPaid = await walkToClear(
      summit,
      await open(summit, toGate(summitGate.ref), 'ds-summit'),
    );

    expect(summitPaid.awards).toHaveLength(1);
    expect(Object.values(LEGEND_HONORS)).toContain(summitPaid.awards[0]);
    expect(summitPaid.retried).toBe(summitPaid.awards[0]);

    // A Frontier house that lends nothing, with its crown: the silver symbol
    const frontier = getRunner(DungeonKind.Frontier);
    let house: { gate: DungeonGate; brain: number } | null = null;

    for (const { ref } of findFrontierHouses(world, 40)) {
      const brain = findKeyBrain(ref.key);

      if (brain != null && FRONTIER_BRAIN_RULES[brain] !== FrontierRule.Rented) {
        house = { gate: toGate(ref), brain };
        break;
      }
    }
    if (house == null) {
      throw new Error('no Frontier house near the origin');
    }
    await grantAward(frontier, FRONTIER_BRAIN_TITLES[house.brain]);
    await plant(frontier, 'ds-frontier');
    expect(await walkToClear(frontier, await open(frontier, house.gate, 'ds-frontier'))).toEqual({
      awards: [FRONTIER_BRAIN_SYMBOLS[house.brain][0]],
      retried: FRONTIER_BRAIN_SYMBOLS[house.brain][0],
    });

    // Mira's trail with her gift already given, so the clear pays its purse
    const trail = getRunner(DungeonKind.CompanionTrail);
    const trailGate = findPartnerGates(world, TrailPartner.Mira, 1).at(0);

    if (trailGate == null) {
      throw new Error('no trail gate of Mira’s near the origin');
    }
    await sql`
      insert into dungeon_paid (generation, player, pay_key, window_at)
      values (${WORLD_GENERATION}, ${trail.uid}, ${getTrailGiftKey(TrailPartner.Mira)}, 0)
    `;
    await plant(trail, 'ds-trail');
    expect(
      await walkToClear(
        trail,
        await open(trail, toGate(trailGate.ref), 'ds-trail', NOW, TrailPartner.Mira),
      ),
    ).toEqual({ awards: [], retried: null });

    // The Endless Stair, with a legend's mark, up to the first milestone
    const stair = getRunner(DungeonKind.EndlessStair);
    const stairGate = findStairGates(world, 1).at(0);

    if (stairGate == null) {
      throw new Error('no Stair gate near the origin');
    }
    await grantAward(stair, LEGEND_HONORS[LEGENDS[0]]);
    await plant(stair, 'ds-stair');

    const stairAwards: Awards[] = [];
    const top = await climb(
      stair,
      await open(stair, toGate(stairGate.ref), 'ds-stair'),
      7,
      stairAwards,
    );

    expect(top.prize?.gold).toBeGreaterThan(0);
    expect(stairAwards).toEqual([]);

    // A syndicate hideout, in a window its cell holds one: the boss's mark
    const hideout = getRunner(DungeonKind.Hideout);
    const hideoutAt = findOpenHideout(world);

    await plant(hideout, 'ds-hideout');

    const hideoutPaid = await walkToClear(
      hideout,
      await open(hideout, hideoutAt.gate, 'ds-hideout', hideoutAt.now),
      hideoutAt.now,
    );

    expect(hideoutPaid.awards).toHaveLength(1);
    expect(hideoutPaid.retried).toBe(hideoutPaid.awards[0]);

    // A legendary lair: its stairs hordes pay, and the legendary's clear stages a catch rather than an award
    const lair = getRunner(DungeonKind.Lair);
    const lairGate = findLairGates(world, 12, 30).find(
      (found) => rollKeyLegend(found.ref.key, 0) != null,
    );

    if (lairGate == null) {
      throw new Error('no lair gate near the origin');
    }
    await plant(lair, 'ds-lair');
    expect(await walkToClear(lair, await open(lair, toGate(lairGate.ref), 'ds-lair'))).toEqual({
      awards: [],
      retried: null,
    });

    // Every kind moved gold, and only under the two dungeon reasons
    const stairOnly = ['stair-milestone'];
    const rewardOnly = ['dungeon-reward'];

    for (const [kind, who] of runners) {
      expect(await readReasons(who), `kind ${kind}`).toEqual(
        kind === DungeonKind.EndlessStair ? stairOnly : rewardOnly,
      );
      expect(DUNGEON_PRIZES.get(kind)?.gold).toEqual(
        kind === DungeonKind.EndlessStair ? stairOnly : rewardOnly,
      );
    }
  });

  it('names a mark won by a fight the next start settled', async () => {
    const climber = await actor('standings-unsettled');
    const { gate, tower } = findLeague();

    await admitToLeague(climber, gate, tower);
    await plant(climber, 'ds-unsettled');

    const run = await open(climber, gate, 'ds-unsettled');
    const member = getRunFloor(run).foes.find((foe) => foe.tier === 'guard');

    if (member == null) {
      throw new Error('no member on the landing');
    }

    // The win is stamped, but its settle never lands
    const started = await startDungeonFight(climber.uid, run.id, member.id, [], NOW);

    if (!isFightStart(started)) {
      throw new Error(`expected a battle, got ${JSON.stringify(started)}`);
    }
    await finishBattle(climber.uid, started.battle, BattleOutcome.Won);
    expect(await startDungeonFight(climber.uid, run.id, member.id, [], NOW)).toEqual({
      beaten: 'beaten',
      award: getMemberMark(tower.members[0]),
    });
  });
});

beforeAll(async () => {
  await clearAll();
  player = await actor('standings-player');
  rival = await actor('standings-rival');
});

afterAll(async () => {
  delete process.env.ECONOMY_LEDGER;
  await sql.end();
});

beforeEach(async () => {
  await sql`delete from dungeon_runs`;
  await sql`delete from dungeon_paid`;
  await sql`delete from dungeon_clears`;
  await sql`delete from caught where id like 'ds-%'`;
});
