import 'server-only';
import { getFoeSheet } from '../canvas/dungeon/look';
import { BOSS_LABEL, EXECUTIVE_LABEL } from '../data/overworld/dungeon-hideout';
import {
  SYNDICATE_BOSS_HONORS,
  bossName,
  executiveName,
  gruntName,
} from '../data/overworld/syndicate';
import {
  type DungeonClearPrize,
  DungeonKind,
  type DungeonRunRecord,
} from '../model/dungeon-record';
import { Foe, Metric } from '../model/quest-record';
import type { Spawn } from '../overworld/chunk-snapshot';
import { WORLD_GENERATION } from '../overworld/current';
import { type DungeonFoe, type FoeFace, getFightPayKey } from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import {
  drawFloorExecutive,
  findKeySyndicate,
  rollHideoutParty,
} from '../overworld/dungeon/hideout';
import type { Tx } from './db';
import { grantAwardIn, noteClearAwardIn, readClearAwardIn, readRunPlayer } from './dungeon-party';
import { type DungeonFoeWin, registerDungeonKind } from './dungeon-registry';

/**
 * The syndicate hideouts on the server: who each foe fields, what a
 * win counts toward and the boss's mark. `registerHideout` is called
 * once by `dungeon-kinds.ts`.
 *
 * Gold is the fights' own (`DUNGEON_PURSES`): each grunt in the rooms
 * 5k to 15k, the executive on the stairs 40k to 90k and the boss 120k
 * to 250k, once per hideout and window, which is what a syndicate stop
 * pays. The boss's mark is paid by the clear, once per hideout and
 * window and granted once per account, as the League's title is.
 */

/** Who a foe fields: the stop's recipe for its rank, drawn off the run's seed */
function listHideoutRoster(run: DungeonRunRecord, foe: DungeonFoe): Spawn[] {
  return rollHideoutParty(run.ref.key, run.ref.windowAt, run.seedKey, foe);
}

/**
 * Who a foe is on the battle row: the team's grunt, the floor's
 * executive or the boss by name, in the coat the board stands them in
 */
function describeHideoutFoe(run: DungeonRunRecord, foe: DungeonFoe, floor: Floor): FoeFace | null {
  const syndicate = findKeySyndicate(run.ref.key);

  if (syndicate == null) {
    return null;
  }

  const sprite = getFoeSheet(DungeonKind.Hideout, floor, foe);

  if (foe.label === BOSS_LABEL) {
    return { name: bossName(syndicate), sprite };
  }
  if (foe.label === EXECUTIVE_LABEL) {
    const executive = drawFloorExecutive(syndicate, run.seedKey, run.floor);

    return {
      name: executive == null ? gruntName(syndicate) : executiveName(syndicate, executive),
      sprite,
    };
  }
  return { name: gruntName(syndicate), sprite };
}

/** Count a won foe as a Team Rocket win on the shelf, on the settle's transaction */
async function countRocketWin(
  run: DungeonRunRecord,
  foe: DungeonFoe,
  transaction: Tx,
): Promise<DungeonFoeWin> {
  const uid = await readRunPlayer(transaction, run.id);
  const marked = await transaction`
    insert into dungeon_paid (generation, player, pay_key, window_at)
    values (${WORLD_GENERATION}, ${uid}, ${`${getFightPayKey(run, foe)}:count`}, ${run.ref.windowAt})
    on conflict do nothing
    returning 1
  `;

  // The counter the single stops moved, once per foe and window: a foe
  // refought after a lost run counts for nothing more
  if (marked.length === 0) {
    return {};
  }
  await transaction`
    insert into quest_progress (player, metric, param, count)
    values (${uid}, ${Metric.BattleWins}, ${Foe.Rocket}, 1)
    on conflict (player, metric, param) do update set count = quest_progress.count + 1
  `;
  return {};
}

/**
 * A cleared hideout pays the boss's mark, once per hideout and window,
 * and it is granted once per account. Resolves the mark when this clear
 * granted it, and again for a clear of the same run asked after a lost
 * answer
 */
async function payBossMark(
  run: DungeonRunRecord,
  transaction: Tx,
): Promise<DungeonClearPrize | undefined> {
  const syndicate = findKeySyndicate(run.ref.key);

  if (syndicate == null) {
    return undefined;
  }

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

  const award = SYNDICATE_BOSS_HONORS[syndicate];

  if (!(await grantAwardIn(transaction, uid, award, run.updatedAt))) {
    return undefined;
  }
  await noteClearAwardIn(transaction, uid, payKey, award, run.ref.windowAt);
  return { gold: 0, award };
}

/** Register the hideout's roster and hooks. Called once, by `dungeon-kinds.ts` */
export default function registerHideout(): void {
  registerDungeonKind(DungeonKind.Hideout, {
    roster: listHideoutRoster,
    describeFoe: describeHideoutFoe,
    onFoeWon: countRocketWin,
    onCleared: payBossMark,
  });
}
