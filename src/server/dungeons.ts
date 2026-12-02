import 'server-only';
import type { ItemStack } from '../data/overworld/item-pool';
import { asCaughtPokemon } from '../model/caught-record';
import {
  type DungeonClearAnswer,
  type DungeonGate,
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  type DungeonStashPrize,
  HIDEOUT_CLOSED,
  RUN_IDLE_LIMIT,
  RUN_PARTY_LIMIT,
  asDungeonRunRecord,
  canReopenRun,
  getDungeonWindow,
  getSharedWindow,
  isRunLive,
  readDungeonKey,
} from '../model/dungeon-record';
import { isFainted } from '../model/health';
import { Metric } from '../model/quest-record';
import { ITEM_STACKS } from '../model/stacks';
import { refuse } from '../model/refusal';
import getWorld, { WORLD_GENERATION } from '../overworld/current';
import { findDungeonEntrance, hasDungeonEntrance } from '../overworld/dungeon/entrances';
import type { Floor, FloorStash } from '../overworld/dungeon/floor';
import mapLegacyRun from '../overworld/dungeon/legacy';
import { drawRunFloor, getRunFloorVersion } from '../overworld/dungeon/run-floor';
import { findKeyPartner } from '../overworld/npcs/partners';
import createOverworld from '../overworld/setup';
import { WORLD_MAX, WORLD_MIN } from '../overworld/world';
import { isEggRecord, isGuardedRecord } from './catch-fields';
import { readCaughtMany } from './caught-io';
import { type Sql, type Tx, getSql, jsonOf, newDocId, tx } from './db';
import { grantStacksIn } from './stacks';
import { isDungeonBarred } from './dungeon-gates';
import loadDungeonKinds from './dungeon-kinds';
import {
  type DungeonClearContext,
  findDungeonKindSpec,
  findDungeonStart,
} from './dungeon-registry';
import resolveBuddy from './buddy';
import { isCatchLocked } from './locks';
import { bumpProgress } from './quest-progress';
import { isAnyCatchQueued } from './raids';
import { asNumber, asString, asStringArray } from './read';

export { type DungeonStartFloor, registerDungeonStart } from './dungeon-registry';

/**
 * Dungeon runs, written with admin credentials.
 *
 * A run is one player's climb through one entrance, keyed by the
 * window it opened in and kept in it until it ends: the window
 * turning over never ends a run. It locks the party it was opened
 * with (`caught.dungeon_run`) until it fails, clears, is left or is
 * swept, and it moves only when the server can check the move against
 * the floor it derives from the run's seed: a guard beaten before
 * the stairs, a boss before the clear, a stash that is really there.
 * The browser plays the puzzles and the server never checks them.
 *
 * The window and every idle check read the server's clock, passed in
 * as `now` by the server functions in `src/auth/dungeon.ts`.
 */

/** What a stash on a kind's floor holds; nothing for a kind with no roll */
export type DungeonStashRoll = (run: DungeonRunRecord, stash: FloorStash) => ItemStack[];

const STASH_ROLLS = new Map<DungeonKind, DungeonStashRoll>();

/** How long ended runs and window markers are kept after their window, for a late read */
const DUNGEON_SWEEP_KEEP = 24 * 60 * 60 * 1000;

/** How many derived floors are kept, since a run asks for its floor on every move */
const FLOOR_CACHE_LIMIT = 64;

const FLOORS = new Map<string, Floor>();

/** The registration the kept floors were drawn under */
let floorsVersion = -1;

/**
 * Register what a kind's stashes hold. How its floors are drawn is
 * `registerRunFloor` in `src/overworld/dungeon/run-floor.ts`, which the
 * browser reads too
 */
export function registerDungeonStash(kind: DungeonKind, roll: DungeonStashRoll): void {
  STASH_ROLLS.set(kind, roll);
}

/**
 * The floor a run stands on: `drawRunFloor`, kept, since a run asks
 * for its floor on every move. A new floor registration drops the kept ones
 */
export function getRunFloor(run: DungeonRunRecord): Floor {
  if (floorsVersion !== getRunFloorVersion()) {
    FLOORS.clear();
    floorsVersion = getRunFloorVersion();
  }

  const id = `${run.ref.kind}:${run.seedKey}:${run.floor}`;
  const kept = FLOORS.get(id);

  if (kept != null) {
    return kept;
  }

  // The oldest floor goes first once the cache is full; a Map keeps
  // insertion order, so that is the first key
  const floor = drawRunFloor(run);

  if (FLOORS.size >= FLOOR_CACHE_LIMIT) {
    const oldest = FLOORS.keys().next();

    if (oldest.done !== true) {
      FLOORS.delete(oldest.value);
    }
  }
  FLOORS.set(id, floor);
  return floor;
}

/** A stored run row in the record shape */
function readRunRow(row: Record<string, unknown>): DungeonRunRecord {
  const partner: unknown = row.partner;

  // A row stored on an old League or Summit floor is read as the new floors name it, never rewritten
  return mapLegacyRun(
    asDungeonRunRecord({
      id: row.id,
      ref: { kind: row.kind, key: row.key, cell: row.cell, windowAt: asNumber(row.window_at) },
      floor: row.floor,
      status: row.status,
      party: asStringArray(row.party),
      partner: partner == null ? null : asNumber(partner),
      startedAt: asNumber(row.started_at),
      updatedAt: asNumber(row.updated_at),
      beaten: asStringArray(row.beaten),
    }),
  );
}

/**
 * The run by id, for the player who owns it. A run that is missing or
 * belongs to somebody else refuses alike, so a guessed id says nothing.
 * Fights read it from `src/server/dungeon-fights.ts`
 */
export async function readOwnRun(
  sql: Sql | Tx,
  uid: string,
  runId: string,
  lock: boolean,
): Promise<DungeonRunRecord> {
  const rows = lock
    ? await sql`
        select * from dungeon_runs
        where generation = ${WORLD_GENERATION} and id = ${runId} for update
      `
    : await sql`select * from dungeon_runs where generation = ${WORLD_GENERATION} and id = ${runId}`;
  const row = rows.at(0);

  if (row == null || asString(row.player) !== uid) {
    throw refuse('not-yours');
  }
  return readRunRow(row);
}

/** End a run and free the party it held */
async function endRun(
  transaction: Tx,
  run: DungeonRunRecord,
  status: 'failed' | 'cleared' | 'left',
  now: number,
): Promise<DungeonRunRecord> {
  await transaction`
    update dungeon_runs set status = ${status}, updated_at = ${now}
    where generation = ${WORLD_GENERATION} and id = ${run.id}
  `;
  await transaction`update caught set dungeon_run = null where dungeon_run = ${run.id}`;
  return { ...run, status, updatedAt: now };
}

/**
 * A run that has gone idle, ended as the sweep would end it. Answers
 * whether it was
 */
async function endIfStale(transaction: Tx, run: DungeonRunRecord, now: number): Promise<boolean> {
  if (run.status !== 'active' || isRunLive(run, now)) {
    return false;
  }
  await endRun(transaction, run, 'left', now);
  return true;
}

/**
 * The entrance a ref names, checked against the key it carries: the
 * key must be this world's, of this kind and at this cell
 */
function checkRef(ref: DungeonGate): void {
  const parts = readDungeonKey(ref.key);

  if (
    parts == null ||
    parts.generation !== WORLD_GENERATION ||
    parts.kind !== ref.kind ||
    parts.cell !== ref.cell ||
    parts.chunkX < WORLD_MIN ||
    parts.chunkX > WORLD_MAX ||
    parts.chunkY < WORLD_MIN ||
    parts.chunkY > WORLD_MAX
  ) {
    throw refuse('invalid');
  }
}

/**
 * The player's run at an entrance: the active one, whatever window it
 * opened in, or else the last one of this window, or null. A run that
 * started in an earlier window and ended says nothing about this one
 */
async function readLastRun(
  sql: Sql | Tx,
  uid: string,
  key: string,
  windowAt: number,
): Promise<DungeonRunRecord | null> {
  const rows = await sql`
    select * from dungeon_runs
    where generation = ${WORLD_GENERATION} and player = ${uid} and key = ${key}
      and (status = 'active' or window_at = ${windowAt})
    order by status = 'active' desc, started_at desc, id desc
    limit 1
  `;
  const row = rows.at(0);

  return row == null ? null : readRunRow(row);
}

/**
 * Open a run at an entrance with a party, locking the party in the
 * same transaction. The window is the server's, never the caller's.
 *
 * Resolves the run, `'cleared'` when this window's run is already
 * cleared, `'busy'` when a run here is still going, `'barred'` when
 * the kind's lock check refuses the player (`registerDungeonLock`), or
 * `'locked'` when a pokemon in the party is fighting, waiting in a
 * lobby or held by another run. A party that is not the player's, holds an egg or a
 * guarded pokemon, or has nobody standing is refused
 */
export async function openDungeonRun(
  uid: string,
  ref: DungeonGate,
  party: string[],
  partner: number | null,
  now: number,
  from?: 'start',
): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy' | 'barred'> {
  // The shape of the call: a real entrance key, a party of one to six
  // with nobody twice, and a partner only on the Companion Trail
  checkRef(ref);
  if (
    party.length === 0 ||
    party.length > RUN_PARTY_LIMIT ||
    new Set(party).size !== party.length
  ) {
    throw refuse('invalid');
  }
  if ((partner != null) !== (ref.kind === DungeonKind.CompanionTrail)) {
    throw refuse('invalid');
  }
  // A kind may lock fewer than six, as the Frontier's houses fight three a side
  loadDungeonKinds();
  if (party.length > (findDungeonKindSpec(ref.kind)?.partyLimit?.(ref.key) ?? RUN_PARTY_LIMIT)) {
    throw refuse('invalid');
  }

  // A kind that resolves its entrances opens only where one stands, and
  // where it stands open in this window: a hideout whose cell rolled none
  // is told apart, since the player's board was right a moment ago
  if (hasDungeonEntrance(ref.kind) && findDungeonEntrance(getWorld(), ref, now) == null) {
    throw refuse(
      'invalid',
      findDungeonEntrance(getWorld(), ref) == null ? {} : { detail: HIDEOUT_CLOSED },
    );
  }
  // A trail opens only with the partner who stands at its gate
  if (ref.kind === DungeonKind.CompanionTrail && findKeyPartner(ref.key) !== partner) {
    throw refuse('invalid');
  }

  // A kind that asks for a badge case or a title turns the player away
  // before anything is touched
  if (await isDungeonBarred(getSql(), uid, ref.kind, ref.key)) {
    return 'barred';
  }

  // Runs the player walked out of end first, so their parties and
  // their place at this gate are free again
  await endStaleRuns(uid, now);

  // A pokemon waiting in a raid or duel lobby is spoken for
  if (await isAnyCatchQueued(uid, party)) {
    return 'locked';
  }

  const windowAt = getDungeonWindow(ref.kind, now);
  const opened: DungeonRef = { kind: ref.kind, key: ref.key, cell: ref.cell, windowAt };

  return tx(async (transaction) => {
    // The active run here, from any window, or else this window's last
    // run decides whether another may open
    const last = await readLastRun(transaction, uid, ref.key, windowAt);
    const reopen = canReopenRun(last, now);

    if (reopen !== 'open') {
      return reopen;
    }

    // Every pokemon must be the player's, out of the box's guard, not
    // an egg and not held by a fight or another run; at least one must
    // be standing
    const found = await readCaughtMany(transaction, party, true, []);
    let standing = false;

    for (const id of party) {
      const caught = found.get(id);

      if (caught?.owner !== uid) {
        throw refuse('not-yours');
      }
      if (isEggRecord(caught) || isGuardedRecord(caught)) {
        throw refuse('invalid');
      }
      if (isCatchLocked(caught)) {
        return 'locked';
      }
      if (!isFainted(asCaughtPokemon(caught))) {
        standing = true;
      }
    }
    if (!standing) {
      throw refuse('invalid');
    }

    // Where the climb starts: floor 0 when the player asks for the
    // start, else the kind's own start floor, else floor 0
    loadDungeonKinds();

    const floor =
      from === 'start' ? 0 : ((await findDungeonStart(ref.kind)?.(transaction, uid, ref)) ?? 0);

    // The partial unique index keeps one active run per entrance even
    // when two opens race; the loser finds the winner's run
    const id = newDocId();
    const inserted = await transaction`
      insert into dungeon_runs
        (id, player, key, kind, cell, window_at, floor, status, party, partner, beaten,
         started_at, updated_at, generation)
      values
        (${id}, ${uid}, ${ref.key}, ${ref.kind}, ${ref.cell}, ${windowAt}, ${floor}, 'active',
         ${jsonOf(transaction, party)}, ${partner}, ${jsonOf(transaction, [])}, ${now}, ${now},
         ${WORLD_GENERATION})
      on conflict (generation, player, key) where status = 'active' do nothing
      returning id
    `;

    if (inserted.length === 0) {
      return 'busy';
    }
    await transaction`update caught set dungeon_run = ${id} where id in ${transaction(party)}`;

    return asDungeonRunRecord({
      id,
      ref: opened,
      floor,
      status: 'active',
      party,
      partner,
      startedAt: now,
      updatedAt: now,
      beaten: [],
    });
  });
}

/**
 * The floor a fresh run at this entrance would start on for the player,
 * such as the League tower's landing once Victory Road is walked. The
 * entrance form offers the start (floor 0) beside it when it is above 0
 */
export async function readDungeonStart(uid: string, ref: DungeonGate): Promise<number> {
  checkRef(ref);
  loadDungeonKinds();
  return (await findDungeonStart(ref.kind)?.(getSql(), uid, ref)) ?? 0;
}

/**
 * The player's active run at an entrance, whatever window it opened
 * in, or else their last run there this window, or null. A run still
 * marked active that has gone idle reads as left, which is what the
 * sweep will make it
 */
export async function readDungeonRun(
  uid: string,
  ref: DungeonGate,
  now: number,
): Promise<DungeonRunRecord | null> {
  checkRef(ref);

  const run = await readLastRun(getSql(), uid, ref.key, getDungeonWindow(ref.kind, now));

  if (run == null) {
    return null;
  }
  return run.status === 'active' && !isRunLive(run, now) ? { ...run, status: 'left' } : run;
}

/** How many foes of a tier stand on the floor, and how many of them the run has beaten */
function countTier(
  run: DungeonRunRecord,
  floor: Floor,
  tier: 'guard' | 'boss',
): { placed: number; beaten: number } {
  const count = { placed: 0, beaten: 0 };

  for (const foe of floor.foes) {
    if (foe.tier === tier) {
      count.placed += 1;
      if (run.beaten.includes(foe.id)) {
        count.beaten += 1;
      }
    }
  }
  return count;
}

/**
 * Climb to the next floor. Only a live run on a floor with stairs
 * climbs, and only once every guard on it is beaten (a floor with no
 * guard lets the player straight up). Answers the run on its new
 * floor, with what reaching it paid when the kind's climb hook paid
 * anything (the Endless Stair's milestones)
 */
export async function advanceDungeonRun(
  uid: string,
  runId: string,
  now: number,
): Promise<DungeonClearAnswer | 'refused'> {
  // The buddy is a question of its own, asked before the climb's
  // transaction opens, so a climb that pays is boosted as a purse is
  const buddy = await resolveBuddy(uid);
  const overworld = createOverworld(uid, buddy);
  const context: DungeonClearContext = {
    uid,
    buddy,
    boostGold: (payKey, base) => overworld.checkGoldReward(payKey, base),
  };
  const climbed = await tx(async (transaction): Promise<DungeonClearAnswer | 'refused'> => {
    const run = await readOwnRun(transaction, uid, runId, true);

    if (run.status !== 'active' || (await endIfStale(transaction, run, now))) {
      return 'refused';
    }

    const floor = getRunFloor(run);
    const guards = countTier(run, floor, 'guard');

    if (floor.stairs == null || guards.beaten < guards.placed) {
      return 'refused';
    }
    await transaction`
      update dungeon_runs
      set floor = ${run.floor + 1}, beaten = ${jsonOf(transaction, [])}, updated_at = ${now}
      where generation = ${WORLD_GENERATION} and id = ${run.id}
    `;

    // The kind's hook sees the run on its new floor, on this transaction
    const moved = { ...run, floor: run.floor + 1, beaten: [], updatedAt: now };

    loadDungeonKinds();

    const prize = await findDungeonKindSpec(run.ref.kind)?.onClimbed?.(moved, transaction, context);

    return prize == null ? moved : { ...moved, prize };
  });

  // The gold a climb paid counts as earned once it has landed
  if (climbed !== 'refused' && climbed.prize != null && climbed.prize.gold > 0) {
    await bumpProgress(uid, [[Metric.GoldEarned, 0, climbed.prize.gold]]);
  }
  return climbed;
}

/**
 * Fall to the floor below (the floor number minus one), as a cracked floor drops the walker. The run
 * stays live and its party stays locked: only the floor moves, one down
 * and never below 0, and a floor 0 answers the run as it stands. No foe
 * is un-beaten (the guards of the floor fallen to are added, since the
 * stairs were climbed past them), and nothing is paid, so the climb
 * back up pays what it pays as any other climb. A run that is not live
 * is `'refused'`
 */
export async function dropDungeonRun(
  uid: string,
  runId: string,
  now: number,
): Promise<DungeonRunRecord | 'refused'> {
  return tx(async (transaction): Promise<DungeonRunRecord | 'refused'> => {
    const run = await readOwnRun(transaction, uid, runId, true);

    if (run.status !== 'active' || (await endIfStale(transaction, run, now))) {
      return 'refused';
    }
    if (run.floor === 0) {
      return run;
    }

    const below = getRunFloor({ ...run, floor: run.floor - 1 });
    const beaten = [...run.beaten];

    for (const foe of below.foes) {
      if (foe.tier === 'guard' && !beaten.includes(foe.id)) {
        beaten.push(foe.id);
      }
    }
    await transaction`
      update dungeon_runs
      set floor = ${run.floor - 1}, beaten = ${jsonOf(transaction, beaten)}, updated_at = ${now}
      where generation = ${WORLD_GENERATION} and id = ${run.id}
    `;
    return { ...run, floor: run.floor - 1, beaten, updatedAt: now };
  });
}

/**
 * End a run as lost: a fight went against the party, or the player
 * gave up. The window stays open, so the entrance may be opened again
 * from floor 0. A run already ended is answered as it stands
 */
export async function failDungeonRun(
  uid: string,
  runId: string,
  now: number,
): Promise<DungeonRunRecord> {
  return tx(async (transaction) => {
    const run = await readOwnRun(transaction, uid, runId, true);

    return run.status === 'active' ? endRun(transaction, run, 'failed', now) : run;
  });
}

/**
 * Clear a run: only a live run on its last floor, with every boss on
 * that floor beaten. The first clear of the entrance is kept for the
 * prizes paid once per account
 */
export async function clearDungeonRun(
  uid: string,
  runId: string,
  now: number,
): Promise<DungeonRunRecord | 'refused'> {
  return tx(async (transaction) => {
    const run = await readOwnRun(transaction, uid, runId, true);

    if (run.status !== 'active' || (await endIfStale(transaction, run, now))) {
      return 'refused';
    }

    const floor = getRunFloor(run);
    const bosses = countTier(run, floor, 'boss');

    if (floor.stairs != null || bosses.placed === 0 || bosses.beaten < bosses.placed) {
      return 'refused';
    }
    await transaction`
      insert into dungeon_clears (generation, player, key, first_at)
      values (${WORLD_GENERATION}, ${uid}, ${run.ref.key}, ${now})
      on conflict do nothing
    `;
    return endRun(transaction, run, 'cleared', now);
  });
}

/** Walk out of a run. The party is freed and the window stays open */
export async function leaveDungeonRun(uid: string, runId: string, now: number): Promise<void> {
  await tx(async (transaction) => {
    const run = await readOwnRun(transaction, uid, runId, true);

    if (run.status === 'active') {
      await endRun(transaction, run, 'left', now);
    }
  });
}

/**
 * Open a stash on the run's floor. Each stash pays once per window,
 * whichever run of the window reaches it, so a run restarted after a
 * loss finds it `'taken'`. A stash the floor does not hold, or a run
 * that is not live, is `'refused'`
 */
export async function claimDungeonStash(
  uid: string,
  runId: string,
  stashId: string,
  now: number,
): Promise<DungeonStashPrize | 'taken' | 'refused'> {
  return tx(async (transaction) => {
    const run = await readOwnRun(transaction, uid, runId, true);

    if (run.status !== 'active' || (await endIfStale(transaction, run, now))) {
      return 'refused';
    }

    let stash: FloorStash | null = null;

    for (const placed of getRunFloor(run).stashes) {
      if (placed.id === stashId) {
        stash = placed;
        break;
      }
    }
    if (stash == null) {
      return 'refused';
    }

    // The marker is the whole claim: the entrance, the window and the
    // stash, which names its floor and room
    const marked = await transaction`
      insert into dungeon_paid (generation, player, pay_key, window_at)
      values (${WORLD_GENERATION}, ${uid}, ${`${run.seedKey}:${stash.id}`}, ${run.ref.windowAt})
      on conflict do nothing
      returning 1
    `;

    if (marked.length === 0) {
      return 'taken';
    }

    // The kind decides what the stash holds, and the bag takes it in
    // the marker's transaction, so a claim pays exactly once
    const items = STASH_ROLLS.get(run.ref.kind)?.(run, stash) ?? [];
    const granted: [ItemStack['item'], number][] = [];

    for (const stack of items) {
      granted.push([stack.item, stack.amount]);
    }
    if (granted.length > 0) {
      await grantStacksIn(transaction, ITEM_STACKS, uid, granted);
    }
    await transaction`
      update dungeon_runs set updated_at = ${now}
      where generation = ${WORLD_GENERATION} and id = ${run.id}
    `;
    return { stash: stash.id, items };
  });
}

/**
 * Mark a foe on the run's floor beaten, for dungeon-fights to call
 * when it settles a won fight. Resolves the run, or `'refused'` when
 * the run is not live or the foe does not stand on its floor
 */
export async function markDungeonFoeBeaten(
  uid: string,
  runId: string,
  foeId: string,
  now: number,
): Promise<DungeonRunRecord | 'refused'> {
  const marked = await tx(async (transaction) =>
    markDungeonFoeBeatenIn(transaction, uid, runId, foeId, now),
  );

  return marked === 'refused' ? marked : marked.run;
}

/**
 * `markDungeonFoeBeaten` inside the caller's transaction, with the run
 * row locked until it commits. `added` says whether this call is the
 * one that marked the foe, so whatever a win pays rides on it once
 */
export async function markDungeonFoeBeatenIn(
  transaction: Tx,
  uid: string,
  runId: string,
  foeId: string,
  now: number,
): Promise<{ run: DungeonRunRecord; added: boolean } | 'refused'> {
  const run = await readOwnRun(transaction, uid, runId, true);

  if (run.status !== 'active' || (await endIfStale(transaction, run, now))) {
    return 'refused';
  }

  let standing = false;

  for (const foe of getRunFloor(run).foes) {
    if (foe.id === foeId) {
      standing = true;
      break;
    }
  }
  if (!standing) {
    return 'refused';
  }
  if (run.beaten.includes(foeId)) {
    return { run, added: false };
  }

  const beaten = [...run.beaten, foeId];

  await transaction`
    update dungeon_runs set beaten = ${jsonOf(transaction, beaten)}, updated_at = ${now}
    where generation = ${WORLD_GENERATION} and id = ${run.id}
  `;
  return { run: { ...run, beaten, updatedAt: now }, added: true };
}

/** Whether the player has ever cleared this entrance */
export async function hasClearedDungeon(uid: string, key: string): Promise<boolean> {
  const rows = await getSql()`
    select 1 from dungeon_clears
    where generation = ${WORLD_GENERATION} and player = ${uid} and key = ${key}
  `;

  return rows.length > 0;
}

/**
 * End the active runs a filter picks that are idle past the limit,
 * freeing their parties. A run's window turning over never ends it.
 * Resolves how many ended
 */
async function endStaleRuns(player: string | null, now: number): Promise<number> {
  const idleSince = now - RUN_IDLE_LIMIT;

  return tx(async (transaction) => {
    const ended = await transaction`
      update dungeon_runs set status = 'left', updated_at = ${now}
      where generation = ${WORLD_GENERATION} and status = 'active'
        ${player == null ? transaction`` : transaction`and player = ${player}`}
        and updated_at < ${idleSince}
      returning id
    `;
    const ids: string[] = [];

    for (const row of ended) {
      ids.push(asString(row.id));
    }
    if (ids.length > 0) {
      await transaction`update caught set dungeon_run = null where dungeon_run in ${transaction(ids)}`;
    }
    return ids.length;
  });
}

/**
 * The sweep: end every run idle past the limit and free its party,
 * then forget ended runs and stash markers from windows before the
 * last. A marker stays while one of the player's runs is still active
 * in its window, so a run that outlives its window cannot be paid
 * twice. The Endless Stair's markers are kept. Resolves how many runs
 * it ended
 */
export async function sweepDungeonRuns(now: number): Promise<number> {
  const ended = await endStaleRuns(null, now);
  const before = getSharedWindow(now) - DUNGEON_SWEEP_KEEP;
  const sql = getSql();

  await sql`
    delete from dungeon_runs
    where generation = ${WORLD_GENERATION} and status <> 'active'
      and kind <> ${DungeonKind.EndlessStair} and window_at < ${before}
  `;
  await sql`
    delete from dungeon_runs
    where generation = ${WORLD_GENERATION} and status <> 'active'
      and kind = ${DungeonKind.EndlessStair} and updated_at < ${now - DUNGEON_SWEEP_KEEP}
  `;
  await sql`
    delete from dungeon_paid as paid
    where paid.generation = ${WORLD_GENERATION} and paid.window_at > 0
      and paid.window_at < ${before}
      and not exists (
        select 1 from dungeon_runs as run
        where run.generation = paid.generation and run.player = paid.player
          and run.window_at = paid.window_at and run.status = 'active'
      )
  `;
  return ended;
}

/** The least time between two sweeps started from the window writes */
const SWEEP_EVERY = 5 * 60 * 1000;

let sweptAt = 0;

/**
 * Sweep, unless this server swept in the last few minutes. Called
 * where the server already turns windows over, so the sweep rides on
 * traffic and needs no timer of its own
 */
export async function sweepDungeonRunsSoon(now: number): Promise<void> {
  if (now - sweptAt < SWEEP_EVERY) {
    return;
  }
  sweptAt = now;
  await sweepDungeonRuns(now);
}
