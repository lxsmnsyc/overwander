import { requireReader, requireUid } from '../server/auth';
import check, {
  DUNGEON_GATE,
  DUNGEON_PARTY,
  DUNGEON_RENTED,
  ID,
  ID_BATCH,
  MAYBE_GAME_ID,
  RUN_START,
  TOKEN,
} from '../server/validate';
import {
  advanceDungeonRun as advanceOnServer,
  claimDungeonStash as claimOnServer,
  dropDungeonRun as dropOnServer,
  failDungeonRun as failOnServer,
  leaveDungeonRun as leaveOnServer,
  openDungeonRun as openOnServer,
  readDungeonRun as readOnServer,
  readDungeonStart as readStartFloorOnServer,
} from '../server/dungeons';
import {
  clearDungeonRunAndReward as clearOnServer,
  settleDungeonFight as settleOnServer,
  startDungeonFight as startOnServer,
} from '../server/dungeon-fights';
import { readDungeonGates as gatesOnServer } from '../server/dungeon-gates';
import { readHallOfFame as fameOnServer } from '../server/dungeon-elite-four';
import { hasTrailGift as giftOnServer } from '../server/dungeon-trail';
import type { HallOfFameEntry } from '../data/overworld/dungeon-elite-four';
import type {
  DungeonClearAnswer,
  DungeonFightResult,
  DungeonFightStart,
  DungeonFoeBeaten,
  DungeonGate,
  DungeonRef,
  DungeonRunRecord,
  DungeonStashPrize,
  GateRead,
} from '../model/dungeon-record';
import { readOnly } from './server-calls';
import getIdToken from './session';

export type {
  DungeonClearAnswer,
  DungeonFightResult,
  DungeonFightStart,
  DungeonRef,
  DungeonRunRecord,
  DungeonStashPrize,
} from '../model/dungeon-record';
/**
 * As many gates as one read asks after, which the server's check
 * allows. Gates past the cap are left out of the read, so they stay
 * Open until a later read asks after them
 */
export const GATE_READ_LIMIT = 50;

/**
 * Dungeon runs as the browser sees them. Every one of these is a thin
 * wrapper over [`src/server/dungeons.ts`](../server/dungeons.ts): the
 * window, the party lock and whether a run may climb, clear or claim
 * are the server's to decide against its own clock and the floor it
 * derives from the run's seed
 */

/** The entrance alone: the server reads the window off its own clock */
function toGate(ref: DungeonRef): DungeonGate {
  return { kind: ref.kind, key: ref.key, cell: ref.cell };
}

/**
 * Open a run at an entrance with a party, which stays locked until the
 * run ends. `from: 'start'` opens on floor 1 whatever floor the kind
 * would start the player on. Resolves the run, `'cleared'`, `'busy'`,
 * `'barred'` (the kind's lock check refuses the player) or `'locked'`
 * (a catch is busy)
 */
export async function openDungeonRun(
  ref: DungeonRef,
  party: string[],
  partner?: number,
  from?: 'start',
): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy' | 'barred'> {
  return openRunOnServer(await getIdToken(), toGate(ref), party, partner ?? null, from ?? null);
}

async function openRunOnServer(
  token: string,
  ref: DungeonGate,
  party: string[],
  partner: number | null,
  from: 'start' | null,
): Promise<DungeonRunRecord | 'cleared' | 'locked' | 'busy' | 'barred'> {
  'use server';
  check(TOKEN, token);
  check(DUNGEON_GATE, ref);
  check(DUNGEON_PARTY, party);
  check(MAYBE_GAME_ID, partner);
  check(RUN_START, from);
  return openOnServer(await requireUid(token), ref, party, partner, Date.now(), from ?? undefined);
}

/**
 * The floor a fresh run at this entrance would start on, counted from 0:
 * above 0 at a League gate once the player has walked its Victory Road
 */
export async function readDungeonStart(ref: DungeonRef): Promise<number> {
  return readStartOnServer(await getIdToken(), toGate(ref));
}

async function readStartOnServer(token: string, ref: DungeonGate): Promise<number> {
  'use server';
  check(TOKEN, token);
  check(DUNGEON_GATE, ref);
  return readStartFloorOnServer(await requireReader(token), ref);
}
readOnly(readStartOnServer);

/**
 * The player's active run at an entrance whatever its window,
 * otherwise their last run there this window, or null
 */
export async function readDungeonRun(ref: DungeonRef): Promise<DungeonRunRecord | null> {
  return readRunOnServer(await getIdToken(), toGate(ref));
}

async function readRunOnServer(token: string, ref: DungeonGate): Promise<DungeonRunRecord | null> {
  'use server';
  check(TOKEN, token);
  check(DUNGEON_GATE, ref);
  return readOnServer(await requireReader(token), ref, Date.now());
}
readOnly(readRunOnServer);

/**
 * How the player stands with the gates of a board, by entrance key:
 * cleared in the current window, or locked by its kind, with the shared
 * window the server read them in. A gate left out of the answer is open
 */
export async function readDungeonGates(keys: string[]): Promise<GateRead> {
  return readGatesOnServer(await getIdToken(), keys.slice(0, GATE_READ_LIMIT));
}

async function readGatesOnServer(token: string, keys: string[]): Promise<GateRead> {
  'use server';
  check(TOKEN, token);
  check(ID_BATCH, keys);
  return gatesOnServer(await requireReader(token), keys, Date.now());
}
readOnly(readGatesOnServer);

/**
 * Who cleared the League tower at this gate in the current window, first
 * clear first. Empty for any other kind of dungeon
 */
export async function readHallOfFame(ref: DungeonRef): Promise<HallOfFameEntry[]> {
  return readFameOnServer(await getIdToken(), toGate(ref));
}

async function readFameOnServer(token: string, ref: DungeonGate): Promise<HallOfFameEntry[]> {
  'use server';
  check(TOKEN, token);
  check(DUNGEON_GATE, ref);
  await requireReader(token);
  return fameOnServer(ref.key, Date.now());
}
readOnly(readFameOnServer);

/**
 * Whether the partner at a Companion Trail gate has already given the
 * player their gift, so the gate greets them as an old friend
 */
export async function readTrailGift(ref: DungeonRef): Promise<boolean> {
  return readGiftOnServer(await getIdToken(), toGate(ref));
}

async function readGiftOnServer(token: string, ref: DungeonGate): Promise<boolean> {
  'use server';
  check(TOKEN, token);
  check(DUNGEON_GATE, ref);
  return giftOnServer(await requireReader(token), ref.key);
}
readOnly(readGiftOnServer);

/** Climb one floor, once the stairs' guard is beaten */
export async function advanceDungeonRun(runId: string): Promise<DungeonClearAnswer | 'refused'> {
  return advanceRunOnServer(await getIdToken(), runId);
}

async function advanceRunOnServer(
  token: string,
  runId: string,
): Promise<DungeonClearAnswer | 'refused'> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  return advanceOnServer(await requireUid(token), runId, Date.now());
}

/** Fall to the floor below, as a cracked floor drops the walker; the run goes on */
export async function dropDungeonRun(runId: string): Promise<DungeonRunRecord | 'refused'> {
  return dropRunOnServer(await getIdToken(), runId);
}

async function dropRunOnServer(
  token: string,
  runId: string,
): Promise<DungeonRunRecord | 'refused'> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  return dropOnServer(await requireUid(token), runId, Date.now());
}

/** End a run as lost; the entrance may be opened again from floor 0 this window */
export async function failDungeonRun(runId: string): Promise<DungeonRunRecord> {
  return failRunOnServer(await getIdToken(), runId);
}

async function failRunOnServer(token: string, runId: string): Promise<DungeonRunRecord> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  return failOnServer(await requireUid(token), runId, Date.now());
}

/** Clear a run, once the boss on its last floor is beaten */
export async function clearDungeonRun(runId: string): Promise<DungeonClearAnswer | 'refused'> {
  return clearRunOnServer(await getIdToken(), runId);
}

async function clearRunOnServer(
  token: string,
  runId: string,
): Promise<DungeonClearAnswer | 'refused'> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  return clearOnServer(await requireUid(token), runId, Date.now());
}

/** Walk out of a run; the party is freed and the window stays open */
export async function leaveDungeonRun(runId: string): Promise<void> {
  return leaveRunOnServer(await getIdToken(), runId);
}

async function leaveRunOnServer(token: string, runId: string): Promise<void> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  return leaveOnServer(await requireUid(token), runId, Date.now());
}

/** Open a stash on the run's floor, once per window */
export async function claimDungeonStash(
  runId: string,
  stashId: string,
): Promise<DungeonStashPrize | 'taken' | 'refused'> {
  return claimStashOnServer(await getIdToken(), runId, stashId);
}

async function claimStashOnServer(
  token: string,
  runId: string,
  stashId: string,
): Promise<DungeonStashPrize | 'taken' | 'refused'> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  check(ID, stashId);
  return claimOnServer(await requireUid(token), runId, stashId, Date.now());
}

/**
 * Start a fight with a foe on the run's floor, with the run's own party.
 * A fight already going with that foe is handed back
 */
export async function startDungeonFight(
  runId: string,
  foeId: string,
  rented?: number[],
): Promise<DungeonFightStart | DungeonFoeBeaten | 'refused' | 'beaten'> {
  return startFightOnServer(await getIdToken(), runId, foeId, rented ?? []);
}

async function startFightOnServer(
  token: string,
  runId: string,
  foeId: string,
  rented: number[],
): Promise<DungeonFightStart | DungeonFoeBeaten | 'refused' | 'beaten'> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  check(ID, foeId);
  check(DUNGEON_RENTED, rented);
  return startOnServer(await requireUid(token), runId, foeId, rented, Date.now());
}

/**
 * Settle a dungeon fight from its battle: a win marks the foe beaten and
 * pays its purse once per window, anything else fails the run
 */
export async function settleDungeonFight(
  runId: string,
  foeId: string,
  battleId: string,
): Promise<DungeonFightResult> {
  return settleFightOnServer(await getIdToken(), runId, foeId, battleId);
}

async function settleFightOnServer(
  token: string,
  runId: string,
  foeId: string,
  battleId: string,
): Promise<DungeonFightResult> {
  'use server';
  check(TOKEN, token);
  check(ID, runId);
  check(ID, foeId);
  check(ID, battleId);
  return settleOnServer(await requireUid(token), runId, foeId, battleId, Date.now());
}
