import 'server-only';
import AleaRNG from '../core/alea';
import { getFoeSheet } from '../canvas/dungeon/look';
import type { Species } from '../data/ids/species';
import type TrainerClass from '../data/ids/trainers';
import { COMPANION_TRAINER_GOLD } from '../data/overworld/dungeon';
import {
  PARTNERS,
  TRAIL_PAIR,
  TRAIL_PARTY_SIZE,
  type TrailPartner,
  drawTrailTrainer,
  getTrailGiftKey,
  getTrailTrainerSeed,
  getTrailTrainerSheet,
  isTrailHealDue,
} from '../data/overworld/dungeon-trail';
import { trainerNameIn } from '../data/overworld/trainers/names';
import { getTrainerPool } from '../data/overworld/trainers/parties';
import BattleOutcome from '../model/battle-outcome';
import { asCaughtPokemon } from '../model/caught-record';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
  readDungeonKey,
} from '../model/dungeon-record';
import { getMaxHealth } from '../model/health';
import { asOffset } from '../model/local-time';
import { ITEM_STACKS } from '../model/stacks';
import ChunkSnapshot, { type Spawn } from '../overworld/chunk-snapshot';
import getWorld, { WORLD_GENERATION } from '../overworld/current';
import { type DungeonFoe, type FoeFace, getRunBattlePrefix } from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import { findKeyPartner } from '../overworld/npcs/partners';
import { rollStopGold } from '../overworld/stop/gold';
import { readCaughtMany, updateCaughtIn } from './caught-io';
import { type Tx, getSql } from './db';
import {
  type DungeonClearContext,
  type DungeonFoeWin,
  registerDungeonKind,
} from './dungeon-registry';
import { grantNestEgg } from './eggs';
import { moveGoldIn } from './profile';
import { grantStacksIn } from './stacks';

/**
 * The Companion Trail on the server: the trainer pair each fight
 * fields, the partner's pokemon on the player's side, the heal after
 * every second win of the run, and the gift at the exit.
 * `registerCompanionTrail` is called once by `dungeon-kinds.ts`.
 *
 * Gold is the fights' own (`DUNGEON_PURSES`): each fight 2,500 to
 * 7,500, once per trail and window. The first clear of a partner's
 * trail pays their gift, once per account; every later clear pays a
 * little gold in the same band instead.
 */

/** Each trainer class's pool, worked out once */
const POOLS = new Map<TrainerClass, Species[]>();

function readPool(trainer: TrainerClass): Species[] {
  let pool = POOLS.get(trainer);

  if (pool == null) {
    pool = getTrainerPool(trainer);
    POOLS.set(trainer, pool);
  }
  return pool;
}

/** One trail trainer's party: a few out of the pool of the class drawn from their seed */
export function createTrailParty(partner: TrailPartner, seed: string): Spawn[] {
  const pool = readPool(drawTrailTrainer(partner, seed));
  const rng = new AleaRNG(seed);
  const party: Spawn[] = [];

  for (let at = 0; at < TRAIL_PARTY_SIZE && pool.length > 0; at += 1) {
    party.push([pool[Math.floor(rng.random() * pool.length)], rng.int32(), rng.int32()]);
  }
  return party;
}

/** Who a trail foe fields: a trainer pair, each with a party of their own */
function listTrailRoster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[][] {
  const partner = findKeyPartner(run.ref.key);
  const parties: Spawn[][] = [];

  if (partner == null) {
    return parties;
  }
  for (let at = 0; at < TRAIL_PAIR; at++) {
    parties.push(createTrailParty(partner, getTrailTrainerSeed(run.seedKey, foe.id, at)));
  }
  return parties;
}

/** The partner's side: their own pokemon, the same one for the whole run */
export function listTrailAllies(run: DungeonRunRecord): Spawn[] {
  const partner = findKeyPartner(run.ref.key);

  if (partner == null) {
    return [];
  }

  const rng = new AleaRNG(`${run.seedKey}:partner`);

  return [[PARTNERS[partner].species, rng.int32(), rng.int32()]];
}

/**
 * Who a trail foe is on the battle row: both trainers of the pair by
 * name, in the sheet the board stands the first of them in. The row
 * keeps one sheet
 */
function describeTrailFoe(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace | null {
  const partner = findKeyPartner(run.ref.key);

  if (partner == null) {
    return null;
  }

  const names: string[] = [];

  for (let at = 0; at < TRAIL_PAIR; at++) {
    const seed = getTrailTrainerSeed(run.seedKey, foe.id, at);
    const trainer = drawTrailTrainer(partner, seed);

    names.push(trainerNameIn(trainer, getTrailTrainerSheet(trainer, seed)));
  }
  return { name: names.join(' & '), sprite: getFoeSheet(DungeonKind.CompanionTrail, floor, foe) };
}

/** The player a run belongs to; the hooks are handed the run, not its owner */
async function readRunPlayer(transaction: Tx, runId: string): Promise<string> {
  const rows = await transaction`
    select player from dungeon_runs where generation = ${WORLD_GENERATION} and id = ${runId}
  `;

  return String(rows.at(0)?.player ?? '');
}

/** How many of the run's fights the player has won, the one being settled included */
async function countRunWins(transaction: Tx, uid: string, runId: string): Promise<number> {
  const rows = await transaction`
    select count(*)::int as won from battle_teams bt
    join battles b on b.id = bt.battle_id
    where bt.player = ${uid} and starts_with(b.id, ${getRunBattlePrefix(runId)})
      and b.outcome = ${BattleOutcome.Won}
  `;

  return Number(rows.at(0)?.won ?? 0);
}

/**
 * The partner's heal, after every second won fight of the run, counted
 * over all its floors: each of the party back to full health with
 * nothing on it, fainted ones included, for nothing. Inside the
 * settle's transaction, so a settle sent again neither heals twice nor
 * misses it. Only this run's battles count, so a failed run's wins
 * never carry into the next
 */
async function healAfterWin(
  run: DungeonRunRecord,
  _foe: DungeonFoe,
  transaction: Tx,
): Promise<DungeonFoeWin> {
  const uid = await readRunPlayer(transaction, run.id);

  if (!isTrailHealDue(await countRunWins(transaction, uid, run.id))) {
    return {};
  }

  const stored = await readCaughtMany(transaction, run.party);

  for (const id of run.party) {
    const caught = stored.get(id);

    if (caught == null) {
      continue;
    }

    const whole = getMaxHealth(asCaughtPokemon(caught));

    await updateCaughtIn(transaction, id, { health: whole, maxHealth: whole, statuses: 0 });
  }
  return { healed: true };
}

/** The entrance's chunk in the run's own window, which the Riolu egg is laid from */
function readEntranceSnapshot(run: DungeonRunRecord): ChunkSnapshot | null {
  const parts = readDungeonKey(run.ref.key);

  if (parts == null) {
    return null;
  }
  return new ChunkSnapshot(
    getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY),
    run.ref.windowAt,
    asOffset(0),
  );
}

/** Hand the partner's gift over: an item into the bag, or an egg into the nursery */
async function payGift(
  uid: string,
  run: DungeonRunRecord,
  partner: TrailPartner,
  transaction: Tx,
): Promise<DungeonClearPrize> {
  const { gift } = PARTNERS[partner];

  if ('item' in gift) {
    await grantStacksIn(transaction, ITEM_STACKS, uid, [[gift.item, 1]]);
    return { gold: 0, gift };
  }

  const snapshot = readEntranceSnapshot(run);

  if (snapshot == null) {
    return { gold: 0 };
  }
  await grantNestEgg(uid, snapshot, run.ref.cell, gift.egg, run.updatedAt, 0, '', transaction);
  return { gold: 0, gift };
}

/**
 * A cleared trail pays once per trail and window, under its marker,
 * however often the clear is asked. The first clear of a partner's
 * trail on the account pays their gift, under a marker of the window
 * 0 so it outlives every window; every clear after it pays gold.
 * Resolves what this clear paid. A clear asked again names the gift
 * again when this run paid it, and nothing otherwise
 */
async function payTrailClear(
  run: DungeonRunRecord,
  transaction: Tx,
  context: DungeonClearContext,
): Promise<DungeonClearPrize | undefined> {
  const partner = findKeyPartner(run.ref.key);

  if (partner == null) {
    return undefined;
  }

  // This run's clear, once
  const uid = await readRunPlayer(transaction, run.id);
  const payKey = `${run.ref.key}:${run.ref.windowAt}:clear`;
  const cleared = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${payKey}, ${run.ref.windowAt})
    on conflict do nothing
    returning 1
  `;

  // A clear asked again: this run's own clear set the gift marker beside
  // its clear marker, so the gift is named again for an answer that was lost
  if (cleared.length === 0) {
    const gave = await transaction`
      select 1 from dungeon_paid
      where generation = ${WORLD_GENERATION} and player = ${uid} and pay_key = ${`${payKey}:gift`}
    `;

    return gave.length > 0 ? { gold: 0, gift: PARTNERS[partner].gift } : undefined;
  }

  // The gift, once per account and partner, whichever of their gates it was
  const gifted = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${getTrailGiftKey(partner)}, 0)
    on conflict do nothing
    returning 1
  `;

  if (gifted.length > 0) {
    // Tied to this run's clear, so its retry names the gift again
    await transaction`
      insert into dungeon_paid (generation, player, pay_key, window_at)
      values (${WORLD_GENERATION}, ${uid}, ${`${payKey}:gift`}, ${run.ref.windowAt})
      on conflict do nothing
    `;
    return payGift(uid, run, partner, transaction);
  }

  // A little gold instead, Luck Incense applied, through the fights' own reason
  const gold = context.boostGold(
    payKey,
    rollStopGold(`${payKey}:purse:${uid}`, COMPANION_TRAINER_GOLD),
  );

  await moveGoldIn(transaction, uid, gold, 'dungeon-reward');
  return { gold };
}

/**
 * Whether the partner at a trail gate has already given the player
 * their gift. False at a key that names no trail gate
 */
export async function hasTrailGift(uid: string, key: string): Promise<boolean> {
  const partner = findKeyPartner(key);

  if (partner == null) {
    return false;
  }

  const rows = await getSql()`
    select 1 from dungeon_paid
    where generation = ${WORLD_GENERATION} and player = ${uid}
      and pay_key = ${getTrailGiftKey(partner)}
  `;

  return rows.length > 0;
}

/** Register the trail's rosters, its partner and its hooks. Called once, by `dungeon-kinds.ts` */
export default function registerCompanionTrail(): void {
  registerDungeonKind(DungeonKind.CompanionTrail, {
    roster: listTrailRoster,
    allies: listTrailAllies,
    describeFoe: describeTrailFoe,
    onFoeWon: healAfterWin,
    onCleared: payTrailClear,
  });
}
