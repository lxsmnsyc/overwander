import 'server-only';
import type Awards from '../data/ids/awards';
import {
  BRAIN_LABEL,
  createBrainParty,
  drawRentalParty,
  getFrontierPartyLimit,
  getFrontierRule,
  holdsFrontierCrown,
} from '../data/overworld/dungeon-frontier';
import { getFrontierSymbol } from '../data/overworld/dungeon-prizes';
import {
  FRONTIER_BRAIN_NAMES,
  FRONTIER_BRAIN_SYMBOLS,
  type FrontierBrain,
  FrontierRule,
} from '../data/overworld/experts';
import { getFoeSheet } from '../canvas/dungeon/look';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
  RUN_PARTY_LIMIT,
} from '../model/dungeon-record';
import { Foe, Metric } from '../model/quest-record';
import type { Spawn } from '../overworld/chunk-snapshot';
import { WORLD_GENERATION } from '../overworld/current';
import findKeyBrain from '../overworld/dungeon/brains';
import { type DungeonFoe, type FoeFace, describeAceFoe } from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import { type Tx, getSql } from './db';
import { registerDungeonKind, registerDungeonLock } from './dungeon-registry';
import { grantAwardIn, noteClearAwardIn, readClearAwardIn, readRunPlayer } from './dungeon-party';

/**
 * The Battle Frontier on the server: who each floor fields, the house
 * rule every fight is fought under, who may enter, and the symbols a
 * clear pays. `registerFrontier` is called once by `dungeon-kinds.ts`.
 *
 * Gold is the fights' own (`DUNGEON_PURSES`): each Factory trainer on
 * the stairs 25k to 60k, the Brain 200k to 400k, each paid once per
 * house and window. The symbol is paid once per house and window under
 * a `dungeon_paid` marker: silver on the first clear, and gold on a
 * clear by a holder of the silver one, who meets the Brain's second
 * three. Every later clear counts a win on the shelf.
 */

/** The Brain a run challenges. A stored run was opened at a checked gate, so this throws only for a row written by hand */
function readRunBrain(run: DungeonRunRecord): FrontierBrain {
  const brain = findKeyBrain(run.ref.key);

  if (brain == null) {
    throw new Error(`run ${run.id} stands at no Frontier house`);
  }
  return brain;
}

/** Whether the run's player holds the house's silver symbol, which brings the second three out */
async function holdsSilver(run: DungeonRunRecord, brain: FrontierBrain): Promise<boolean> {
  const rows = await getSql()`
    select 1 from awards a join dungeon_runs r on r.player = a.player
    where r.generation = ${WORLD_GENERATION} and r.id = ${run.id}
      and a.award = ${FRONTIER_BRAIN_SYMBOLS[brain][0]}
  `;

  return rows.length > 0;
}

/**
 * Who a Frontier foe fields: the Brain their three (the second hand for
 * a holder of the silver symbol), and each Factory trainer three from
 * the rental crate, drawn by the foe's seed
 */
async function listFrontierRoster(run: DungeonRunRecord, foe: DungeonFoe): Promise<Spawn[]> {
  const seed = `${run.seedKey}:${foe.id}`;

  if (foe.label !== BRAIN_LABEL) {
    return drawRentalParty(seed);
  }

  const brain = readRunBrain(run);

  return createBrainParty(brain, await holdsSilver(run, brain), seed);
}

/**
 * Who a Frontier foe is on the battle row: the Brain by name in their
 * own sheet, and a Factory trainer as the ace whose coat they wear
 */
function describeFrontierFoe(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace | null {
  if (foe.label === BRAIN_LABEL) {
    return {
      name: FRONTIER_BRAIN_NAMES[readRunBrain(run)],
      sprite: getFoeSheet(DungeonKind.Frontier, floor, foe),
    };
  }
  return describeAceFoe(DungeonKind.Frontier, floor, foe);
}

/** Whether a player holds an award, read on the hook's transaction */
async function holdsAwardIn(transaction: Tx, uid: string, award: Awards): Promise<boolean> {
  const rows = await transaction`select 1 from awards where player = ${uid} and award = ${award}`;

  return rows.length > 0;
}

/**
 * A cleared run pays the house's symbol. The marker makes each clear
 * count once per house and window, however often the clear is asked:
 * written first, so a retry after the silver symbol landed never reads
 * that silver as a reason to pay the gold one. Resolves the symbol
 * only when this clear granted it, and again for a clear of the same
 * run asked after a lost answer
 */
async function paySymbol(
  run: DungeonRunRecord,
  transaction: Tx,
): Promise<DungeonClearPrize | undefined> {
  const uid = await readRunPlayer(transaction, run.id);
  const payKey = `${run.ref.key}:${run.ref.windowAt}:symbol`;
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

  // Silver for taking the house, gold for taking it again with silver on the shelf
  const brain = readRunBrain(run);
  const silver = await holdsAwardIn(transaction, uid, FRONTIER_BRAIN_SYMBOLS[brain][0]);
  const award = getFrontierSymbol(brain, silver);

  const granted = await grantAwardIn(transaction, uid, award, run.updatedAt);

  // A Brain counts as a trainer beaten, as every expert does
  await transaction`
    insert into quest_progress (player, metric, param, count)
    values (${uid}, ${Metric.BattleWins}, ${Foe.Trainer}, 1)
    on conflict (player, metric, param) do update set count = quest_progress.count + 1
  `;
  if (!granted) {
    return undefined;
  }
  await noteClearAwardIn(transaction, uid, payKey, award, run.ref.windowAt);
  return { gold: 0, award };
}

/** The house rule of the Brain whose house a run climbs */
function readRunRule(run: DungeonRunRecord): FrontierRule {
  const brain = findKeyBrain(run.ref.key);

  return brain == null ? FrontierRule.None : getFrontierRule(brain);
}

/** Whether the player holds the crown of the region whose house stands at the key */
export function holdsHouseCrown(awards: ReadonlySet<Awards>, key: string): boolean {
  const brain = findKeyBrain(key);

  return brain != null && holdsFrontierCrown(awards, brain);
}

/** The most a run at a house may lock: three, one at the Hall */
function readPartyLimit(key: string): number {
  const brain = findKeyBrain(key);

  return brain == null ? RUN_PARTY_LIMIT : getFrontierPartyLimit(brain);
}

/** Register the Frontier's roster, rule, clear and lock. Called once, by `dungeon-kinds.ts` */
export default function registerFrontier(): void {
  registerDungeonKind(DungeonKind.Frontier, {
    roster: listFrontierRoster,
    rules: readRunRule,
    partyLimit: readPartyLimit,
    describeFoe: describeFrontierFoe,
    onCleared: paySymbol,
  });
  registerDungeonLock(DungeonKind.Frontier, (account, key) => holdsHouseCrown(account.awards, key));
}
