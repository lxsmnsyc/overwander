import 'server-only';
import BATTLE_TIMEOUT from '../model/battle-lock';
import BattleOutcome from '../model/battle-outcome';
import type { CatchSnapshot } from '../model/catch-snapshot';
import { NPC_BATTLE_LIMITS } from '../data/constants/battle-limits';
import type Awards from '../data/ids/awards';
import type { ItemStack } from '../data/overworld/item-pool';
import AleaRNG from '../core/alea';
import { isCounterRule } from '../data/overworld/dungeon-frontier';
import {
  ARCADE_PANEL_WEATHER,
  ArcadePanel,
  FrontierRule,
  arcadeCurtain,
  pickArcadePanel,
  pickPikeCurtain,
} from '../data/overworld/experts';
import Weather from '../data/overworld/weather';
import {
  type DungeonClearAnswer,
  type DungeonFightResult,
  type DungeonFightStart,
  type DungeonFoeBeaten,
  type DungeonFoeBeatenAward,
  type DungeonKind,
  type DungeonRunRecord,
  isRunLive,
  readDungeonKey,
} from '../model/dungeon-record';
import { asOffset } from '../model/local-time';
import { Metric } from '../model/quest-record';
import { refuse } from '../model/refusal';
import ChunkSnapshot from '../overworld/chunk-snapshot';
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
  applyHouseRule,
  counterParty,
  createStopParty,
  rentedHand,
} from '../overworld/stop';
import resolveBuddy from './buddy';
import { getSql, jsonOf, newDocId, tx } from './db';
import {
  clearDungeonRun,
  failDungeonRun,
  getRunFloor,
  markDungeonFoeBeatenIn,
  readOwnRun,
} from './dungeons';
import loadDungeonKinds from './dungeon-kinds';
import {
  type DungeonClearContext,
  type DungeonKindSpec,
  findDungeonKindSpec,
  listFoeParties,
} from './dungeon-registry';
import { recordSeenOpponents } from './pokedex';
import { moveGoldIn } from './profile';
import { bumpProgress } from './quest-progress';
import { finishBattle, isAnyCatchQueued, publishTeamSnapshot, readPublishedSpecies } from './raids';
import { foughtBattle, readBattle } from './raids/io';
import { asOutcome } from './raids/outcome';
import { asNumber, asString } from './read';

export type { DungeonFoe } from '../overworld/dungeon/fights';
export { type DungeonKindSpec, registerDungeonKind } from './dungeon-registry';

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

/** A kind's spec, once every kind file has registered */
function getKindSpec(kind: DungeonKind): DungeonKindSpec | undefined {
  loadDungeonKinds();
  return findDungeonKindSpec(kind);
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

/** The run party's highest level, or null for a party with no rows */
async function readPartyTop(ids: readonly string[]): Promise<number | null> {
  const rows = await getSql()`select max(level) as top from caught where id = any(${[...ids]})`;
  const top: unknown = rows.at(0)?.top;

  return top == null ? null : asNumber(top);
}

/** The level of each of the run party's rows */
async function readPartyLevels(ids: readonly string[]): Promise<number[]> {
  const rows = await getSql()`select level from caught where id = any(${[...ids]})`;
  const levels: number[] = [];

  for (const row of rows) {
    levels.push(asNumber(row.level));
  }
  return levels;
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

/** What the wins a start settled did beyond the purse, for the start to answer */
interface WinsSaid {
  healed: boolean;
  award?: Awards;
  items?: ItemStack[];
}

/** A start's answer with what the wins it settled did */
function addWinsSaid(start: DungeonFightStart, said: WinsSaid): DungeonFightStart {
  const answer: DungeonFightStart = { ...start };

  if (said.healed) {
    answer.healed = true;
  }
  if (said.award != null) {
    answer.award = said.award;
  }
  if (said.items != null) {
    answer.items = said.items;
  }
  return answer;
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
  said: WinsSaid,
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

      const settled = foe == null ? null : await settleWin(uid, run, foe, now);

      if (foe != null && settled != null && settled.marked !== 'refused') {
        beaten.add(foe.id);
        // A heal it brought is answered with the start, so the browser still says it
        said.healed ||= settled.healed;
        said.award ??= settled.award;
        if (settled.items != null) {
          said.items = [...(said.items ?? []), ...settled.items];
        }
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
): Promise<DungeonFightStart | DungeonFoeBeaten | 'refused' | 'beaten'> {
  const run = await readOwnRun(getSql(), uid, runId, false);

  if (run.status !== 'active' || !isRunLive(run, now)) {
    return 'refused';
  }

  // A fight the run never settled is answered first
  const said: WinsSaid = { healed: false };
  const unsettled = await answerUnsettledFights(uid, run, foeId, now, said);

  if (unsettled === 'failed' || unsettled === 'refused') {
    return 'refused';
  }
  if (unsettled === 'beaten') {
    const beaten = said.healed ? 'beaten-healed' : 'beaten';

    // An award the win hung, or the items it left, ride along, so the browser still says them
    if (said.award == null && said.items == null) {
      return beaten;
    }

    const answer: DungeonFoeBeatenAward = { beaten };

    if (said.award != null) {
      answer.award = said.award;
    }
    if (said.items != null) {
      answer.items = said.items;
    }
    return answer;
  }
  if (unsettled != null) {
    return addWinsSaid(unsettled, said);
  }

  const foe = findFoe(run, foeId);

  if (foe == null) {
    return 'refused';
  }
  if (run.beaten.includes(foe.id)) {
    return 'beaten';
  }

  const spec = getKindSpec(run.ref.kind);
  const rules = spec?.rules?.(run) ?? FrontierRule.None;

  // Only the Factory takes a rented hand, and it takes nothing else
  if (spec == null || rented.length > 0 !== (rules === FrontierRule.Rented)) {
    return 'refused';
  }

  // A pokemon waiting in a raid or duel lobby is spoken for
  if (await isAnyCatchQueued(uid, run.party)) {
    return 'refused';
  }

  const snapshot = readEntranceSnapshot(run);
  // A kind with a partner fights at the party's own levels: the partner
  // keeps pace with the strongest, and so do the foes
  const partyTop = spec.allies == null ? null : await readPartyTop(run.party);
  const tiered = stageDungeonFoe(run.ref.kind, foe.tier, run.floor, partyTop ?? undefined);
  // A kind whose foes follow the party (the Endless Stair) reads its band
  // and outfit off the party's levels
  const staging =
    spec.levels == null
      ? tiered
      : { ...tiered, ...spec.levels(run, foe, await readPartyLevels(run.party)) };
  // The name and sheet the battle row keeps, so the fight reads back as who it was against
  const face = spec.describeFoe?.(run, foe, getRunFloor(run)) ?? null;
  // The house's rooms, drawn once per fight off its pay key, so a
  // reload walks back into the same fight: the Pike's curtain lands on
  // the player's party, and the Arcade's panel on both sides
  const payKey = getFightPayKey(run, foe);
  const curtain =
    rules === FrontierRule.Curtained
      ? pickPikeCurtain(new AleaRNG(`${payKey}:curtain`).random())
      : undefined;
  const panel =
    rules === FrontierRule.Rolled
      ? pickArcadePanel(new AleaRNG(`${payKey}:panel`).random())
      : undefined;
  const stripped = rules === FrontierRule.Bare || panel === ArcadePanel.Stripped;
  const countered = isCounterRule(rules);
  // One party per trainer the foe stands for: one for every kind but the
  // trail's pairs. A house that answers what is brought draws its party
  // once the player's is frozen, below
  const foeParties: CatchSnapshot[][] = [];

  if (!countered) {
    // A foe the kind built itself is fielded as built
    const built = spec.staged?.(run, foe) ?? null;

    if (built == null) {
      for (const roster of listFoeParties(await spec.roster(run, foe))) {
        foeParties.push(
          createStopParty(snapshot, roster, staging.shadow, staging.levels, staging.outfit),
        );
      }
    } else {
      foeParties.push(...built);
    }
    if (foeParties.length === 0) {
      return 'refused';
    }
  }

  const allies = createStopParty(
    snapshot,
    spec.allies?.(run) ?? [],
    false,
    partyTop == null ? staging.levels : [partyTop, partyTop],
    staging.outfit,
  );

  // The Factory lends the player three off a table drawn for this foe,
  // so nothing of theirs is frozen; everywhere else the run's own party
  // is, with the health it walked in with and the house's rooms on it
  let rentedParty: CatchSnapshot[] | null = null;
  let party: string | null;

  if (rules === FrontierRule.Rented) {
    const picks: string[] = [];

    for (const pick of rented) {
      picks.push(String(pick));
    }

    const hand = rentedHand(payKey, picks);

    if (hand == null) {
      return 'refused';
    }
    rentedParty = createStopParty(snapshot, hand, false, FRONTIER_PARTY_LEVELS, FRONTIER_OUTFIT);
    party = newDocId();
  } else {
    party = await publishTeamSnapshot(uid, run.party, PLAYER_ALLIANCE, now, {
      bare: stripped,
      curtain: curtain ?? arcadeCurtain(panel),
      run: run.id,
    });
  }
  if (party == null) {
    return 'refused';
  }

  // The Dome and the Hall answer what made the field, one apiece
  if (countered) {
    const answer = counterParty(payKey, await readPublishedSpecies(party));

    if (answer.length === 0) {
      return 'refused';
    }
    foeParties.push(
      createStopParty(snapshot, answer, staging.shadow, staging.levels, staging.outfit),
    );
  }
  // The Pyramid's bare hands and the Arcade's panel reach the house's side too
  if (stripped || panel != null) {
    for (const [at, foeParty] of foeParties.entries()) {
      foeParties[at] = applyHouseRule(foeParty, { stripped, panel });
    }
  }

  const weather = (panel == null ? null : ARCADE_PANEL_WEATHER[panel]) ?? Weather.Clear;
  const battleId = `${getFightBattlePrefix(run.id, foe.id)}${newDocId()}`;
  const foeTeams: string[] = [];

  for (let at = 0; at < foeParties.length; at++) {
    foeTeams.push(newDocId());
  }

  // The first foe first and the player second, as every fight has had
  // them; a partner and a second foe trainer come after
  const teams = [
    { battle_id: battleId, position: 0, snapshot_id: foeTeams[0], player: null as string | null },
    { battle_id: battleId, position: 1, snapshot_id: party, player: uid as string | null },
  ];

  await tx(async (transaction) => {
    if (rentedParty != null) {
      await transaction`
        insert into team_snapshots (id, player, alliance, catches)
        values (${party}, ${uid}, ${PLAYER_ALLIANCE}, ${jsonOf(transaction, rentedParty)})
      `;
    }
    // Each foe's party belongs to nobody, the way a stop's does, and all
    // stand on one side, so the fight is won only once every one is down
    for (const [at, foeParty] of foeParties.entries()) {
      await transaction`
        insert into team_snapshots (id, player, alliance, catches)
        values (${foeTeams[at]}, null, ${STOP_ALLIANCE}, ${jsonOf(transaction, foeParty)})
      `;
    }
    // And so does the partner's, on the player's side
    if (allies.length > 0) {
      const allyTeam = newDocId();

      await transaction`
        insert into team_snapshots (id, player, alliance, catches)
        values (${allyTeam}, null, ${PLAYER_ALLIANCE}, ${jsonOf(transaction, allies)})
      `;
      teams.push({
        battle_id: battleId,
        position: teams.length,
        snapshot_id: allyTeam,
        player: null,
      });
    }
    for (const team of foeTeams.slice(1)) {
      teams.push({ battle_id: battleId, position: teams.length, snapshot_id: team, player: null });
    }
    // Underground, out of the world's sky, unless the Arcade's panel brings one
    await transaction`
      insert into battles (id, raid_id, species, outcome, started_at, biome, weather, limits,
                           rules, opponent, opponent_sprite)
      values (${battleId}, null, ${foeParties[0][0].species}, ${BattleOutcome.Unfinished}, ${now},
              ${snapshot.biomeAt(run.ref.cell)}, ${weather}, ${NPC_BATTLE_LIMITS},
              ${rules}, ${face?.name ?? foe.label}, ${face?.sprite ?? ''})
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
  return addWinsSaid({ battle: battleId }, said);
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
  const result: DungeonFightResult = { won, gold: settled.paid, run: settled.marked.run };

  // What the kind's hook did beyond the purse, for the run screen to say
  if (settled.healed) {
    result.healed = true;
  }
  if (settled.award != null) {
    result.award = settled.award;
  }
  if (settled.items != null && settled.items.length > 0) {
    result.prize = { items: settled.items };
  }
  return result;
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
): Promise<{
  marked: { run: DungeonRunRecord; added: boolean } | 'refused';
  paid: number;
  healed: boolean;
  award?: Awards;
  items?: ItemStack[];
}> {
  // Rolled before the transaction, which holds the run row: the buddy
  // read is a question of its own
  const purse = rollFightPurse(run, getRunFloor(run), foe, uid);
  const payKey = getFightPayKey(run, foe);
  const gold =
    purse > 0 ? createOverworld(uid, await resolveBuddy(uid)).checkGoldReward(payKey, purse) : 0;
  const hook = getKindSpec(run.ref.kind)?.onFoeWon;
  const settled = await tx(async (transaction) => {
    const marked = await markDungeonFoeBeatenIn(transaction, uid, run.id, foe.id, now);

    if (marked === 'refused' || !marked.added) {
      return { marked, paid: 0, healed: false };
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
    const answered = await hook?.(marked.run, foe, transaction);

    return {
      marked,
      paid,
      healed: answered?.healed === true,
      award: answered?.award,
      items: answered?.items,
    };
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
): Promise<DungeonClearAnswer | 'refused'> {
  let cleared = await clearDungeonRun(uid, runId, now);

  if (cleared === 'refused') {
    const run = await readOwnRun(getSql(), uid, runId, false);

    if (run.status !== 'cleared') {
      return 'refused';
    }
    cleared = run;
  }
  const hook = getKindSpec(cleared.ref.kind)?.onCleared;
  const done = cleared;

  if (hook == null) {
    return cleared;
  }

  // The buddy is a question of its own, asked before the hook's
  // transaction opens, as a fight's purse is
  const buddy = await resolveBuddy(uid);
  const overworld = createOverworld(uid, buddy);
  const context: DungeonClearContext = {
    uid,
    buddy,
    boostGold: (payKey, base) => overworld.checkGoldReward(payKey, base),
  };
  const prize = await tx(async (transaction) => hook(done, transaction, context));

  // What the clear leaves for after its commit never undoes it
  try {
    await getKindSpec(done.ref.kind)?.afterCleared?.(done);
  } catch (error) {
    console.error("A clear's follow-up failed", error);
  }
  if (prize != null && prize.gold > 0) {
    await bumpProgress(uid, [[Metric.GoldEarned, 0, prize.gold]]);
  }
  return prize == null ? cleared : { ...cleared, prize };
}
