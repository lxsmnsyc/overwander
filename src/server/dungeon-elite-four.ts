import 'server-only';
import type Awards from '../data/ids/awards';
import {
  CHAMPION_LABEL,
  HALL_OF_FAME_LIMIT,
  type HallOfFameEntry,
  MEMBER_LABEL,
  type TowerLeague,
  createChampionParty,
  createMemberParty,
  createTrainerParty,
  getFloorMember,
} from '../data/overworld/dungeon-elite-four';
import { CHAMPION_NAMES, ELITE_MEMBER_NAMES } from '../data/overworld/experts';
import { getChampionTitle, getMemberMark } from '../data/overworld/dungeon-prizes';
import { getFoeSheet } from '../canvas/dungeon/look';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
  getSharedWindow,
  readDungeonKey,
} from '../model/dungeon-record';
import { Foe, Metric } from '../model/quest-record';
import type { Spawn } from '../overworld/chunk-snapshot';
import { WORLD_GENERATION } from '../overworld/current';
import {
  type DungeonFoe,
  type FoeFace,
  describeAceFoe,
  getFightPayKey,
} from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import findKeyTower from '../overworld/dungeon/towers';
import { type Tx, getSql } from './db';
import {
  type DungeonFoeWin,
  registerDungeonKind,
  registerDungeonLock,
  registerDungeonStart,
} from './dungeon-registry';
import { grantAwardIn, noteClearAwardIn, readClearAwardIn, readRunPlayer } from './dungeon-party';
import { readTowerStartFloor, recordVictoryRoad } from './dungeon-victory-road';
import { asNumber, asString } from './read';

/**
 * The League tower on the server: who each floor fields, what its wins
 * pay beyond gold, who may enter, where a climb starts, and the Hall of
 * Fame. `registerEliteFour` is called once by `dungeon-kinds.ts`, which
 * the fights, the gates and the runs ask before reading a registry.
 *
 * Gold is the fights' own (`DUNGEON_PURSES`): an ace 25k to 60k, a
 * member 50k to 110k, the Champion 150k to 300k. A member's mark and the
 * Champion's title are each paid once per tower and window, under a
 * `dungeon_paid` marker beside the purse's, and count on the shelf and
 * in the `Foe.EliteFour` and `Foe.Champion` quest counters as the old
 * single fights did.
 */

/** The tower a run climbs. A stored run was opened at a checked gate, so this throws only for a row written by hand */
function readRunTower(run: DungeonRunRecord): TowerLeague {
  const tower = findKeyTower(run.ref.key);

  if (tower == null) {
    throw new Error(`run ${run.id} stands at no League tower`);
  }
  return tower;
}

/** Who a tower foe fields, by its label and the floor it stands on */
function listTowerRoster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[] {
  const tower = readRunTower(run);
  const seed = `${run.seedKey}:${foe.id}`;

  if (foe.label === CHAMPION_LABEL) {
    return createChampionParty(tower.champion, seed);
  }

  // Below the landing an ace fields the league's first member's kind
  const member = getFloorMember(tower, run.floor) ?? tower.members[0];

  return foe.label === MEMBER_LABEL
    ? createMemberParty(member, seed)
    : createTrainerParty(member, seed);
}

/**
 * Who a tower foe is on the battle row: the Champion or the floor's
 * member by name, and any other foe an ace. The sheet is the board's
 * own (`getFoeSheet`), so the floor and the record show the same person
 */
function describeTowerFoe(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace | null {
  const tower = readRunTower(run);
  const member = getFloorMember(tower, run.floor);

  if (foe.label === CHAMPION_LABEL) {
    return {
      name: CHAMPION_NAMES[tower.champion],
      sprite: getFoeSheet(DungeonKind.EliteFour, floor, foe),
    };
  }
  if (foe.label === MEMBER_LABEL && member != null) {
    return {
      name: ELITE_MEMBER_NAMES[member],
      sprite: getFoeSheet(DungeonKind.EliteFour, floor, foe),
    };
  }
  return describeAceFoe(DungeonKind.EliteFour, floor, foe);
}

/**
 * Write a marker once per window, on the hook's transaction. Answers
 * whether this call wrote it, which is the call that pays
 */
async function markOnce(
  transaction: Tx,
  uid: string,
  key: string,
  windowAt: number,
): Promise<boolean> {
  const rows = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${key}, ${windowAt})
    on conflict do nothing
    returning 1
  `;

  return rows.length > 0;
}

/**
 * Pay an award and count the win, as a stop's claim does, on the hook's
 * transaction. True when this call granted the award
 */
async function payAward(
  transaction: Tx,
  uid: string,
  award: Awards,
  foe: Foe,
  now: number,
): Promise<boolean> {
  // The first win grants the award, and every later one counts on the shelf
  const granted = await grantAwardIn(transaction, uid, award, now);

  // The same counter the single fights moved
  await transaction`
    insert into quest_progress (player, metric, param, count)
    values (${uid}, ${Metric.BattleWins}, ${foe}, 1)
    on conflict (player, metric, param) do update set count = quest_progress.count + 1
  `;
  return granted;
}

/**
 * A member beaten on their floor pays their mark, once per tower and
 * window. Resolves the mark only when this win granted it, for the toast
 */
async function payMemberMark(
  run: DungeonRunRecord,
  foe: DungeonFoe,
  transaction: Tx,
): Promise<DungeonFoeWin | undefined> {
  if (foe.label !== MEMBER_LABEL) {
    return undefined;
  }

  const member = getFloorMember(readRunTower(run), run.floor);
  const uid = await readRunPlayer(transaction, run.id);

  if (
    member == null ||
    !(await markOnce(transaction, uid, `${getFightPayKey(run, foe)}:mark`, run.ref.windowAt))
  ) {
    return undefined;
  }

  const award = getMemberMark(member);

  return (await payAward(transaction, uid, award, Foe.EliteFour, run.updatedAt))
    ? { award }
    : undefined;
}

/**
 * A cleared tower pays the Champion's title, once per tower and window.
 * A clear needs the Champion beaten on the top floor, and every climb
 * starts at floor 1 or at the landing, so a clear is always the top of
 * a full climb. Resolves the title when this clear granted it, and
 * again for a clear of the same run asked after a lost answer
 */
async function payChampionTitle(
  run: DungeonRunRecord,
  transaction: Tx,
): Promise<DungeonClearPrize | undefined> {
  const tower = readRunTower(run);
  const uid = await readRunPlayer(transaction, run.id);
  const payKey = `${run.ref.key}:${run.ref.windowAt}:title`;

  if (!(await markOnce(transaction, uid, payKey, run.ref.windowAt))) {
    const granted = await readClearAwardIn(transaction, uid, payKey);

    return granted == null ? undefined : { gold: 0, award: granted };
  }

  const award = getChampionTitle(tower.champion);

  if (!(await payAward(transaction, uid, award, Foe.Champion, run.updatedAt))) {
    return undefined;
  }
  await noteClearAwardIn(transaction, uid, payKey, award, run.ref.windowAt);
  return { gold: 0, award };
}

/** Whether the player holds the whole badge case of the region whose tower stands at the key */
export function holdsTowerBadges(awards: ReadonlySet<Awards>, key: string): boolean {
  const tower = findKeyTower(key);

  if (tower == null) {
    return false;
  }
  for (const badge of tower.badges) {
    if (!awards.has(badge)) {
      return false;
    }
  }
  return true;
}

/**
 * Who cleared the tower at this key in the current window, first clear
 * first. A clear counts in its run's own window, so a run opened before
 * the window turned is not listed in the new one. Public to every
 * signed-in player
 */
export async function readHallOfFame(key: string, now: number): Promise<HallOfFameEntry[]> {
  if (readDungeonKey(key)?.kind !== DungeonKind.EliteFour) {
    return [];
  }

  const rows = await getSql()`
    select p.nickname, min(r.updated_at) as cleared_at
    from dungeon_runs r join profiles p on p.id = r.player
    where r.generation = ${WORLD_GENERATION} and r.key = ${key} and r.status = 'cleared'
      and r.window_at = ${getSharedWindow(now)}
    group by r.player, p.nickname
    order by cleared_at, p.nickname
    limit ${HALL_OF_FAME_LIMIT}
  `;
  const entries: HallOfFameEntry[] = [];

  for (const row of rows) {
    entries.push({
      nickname: asString(row.nickname),
      clearedAt: asNumber(row.cleared_at),
    });
  }
  return entries;
}

/** Register the tower's roster, hooks, lock and start floor. Called once, by `dungeon-kinds.ts` */
export default function registerEliteFour(): void {
  registerDungeonKind(DungeonKind.EliteFour, {
    roster: listTowerRoster,
    describeFoe: describeTowerFoe,
    onFoeWon: payMemberMark,
    onClimbed: recordVictoryRoad,
    onCleared: payChampionTitle,
  });
  registerDungeonLock(DungeonKind.EliteFour, (account, key) =>
    holdsTowerBadges(account.awards, key),
  );
  registerDungeonStart(DungeonKind.EliteFour, readTowerStartFloor);
}
