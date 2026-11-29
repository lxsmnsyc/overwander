import 'server-only';
import AleaRNG from '../core/alea';
import { getFoeSheet } from '../canvas/dungeon/look';
import type { Species } from '../data/ids/species';
import {
  STAIR_BOARD_LIMIT,
  type StairBoard,
  type StairBoardEntry,
  StairRung,
  countStairParty,
  getStairLevels,
  getStairMilestone,
  getStairRung,
  holdsLegendMark,
  isStairHealFloor,
} from '../data/overworld/dungeon-stair';
import { drawSummitAce } from '../data/overworld/dungeon-summit';
import type { TrainerClass } from '../data/overworld/trainers/classes';
import { trainerNameIn } from '../data/overworld/trainers/names';
import { getTrainerPool } from '../data/overworld/trainers/parties';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
} from '../model/dungeon-record';
import { ITEM_STACKS } from '../model/stacks';
import type { Spawn } from '../overworld/chunk-snapshot';
import { WORLD_GENERATION } from '../overworld/current';
import type { DungeonFoe, FoeFace } from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import {
  ACE_OUTFIT,
  CHAMPION_OUTFIT,
  ELITE_OUTFIT,
  LEGEND_OUTFIT,
  type StopOutfit,
} from '../overworld/stop/outfits';
import { type Tx, getSql } from './db';
import {
  type DungeonClearContext,
  type DungeonFoeWin,
  type DungeonLevels,
  registerDungeonKind,
  registerDungeonLock,
} from './dungeon-registry';
import { healRunParty } from './dungeon-party';
import { moveGoldIn } from './profile';
import { asNumber, asString } from './read';
import { grantStacksIn } from './stacks';

/**
 * The Endless Stair on the server: the ace on each floor, fielded
 * against the run party's own levels, the full heal after every 8th
 * floor, the best floor and the milestones, the leaderboard, and who
 * may climb. `registerEndlessStair` is called once by `dungeon-kinds.ts`.
 *
 * The Stair has no window (its runs are keyed at window 0), so nothing
 * on it pays per floor: `DUNGEON_PURSES` pays its fights nothing, and
 * the only gold is each milestone's, once per account, under the
 * `stair-milestone` reason. The best floor and the milestones are the
 * account's, whichever Stair gate they were climbed at.
 */

/** The outfit of each rung of the Stair's ladder */
const STAIR_OUTFITS: Record<StairRung, StopOutfit> = {
  [StairRung.Ace]: ACE_OUTFIT,
  [StairRung.Elite]: ELITE_OUTFIT,
  [StairRung.Champion]: CHAMPION_OUTFIT,
  [StairRung.Legend]: LEGEND_OUTFIT,
};

/** Each Ace's pool, worked out once */
const ACE_POOLS = new Map<TrainerClass, Species[]>();

function readAcePool(ace: TrainerClass): Species[] {
  let pool = ACE_POOLS.get(ace);

  if (pool == null) {
    pool = getTrainerPool(ace);
    ACE_POOLS.set(ace, pool);
  }
  return pool;
}

/**
 * The seed of a floor's ace: the gate's and the floor's, the same on
 * every climb, so each floor keeps its ace, their name and their coat
 */
function getAceSeed(run: DungeonRunRecord, foe: DungeonFoe): string {
  return `${run.seedKey}:${foe.id}`;
}

/**
 * A floor's ace's party, out of the pool of their Ace class: as many as
 * the party they meet, and more higher up. Drawn afresh for each run,
 * so a climb started again does not meet a party it has learned
 */
export function createStairParty(run: DungeonRunRecord, foe: DungeonFoe): Spawn[] {
  const pool = readAcePool(drawSummitAce(getAceSeed(run, foe)));
  const rng = new AleaRNG(`${run.id}:${foe.id}`);
  const party: Spawn[] = [];
  const size = countStairParty(run.party.length, run.floor + 1);

  for (let at = 0; at < size && pool.length > 0; at += 1) {
    party.push([pool[Math.floor(rng.random() * pool.length)], rng.int32(), rng.int32()]);
  }
  return party;
}

/** A floor's ace on the battle row: named for their class, in the sheet the board shows */
function describeStairFoe(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace {
  const sprite = getFoeSheet(DungeonKind.EndlessStair, floor, foe);

  return { name: trainerNameIn(drawSummitAce(getAceSeed(run, foe)), sprite), sprite };
}

/**
 * The level band and outfit a floor's ace fields: the rule in
 * `dungeon-stair.ts`, off the party's strongest. Never the mean, which
 * low fillers would drag down while one strong pokemon carries the climb
 */
function readStairLevels(
  run: DungeonRunRecord,
  _foe: DungeonFoe,
  party: readonly number[],
): DungeonLevels {
  let top = 1;

  for (const level of party) {
    top = Math.max(top, level);
  }
  const floor = run.floor + 1;

  return { levels: getStairLevels(top, floor), outfit: STAIR_OUTFITS[getStairRung(top, floor)] };
}

/**
 * The heal after a milestone floor: once its ace is beaten, each of the
 * party back to full health with nothing on it, fainted ones included.
 * Inside the settle's transaction, which calls this once per foe, so
 * each 8th floor heals once a run
 */
async function healAfterMilestone(
  run: DungeonRunRecord,
  _foe: DungeonFoe,
  transaction: Tx,
): Promise<DungeonFoeWin> {
  if (!isStairHealFloor(run.floor + 1)) {
    return {};
  }

  await healRunParty(transaction, run);
  return { healed: true };
}

/**
 * A climb onto a floor: the best floor rises when this one is higher,
 * and a milestone floor reached for the first time on the account pays
 * its cap and its gold, on the climb's transaction. The gold is boosted
 * by the buddy (Luck Incense, Amulet Coin) as every purse is. The
 * milestone row is the whole claim, so a racing or repeated climb pays
 * once. Resolves what the climb paid, or nothing
 */
async function recordClimb(
  run: DungeonRunRecord,
  transaction: Tx,
  context: DungeonClearContext,
): Promise<DungeonClearPrize | undefined> {
  const { uid } = context;
  const reached = run.floor + 1;

  await transaction`
    insert into stair_best (generation, player, best, reached_at)
    values (${WORLD_GENERATION}, ${uid}, ${reached}, ${run.updatedAt})
    on conflict (generation, player) do update
      set best = excluded.best, reached_at = excluded.reached_at
      where stair_best.best < excluded.best
  `;

  const milestone = getStairMilestone(reached);

  if (milestone == null) {
    return undefined;
  }

  const marked = await transaction`
    insert into stair_milestones (generation, player, floor, reached_at)
    values (${WORLD_GENERATION}, ${uid}, ${reached}, ${run.updatedAt})
    on conflict do nothing
    returning 1
  `;

  if (marked.length === 0) {
    return undefined;
  }

  const gold = context.boostGold(getStairMilestoneKey(reached), milestone.gold);

  await grantStacksIn(transaction, ITEM_STACKS, uid, [[milestone.item, 1]]);
  await moveGoldIn(transaction, uid, gold, 'stair-milestone');
  return { gold, gift: { item: milestone.item } };
}

/** The key a milestone's gold is boosted under, one per floor and account */
function getStairMilestoneKey(floor: number): string {
  return `stair:milestone:${floor}`;
}

/**
 * The leaderboard: the best floors of the world's generation, highest
 * first, and of two equal floors the one reached first. Two players
 * who reached one floor at the same moment share a rank. The reader's
 * own line is answered whether or not it makes the top
 */
export async function readStairBoard(uid: string): Promise<StairBoard> {
  const sql = getSql();
  const [rows, own] = await Promise.all([
    sql`
      select p.nickname, s.best,
        rank() over (order by s.best desc, s.reached_at) as rank
      from stair_best s join profiles p on p.id = s.player
      where s.generation = ${WORLD_GENERATION}
      order by s.best desc, s.reached_at
      limit ${STAIR_BOARD_LIMIT}
    `,
    sql`
      select s.best,
        1 + (
          select count(*) from stair_best o join profiles q on q.id = o.player
          where o.generation = s.generation
            and (o.best > s.best or (o.best = s.best and o.reached_at < s.reached_at))
        ) as rank
      from stair_best s
      where s.generation = ${WORLD_GENERATION} and s.player = ${uid}
    `,
  ]);
  const top: StairBoardEntry[] = [];

  for (const row of rows) {
    top.push({
      nickname: asString(row.nickname),
      best: asNumber(row.best),
      rank: asNumber(row.rank),
    });
  }

  const mine = own.at(0);

  return {
    top,
    own: mine == null ? null : { best: asNumber(mine.best), rank: asNumber(mine.rank) },
  };
}

/** Register the Stair's roster, its hooks and its lock. Called once, by `dungeon-kinds.ts` */
export default function registerEndlessStair(): void {
  registerDungeonKind(DungeonKind.EndlessStair, {
    roster: createStairParty,
    describeFoe: describeStairFoe,
    levels: readStairLevels,
    onFoeWon: healAfterMilestone,
    onClimbed: recordClimb,
  });
  registerDungeonLock(DungeonKind.EndlessStair, (account) => holdsLegendMark(account.awards));
}
