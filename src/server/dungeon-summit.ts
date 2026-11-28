import 'server-only';
import AleaRNG from '../core/alea';
import type { Species } from '../data/ids/species';
import {
  LEGEND_LABEL,
  createLegendParty,
  drawSummitAce,
  holdsChampionTitle,
  rollSummitLegend,
} from '../data/overworld/dungeon-summit';
import { LEGEND_NAMES } from '../data/overworld/experts';
import { getLegendMark } from '../data/overworld/dungeon-prizes';
import type { TrainerClass } from '../data/overworld/trainers/classes';
import { trainerNameIn } from '../data/overworld/trainers/names';
import { ACE_PARTY_SIZE, getTrainerPool } from '../data/overworld/trainers/parties';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
} from '../model/dungeon-record';
import { Foe, Metric } from '../model/quest-record';
import type { Spawn } from '../overworld/chunk-snapshot';
import { WORLD_GENERATION } from '../overworld/current';
import { getFoeSheet } from '../canvas/dungeon/look';
import type { DungeonFoe, FoeFace } from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import type { Tx } from './db';
import { registerDungeonKind, registerDungeonLock } from './dungeon-registry';
import { grantAwardIn, noteClearAwardIn, readClearAwardIn, readRunPlayer } from './dungeon-party';

/**
 * The Summit on the server: who each floor fields, what the legend's
 * fall pays beyond gold, and who may climb. `registerSummit` is called
 * once by `dungeon-kinds.ts`.
 *
 * Gold is the fights' own (`DUNGEON_PURSES`): each ace 25k to 60k, the
 * legend 250k to 500k, each paid once per Summit and window. The
 * legend's mark is granted once per account, on the first clear; a
 * later clear in another window counts a win on the shelf and in the
 * `Foe.Champion` counter, as the legend's fight in the Champion's seat
 * did.
 */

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
 * One ace on the way up: five out of the pool of the Ace class drawn
 * from the foe's seed, the same class that names them and dresses them
 */
export function createSummitAceParty(seed: string): Spawn[] {
  const pool = readAcePool(drawSummitAce(seed));
  const rng = new AleaRNG(seed);
  const party: Spawn[] = [];

  for (let at = 0; at < ACE_PARTY_SIZE && pool.length > 0; at += 1) {
    party.push([pool[Math.floor(rng.random() * pool.length)], rng.int32(), rng.int32()]);
  }
  return party;
}

/** Who a Summit foe fields: the window's legend their own six, every other foe an ace's five */
function listSummitRoster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[] {
  const seed = `${run.seedKey}:${foe.id}`;

  if (foe.label === LEGEND_LABEL) {
    return createLegendParty(rollSummitLegend(run.seedKey), seed);
  }
  return createSummitAceParty(seed);
}

/**
 * Who a Summit foe is on the battle row, in the sheet the board stands
 * them in: the window's legend, or an ace named for the class drawn
 * from their seed
 */
function describeSummitFoe(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace {
  const sprite = getFoeSheet(DungeonKind.Summit, floor, foe);

  if (foe.label === LEGEND_LABEL) {
    return { name: LEGEND_NAMES[rollSummitLegend(run.seedKey)], sprite };
  }
  return { name: trainerNameIn(drawSummitAce(`${run.seedKey}:${foe.id}`), sprite), sprite };
}

/**
 * A cleared Summit pays the legend's mark. The marker makes each clear
 * count once per Summit and window, however often the clear is asked.
 * The mark itself is granted once per account: a later window's clear
 * counts a win on the shelf rather than granting it again. Resolves
 * the mark only when this clear granted it, and again for a clear of
 * the same run asked after a lost answer
 */
async function payLegendMark(
  run: DungeonRunRecord,
  transaction: Tx,
): Promise<DungeonClearPrize | undefined> {
  const uid = await readRunPlayer(transaction, run.id);
  const payKey = `${run.ref.key}:${run.ref.windowAt}:mark`;
  const marked = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${payKey}, ${run.ref.windowAt})
    on conflict do nothing
    returning 1
  `;

  if (marked.length === 0) {
    const granted = await readClearAwardIn(transaction, uid, payKey);

    return granted == null ? undefined : { gold: 0, award: granted };
  }

  const award = getLegendMark(rollSummitLegend(run.seedKey));
  const granted = await grantAwardIn(transaction, uid, award, run.updatedAt);

  // The counter the legend's fight in the Champion's seat moved
  await transaction`
    insert into quest_progress (player, metric, param, count)
    values (${uid}, ${Metric.BattleWins}, ${Foe.Champion}, 1)
    on conflict (player, metric, param) do update set count = quest_progress.count + 1
  `;
  if (!granted) {
    return undefined;
  }
  await noteClearAwardIn(transaction, uid, payKey, award, run.ref.windowAt);
  return { gold: 0, award };
}

/** Register the Summit's roster, its clear and its lock. Called once, by `dungeon-kinds.ts` */
export default function registerSummit(): void {
  registerDungeonKind(DungeonKind.Summit, {
    roster: listSummitRoster,
    describeFoe: describeSummitFoe,
    onCleared: payLegendMark,
  });
  registerDungeonLock(DungeonKind.Summit, (account) => holdsChampionTitle(account.awards));
}
