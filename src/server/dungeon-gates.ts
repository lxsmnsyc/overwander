import 'server-only';
import type Awards from '../data/ids/awards';
import {
  DungeonKind,
  type GateAnswer,
  type GateRead,
  getSharedWindow,
  readDungeonKey,
} from '../model/dungeon-record';
import { WORLD_GENERATION } from '../overworld/current';
import { type Sql, type Tx, getSql } from './db';
import { asNumberArray, asStringArray } from './read';

/**
 * How the gates on a board stand for one player, read with admin
 * credentials. A gate is open unless the player cleared it in the
 * current window or its kind refuses them for now.
 *
 * A clear counts in its run's own window (`run.ref.windowAt`): a run
 * opened before the window turned and cleared after it leaves the new
 * window's gate open. The same lock checks bar `openDungeonRun`, so a
 * gate shown locked never opens
 */

/** What a kind's lock check is told about the player */
export interface DungeonAccount {
  /** Every award the player holds: badges, Elite Four marks, titles */
  awards: ReadonlySet<Awards>;
}

/** Whether the player may enter a kind's dungeon; false shows its gates locked */
export type DungeonLockCheck = (account: DungeonAccount) => boolean;

const LOCKS = new Map<DungeonKind, DungeonLockCheck>();

/**
 * Lock a kind's gates behind a check on the player's account, such as
 * the League's badge case. One check per kind
 */
export function registerDungeonLock(kind: DungeonKind, check: DungeonLockCheck): void {
  if (LOCKS.has(kind)) {
    throw new Error(`dungeon kind ${kind} already has a lock check`);
  }
  LOCKS.set(kind, check);
}

/** Forget every lock check, for tests */
export function resetDungeonLocks(): void {
  LOCKS.clear();
}

/** The player's account as the lock checks read it, from the rows a query returned */
function readAccount(awards: unknown): DungeonAccount {
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
  return { awards: new Set(asNumberArray(awards) as Awards[]) };
}

/**
 * Whether the kind's lock check refuses the player, which bars a run
 * there. False with no query when the kind has no check
 */
export async function isDungeonBarred(
  sql: Sql | Tx,
  uid: string,
  kind: DungeonKind,
): Promise<boolean> {
  const check = LOCKS.get(kind);

  if (check == null) {
    return false;
  }

  const rows = await sql`select array(select award from awards where player = ${uid}) as awards`;

  return !check(readAccount(rows.at(0)?.awards));
}

/**
 * The gates among `keys` that are not open for the player, and the
 * shared window they were read in, in one
 * query: the runs they cleared in each gate's current window and, when
 * any of the gates' kinds has a lock check, their awards. A key that
 * is malformed or of another generation answers nothing, so it stays
 * open. A refused lock wins over a clear
 */
export async function readDungeonGates(
  uid: string,
  keys: string[],
  now: number,
): Promise<GateRead> {
  const windowAt = getSharedWindow(now);
  const kinds = new Map<string, DungeonKind>();

  for (const key of keys) {
    const parts = readDungeonKey(key);

    if (parts?.generation === WORLD_GENERATION) {
      kinds.set(key, parts.kind);
    }
  }
  if (kinds.size === 0) {
    return { windowAt, gates: [] };
  }

  let locked = false;

  for (const kind of kinds.values()) {
    if (LOCKS.has(kind)) {
      locked = true;
    }
  }

  const sql = getSql();
  // Every kind shares the window but the Endless Stair, whose window is
  // always 0 (`getDungeonWindow`)
  const rows = await sql`
    select
      array(
        select distinct key from dungeon_runs
        where generation = ${WORLD_GENERATION} and player = ${uid} and status = 'cleared'
          and key = any(${[...kinds.keys()]})
          and window_at = case when kind = ${DungeonKind.EndlessStair} then 0::bigint
            else ${windowAt}::bigint end
      ) as cleared,
      ${locked ? sql`array(select award from awards where player = ${uid})` : sql`'{}'::smallint[]`} as awards
  `;
  const row = rows.at(0);
  const cleared = new Set(asStringArray(row?.cleared));
  const account = readAccount(row?.awards);
  const answers: [string, GateAnswer][] = [];

  for (const [key, kind] of kinds) {
    const check = LOCKS.get(kind);

    if (check != null && !check(account)) {
      answers.push([key, 'locked']);
    } else if (cleared.has(key)) {
      answers.push([key, 'cleared']);
    }
  }
  return { windowAt, gates: answers };
}
