import 'server-only';
import BATTLE_TIMEOUT from '../model/battle-lock';
import BattleOutcome from '../model/battle-outcome';
import type { CatchSnapshot } from '../model/catch-snapshot';
import { NPC_BATTLE_LIMITS } from '../data/constants/battle-limits';
import { FrontierRule } from '../data/overworld/experts';
import Weather from '../data/overworld/weather';
import {
  type DungeonFightResult,
  type DungeonFightStart,
  type DungeonKind,
  type DungeonRunRecord,
  isRunLive,
  readDungeonKey,
} from '../model/dungeon-record';
import { asOffset } from '../model/local-time';
import { Metric } from '../model/quest-record';
import { refuse } from '../model/refusal';
import ChunkSnapshot, { type Spawn } from '../overworld/chunk-snapshot';
import getWorld, { WORLD_GENERATION } from '../overworld/current';
import {
  type DungeonFoe,
  getFightBattlePrefix,
  getFightPayKey,
  getRunBattlePrefix,
  isFightBattle,
  rollFightPurse,
  stageDungeonFoe,
} from '../overworld/dungeon/fights';
import { PLAYER_ALLIANCE } from '../overworld/raid';
import createOverworld from '../overworld/setup';
import {
  FRONTIER_OUTFIT,
  FRONTIER_PARTY_LEVELS,
  STOP_ALLIANCE,
  createStopParty,
  rentedHand,
} from '../overworld/stop';
import resolveBuddy from './buddy';
import { type Tx, getSql, jsonOf, newDocId, tx } from './db';
import {
  clearDungeonRun,
  failDungeonRun,
  getRunFloor,
  markDungeonFoeBeatenIn,
  readOwnRun,
} from './dungeons';
import { recordSeenOpponents } from './pokedex';
import { moveGoldIn } from './profile';
import { bumpProgress } from './quest-progress';
import { finishBattle, isAnyCatchQueued, publishTeamSnapshot } from './raids';
import { foughtBattle, readBattle } from './raids/io';
import { asOutcome } from './raids/outcome';
import { asNumber, asString } from './read';

export type { DungeonFoe } from '../overworld/dungeon/fights';

/**
 * Fights inside a dungeon run, written with admin credentials.
 *
 * A foe on a run's floor fights the run's own locked party, with the
 * health and statuses the catch rows carry, against the party its
 * kind's roster stages. The browser plays the fight; the server trusts
 * the battle's recorded outcome the way a stop's claim does, and checks
 * that the battle is this run's fight with this foe and that the
 * player fought it. A win marks the foe beaten and pays its purse once
 * per window; a loss, a flee or a draw fails the run, which keeps what
 * the won fights paid.
 */

/** What a kind tells the fights: who each foe fields, and what a win or a clear pays beyond gold */
export interface DungeonKindSpec {
  /** The foe's party */
  roster: (run: DungeonRunRecord, foe: DungeonFoe) => Spawn[];
  /** The house rule, Frontier only */
  rules?: FrontierRule;
  /** The AI partner's side, Companion Trail only */
  allies?: (run: DungeonRunRecord) => Spawn[];
  /**
   * Called on the settle that marks the foe beaten, inside its
   * transaction, which holds the run row: everything it writes goes
   * through `transaction`, and a throw undoes the win with it
   */
  onFoeWon?: (run: DungeonRunRecord, foe: DungeonFoe, transaction: Tx) => Promise<void>;
  /**
   * Called after the clear that ended the run has committed, in a
   * transaction of its own, and again for each clear asked of the run
   * after: awards, marks, gifts, written through `transaction` and
   * idempotently
   */
  onCleared?: (run: DungeonRunRecord, transaction: Tx) => Promise<void>;
}

const KINDS = new Map<DungeonKind, DungeonKindSpec>();

/** Register the party each of a kind's foes fields, and its hooks */
export function registerDungeonKind(kind: DungeonKind, spec: DungeonKindSpec): void {
  KINDS.set(kind, spec);
}

/** The foe on the run's floor with this id, or null */
function findFoe(run: DungeonRunRecord, foeId: string): DungeonFoe | null {
  for (const foe of getRunFloor(run).foes) {
    if (foe.id === foeId) {
      return foe;
    }
  }
  return null;
}

/** The chunk the entrance stands in, in the run's own window, which seeds the foe's party */
function readEntranceSnapshot(run: DungeonRunRecord): ChunkSnapshot {
  const parts = readDungeonKey(run.ref.key);

  // A stored run was opened through a checked key, so this only guards
  // against a row written by hand
  if (parts == null) {
    throw refuse('invalid');
  }
  return new ChunkSnapshot(
    getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY),
    run.ref.windowAt,
    asOffset(0),
  );
}

/** One of a run's fights, read off its battle row */
interface RunFight {
  battle: string;
  foe: string;
  outcome: BattleOutcome;
  startedAt: number;
}

/**
 * The rule for a fight still going within the battle timeout when the
 * next one starts: it is fled, stamped lost and the run fails (a
 * reload, or a second tab), so a loss cannot be dodged by never
 * settling it. A fight past the timeout is fled whatever this says.
 * Return false to hand the same foe's fight back instead; the
 * maintainer may relax it later
 */
function isFledWithinTimeout(): boolean {
  return true;
}

/** Every fight this run has staged, over the player's own battle rows */
async function readRunFights(uid: string, runId: string): Promise<RunFight[]> {
  const prefix = getRunBattlePrefix(runId);
  const rows = await getSql()`
    select b.id, b.outcome, b.started_at from battle_teams bt
    join battles b on b.id = bt.battle_id
    where bt.player = ${uid} and starts_with(b.id, ${prefix})
  `;
  const fights: RunFight[] = [];

  for (const row of rows) {
    const battle = asString(row.id);
    // What follows the run's prefix is `${foeId}:${docId}`, and a
    // document id holds no colon
    const rest = battle.slice(prefix.length);

    fights.push({
      battle,
      foe: rest.slice(0, rest.lastIndexOf(':')),
      outcome: asOutcome(row.outcome),
      startedAt: asNumber(row.started_at),
    });
  }
  return fights;
}

/**
 * Answer the run's fights nobody settled before another starts: a
 * loss or a draw fails the run, and so does a fight still going,
 * stamped lost first, past the battle timeout or when
 * `isFledWithinTimeout` says so. A win nobody settled is settled here,
 * paid and hooked once like any win. Resolves `'failed'`, `'beaten'`
 * when the foe being started was one of those wins, a fight to hand
 * back, or null when nothing stands in the way
 */
async function answerUnsettledFights(
  uid: string,
  run: DungeonRunRecord,
  foeId: string,
  now: number,
): Promise<'failed' | 'refused' | 'beaten' | DungeonFightStart | null> {
  let failing = false;
  let going: DungeonFightStart | null = null;
  const beaten = new Set(run.beaten);

  for (const fight of await readRunFights(uid, run.id)) {
    if (beaten.has(fight.foe)) {
      continue;
    }
    // A win whose settle never landed is settled now, as its settle would
    if (fight.outcome === BattleOutcome.Won) {
      const foe = findFoe(run, fight.foe);

      if (foe != null && (await settleWin(uid, run, foe, now)).marked !== 'refused') {
        beaten.add(foe.id);
      }
      continue;
    }
    if (fight.outcome !== BattleOutcome.Unfinished) {
      failing = true;
      continue;
    }
    if (fight.startedAt <= now - BATTLE_TIMEOUT || isFledWithinTimeout()) {
      await finishBattle(uid, fight.battle, BattleOutcome.Lost);
      failing = true;
    } else if (fight.foe === foeId) {
      going = { battle: fight.battle };
    } else {
      return 'refused';
    }
  }
  if (failing) {
    await failDungeonRun(uid, run.id, now);
    return 'failed';
  }
  return going ?? (beaten.has(foeId) ? 'beaten' : null);
}

/**
 * Start a fight with a foe on the run's floor. The foe must stand on
 * the floor the server derives from the run's seed, and must not be
 * beaten yet. Resolves the battle, `'beaten'` for a foe already beaten
 * this run, or `'refused'` when the run is not live, the foe is not on
 * its floor, the kind stages no fights, or nobody in the party can
 * fight. Another player's run throws `not-yours`
 */
export async function startDungeonFight(
  uid: string,
  runId: string,
  foeId: string,
  rented: number[],
  now: number,
): Promise<DungeonFightStart | 'refused' | 'beaten'> {
  const run = await readOwnRun(getSql(), uid, runId, false);

  if (run.status !== 'active' || !isRunLive(run, now)) {
    return 'refused';
  }

  // A fight the run never settled is answered first
  const unsettled = await answerUnsettledFights(uid, run, foeId, now);

  if (unsettled === 'failed' || unsettled === 'refused') {
    return 'refused';
  }
  if (unsettled === 'beaten') {
    return 'beaten';
  }
  if (unsettled != null) {
    return unsettled;
  }

  const foe = findFoe(run, foeId);

  if (foe == null) {
    return 'refused';
  }
  if (run.beaten.includes(foe.id)) {
    return 'beaten';
  }

  const spec = KINDS.get(run.ref.kind);
  const rules = spec?.rules ?? FrontierRule.None;

  // Only the Factory takes a rented hand, and it takes nothing else
  if (spec == null || rented.length > 0 !== (rules === FrontierRule.Rented)) {
    return 'refused';
  }

  // A pokemon waiting in a raid or duel lobby is spoken for
  if (await isAnyCatchQueued(uid, run.party)) {
    return 'refused';
  }

  const snapshot = readEntranceSnapshot(run);
  const staging = stageDungeonFoe(run.ref.kind, foe.tier, run.floor);
  const roster = spec.roster(run, foe);

  if (roster.length === 0) {
    return 'refused';
  }

  const foeParty = createStopParty(
    snapshot,
    roster,
    staging.shadow,
    staging.levels,
    staging.outfit,
  );
  const allies = createStopParty(
    snapshot,
    spec.allies?.(run) ?? [],
    false,
    staging.levels,
    staging.outfit,
  );

  // The Factory lends the player three off a table drawn for this foe,
  // so nothing of theirs is frozen; everywhere else the run's own party
  // is, with the health it walked in with
  let rentedParty: CatchSnapshot[] | null = null;
  let party: string | null;

  if (rules === FrontierRule.Rented) {
    const picks: string[] = [];

    for (const pick of rented) {
      picks.push(String(pick));
    }

    const hand = rentedHand(getFightPayKey(run, foe), picks);

    if (hand == null) {
      return 'refused';
    }
    rentedParty = createStopParty(snapshot, hand, false, FRONTIER_PARTY_LEVELS, FRONTIER_OUTFIT);
    party = newDocId();
  } else {
    party = await publishTeamSnapshot(uid, run.party, PLAYER_ALLIANCE, now, {
      bare: rules === FrontierRule.Bare,
      run: run.id,
    });
  }
  if (party == null) {
    return 'refused';
  }

  const battleId = `${getFightBattlePrefix(run.id, foe.id)}${newDocId()}`;
  const foeTeam = newDocId();
  const teams = [
    { battle_id: battleId, position: 0, snapshot_id: foeTeam, player: null as string | null },
    { battle_id: battleId, position: 1, snapshot_id: party, player: uid as string | null },
  ];

  await tx(async (transaction) => {
    if (rentedParty != null) {
      await transaction`
        insert into team_snapshots (id, player, alliance, catches)
        values (${party}, ${uid}, ${PLAYER_ALLIANCE}, ${jsonOf(transaction, rentedParty)})
      `;
    }
    // The foe's party belongs to nobody, the way a stop's does
    await transaction`
      insert into team_snapshots (id, player, alliance, catches)
      values (${foeTeam}, null, ${STOP_ALLIANCE}, ${jsonOf(transaction, foeParty)})
    `;
    // And so does the partner's, on the player's side
    if (allies.length > 0) {
      const allyTeam = newDocId();

      await transaction`
        insert into team_snapshots (id, player, alliance, catches)
        values (${allyTeam}, null, ${PLAYER_ALLIANCE}, ${jsonOf(transaction, allies)})
      `;
      teams.push({ battle_id: battleId, position: 2, snapshot_id: allyTeam, player: null });
    }
    // Underground, out of the world's sky
    await transaction`
      insert into battles (id, raid_id, species, outcome, started_at, biome, weather, limits,
                           rules, opponent, opponent_sprite)
      values (${battleId}, null, ${foeParty[0].species}, ${BattleOutcome.Unfinished}, ${now},
              ${snapshot.biomeAt(run.ref.cell)}, ${Weather.Clear}, ${NPC_BATTLE_LIMITS},
              ${rules}, ${foe.label}, '')
    `;
    await transaction`
      insert into battle_teams ${transaction(teams, 'battle_id', 'position', 'snapshot_id', 'player')}
    `;
    // A fight is a move: the run is not idle while it is fought
    await transaction`
      update dungeon_runs set updated_at = ${now}
      where generation = ${WORLD_GENERATION} and id = ${run.id}
    `;
  });

  await recordSeenOpponents(battleId, [uid]);
  return { battle: battleId };
}

/**
 * Settle a fight from its battle. Only a battle staged for this run's
 * fight with this foe, and fought by this player, settles; anything
 * else is refused as `invalid`.
 *
 * A win marks the foe beaten and pays its purse once per (entrance,
 * run's window, floor, room, player), Luck Incense applied, through
 * the `dungeon-reward` reason. A loss or a draw fails the run, and so
 * does a battle still unfinished, which is a flee: it is stamped lost
 * first, freeing the party. A run already ended pays nothing and is
 * answered as it stands
 */
export async function settleDungeonFight(
  uid: string,
  runId: string,
  foeId: string,
  battleId: string,
  now: number,
): Promise<DungeonFightResult> {
  const run = await readOwnRun(getSql(), uid, runId, false);

  if (!isFightBattle(battleId, run.id, foeId)) {
    throw refuse('invalid');
  }
  if ((await readBattle(battleId)) == null || !(await foughtBattle(battleId, uid))) {
    throw refuse('invalid');
  }

  // Walking out of a fight concedes it, as at a stop
  await finishBattle(uid, battleId, BattleOutcome.Lost);

  const won = asOutcome((await readBattle(battleId))?.outcome) === BattleOutcome.Won;
  const foe = findFoe(run, foeId);

  if (run.status !== 'active' || foe == null) {
    return { won, gold: 0, run };
  }
  if (!won) {
    return { won, gold: 0, run: await failDungeonRun(uid, run.id, now) };
  }

  const settled = await settleWin(uid, run, foe, now);

  // The run went idle or ended under the fight: nothing moves
  if (settled.marked === 'refused') {
    return { won, gold: 0, run: await readOwnRun(getSql(), uid, run.id, false) };
  }
  return { won, gold: settled.paid, run: settled.marked.run };
}

/**
 * What a won fight does, for a settle and for a start that finds a win
 * nobody settled. The mark, the purse and the kind's hook ride one
 * transaction, and only the call that adds the foe pays and calls the
 * hook. Two racing calls queue on the run row, so the second finds the
 * foe marked; a call that failed anywhere rolls the mark back, so the
 * one sent again does all of it once
 */
async function settleWin(
  uid: string,
  run: DungeonRunRecord,
  foe: DungeonFoe,
  now: number,
): Promise<{ marked: { run: DungeonRunRecord; added: boolean } | 'refused'; paid: number }> {
  // Rolled before the transaction, which holds the run row: the buddy
  // read is a question of its own
  const purse = rollFightPurse(run, getRunFloor(run), foe, uid);
  const payKey = getFightPayKey(run, foe);
  const gold =
    purse > 0 ? createOverworld(uid, await resolveBuddy(uid)).checkGoldReward(payKey, purse) : 0;
  const hook = KINDS.get(run.ref.kind)?.onFoeWon;
  const settled = await tx(async (transaction) => {
    const marked = await markDungeonFoeBeatenIn(transaction, uid, run.id, foe.id, now);

    if (marked === 'refused' || !marked.added) {
      return { marked, paid: 0 };
    }

    let paid = 0;

    if (gold > 0) {
      // The marker is the whole claim, so a refought foe after a
      // failed run pays nothing
      const inserted = await transaction`
        insert into dungeon_paid (generation, player, pay_key, window_at)
        values (${WORLD_GENERATION}, ${uid}, ${payKey}, ${run.ref.windowAt})
        on conflict do nothing
        returning 1
      `;

      if (inserted.length > 0) {
        await moveGoldIn(transaction, uid, gold, 'dungeon-reward');
        paid = gold;
      }
    }
    // Before the commit and on this transaction, so a hook that throws
    // undoes the win with it
    await hook?.(marked.run, foe, transaction);
    return { marked, paid };
  });

  if (settled.paid > 0) {
    await bumpProgress(uid, [[Metric.GoldEarned, 0, settled.paid]]);
  }
  return settled;
}

/**
 * Clear a run, then hand it to its kind's `onCleared`. The hook runs
 * in a transaction of its own after the clear's commits, so a clear asked again of a run
 * already cleared runs the hook again and answers the run: a hook that
 * failed is retried by the browser's next clear, and the kinds keep
 * their awards idempotent
 */
export async function clearDungeonRunAndReward(
  uid: string,
  runId: string,
  now: number,
): Promise<DungeonRunRecord | 'refused'> {
  let cleared = await clearDungeonRun(uid, runId, now);

  if (cleared === 'refused') {
    const run = await readOwnRun(getSql(), uid, runId, false);

    if (run.status !== 'cleared') {
      return 'refused';
    }
    cleared = run;
  }
  const hook = KINDS.get(cleared.ref.kind)?.onCleared;
  const done = cleared;

  if (hook != null) {
    await tx(async (transaction) => hook(done, transaction));
  }
  return cleared;
}
