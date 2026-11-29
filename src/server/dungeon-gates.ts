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
import loadDungeonKinds from './dungeon-kinds';
import { type DungeonAccount, findDungeonLock } from './dungeon-registry';
import { asNumberArray, asStringArray } from './read';

export {
  type DungeonAccount,
  type DungeonLockCheck,
  registerDungeonLock,
  resetDungeonLocks,
} from './dungeon-registry';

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
  key: string,
): Promise<boolean> {
  loadDungeonKinds();

  const check = findDungeonLock(kind);

  if (check == null) {
    return false;
  }

  const rows = await sql`select array(select award from awards where player = ${uid}) as awards`;

  return !check(readAccount(rows.at(0)?.awards), key);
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
  loadDungeonKinds();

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
    if (findDungeonLock(kind) != null) {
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
    const check = findDungeonLock(kind);

    if (check != null && !check(account, key)) {
      answers.push([key, 'locked']);
    } else if (cleared.has(key)) {
      answers.push([key, 'cleared']);
    }
  }
  return { windowAt, gates: answers };
}
