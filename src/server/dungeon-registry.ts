import 'server-only';
import type Awards from '../data/ids/awards';
import type { ItemStack } from '../data/overworld/item-pool';
import type { FrontierRule } from '../data/overworld/experts';
import type {
  DungeonClearPrize,
  DungeonGate,
  DungeonKind,
  DungeonRunRecord,
} from '../model/dungeon-record';
import type { CatchSnapshot } from '../model/catch-snapshot';
import type { Spawn } from '../overworld/chunk-snapshot';
import type { Buddy } from '../overworld/core';
import type { DungeonFoe, FoeFace, FoeStaging } from '../overworld/dungeon/fights';
import type { Floor } from '../overworld/dungeon/floor';
import type { LevelBand } from '../overworld/stop/levels';
import type { Sql, Tx } from './db';

/**
 * What each dungeon kind registers on the server: its roster and hooks,
 * its lock check and its start floor. A module of its own, imported by
 * the kind modules and by the fights, the gates and the runs, so a kind
 * module never imports the modules that load it.
 */

/** What a `levels` hook gives: the foe's band, and the outfit when the kind steps it too */
export interface DungeonLevels {
  levels: LevelBand;
  /** Left out, the tier's outfit stands */
  outfit?: FoeStaging['outfit'];
}

/** What a kind tells the fights: who each foe fields, and what a win or a clear pays beyond gold */
export interface DungeonKindSpec {
  /**
   * The foe's party, or several parties for a foe that is a group of
   * trainers (the Companion Trail's pairs): each is staged as its own
   * team on the foe's side
   */
  roster: (
    run: DungeonRunRecord,
    foe: DungeonFoe,
  ) => Spawn[] | Spawn[][] | Promise<Spawn[] | Spawn[][]>;
  /**
   * The house rule every fight of the run is fought under, Frontier
   * only: read off the run, since each Brain keeps a rule of their own
   */
  rules?: (run: DungeonRunRecord) => FrontierRule;
  /**
   * The most pokemon a run at this entrance may lock, checked by the
   * open. Left out, the run limit of six
   */
  partyLimit?: (key: string) => number;
  /**
   * The foe's parties as the kind built them, one per trainer, for a
   * foe a roster of spawn rolls cannot field (a lair's legendary, at
   * the ceiling with perfect values). Called first: a foe it answers
   * for is staged from what it returns and the roster is not asked.
   * Answers null for a foe it leaves to the roster
   */
  staged?: (run: DungeonRunRecord, foe: DungeonFoe) => CatchSnapshot[][] | null;
  /** The AI partner's side, Companion Trail only */
  allies?: (run: DungeonRunRecord) => Spawn[];
  /**
   * Called on the settle that marks the foe beaten, inside its
   * transaction, which holds the run row: everything it writes goes
   * through `transaction`, and a throw undoes the win with it. May
   * resolve what it did, such as a heal, for the settle to answer
   */
  onFoeWon?: (
    run: DungeonRunRecord,
    foe: DungeonFoe,
    transaction: Tx,
    // oxlint-disable-next-line typescript/no-invalid-void-type -- the kinds that heal nothing resolve nothing
  ) => Promise<DungeonFoeWin | void>;
  /**
   * Called after the clear that ended the run has committed, in a
   * transaction of its own, and again for each clear asked of the run
   * after: awards, marks, gifts, written through `transaction` and
   * idempotently. `context` is read before the transaction opens.
   * Resolves what this clear paid, for the result to name, or nothing
   */
  onCleared?: (
    run: DungeonRunRecord,
    transaction: Tx,
    context: DungeonClearContext,
    // oxlint-disable-next-line typescript/no-invalid-void-type -- the kinds that name no prize resolve nothing
  ) => Promise<DungeonClearPrize | void>;
  /**
   * Called after the clear's transaction has committed, for what must
   * not ride it (the dex, which writes over a connection of its own).
   * Runs for every clear asked of the run, so it must be idempotent on
   * stored state. A failure is logged and never undoes the clear or
   * fails its answer
   */
  afterCleared?: (run: DungeonRunRecord) => Promise<void>;
  /**
   * Called by the climb that moved the run up one floor, inside its
   * transaction, with the run already on its new floor. A throw undoes
   * the climb. May resolve what reaching the floor paid, such as the
   * Endless Stair's milestones, for the climb to answer. `context` is
   * read before the transaction opens, as a clear's is
   */
  onClimbed?: (
    run: DungeonRunRecord,
    transaction: Tx,
    context: DungeonClearContext,
    // oxlint-disable-next-line typescript/no-invalid-void-type -- the kinds that pay nothing on a climb resolve nothing
  ) => Promise<DungeonClearPrize | void>;
  /**
   * The level band, and optionally the outfit, a foe fields, read off
   * the run party's own levels, for a kind whose foes follow the party
   * (the Endless Stair). Left out, both are the ones `stageDungeonFoe`
   * gives the foe's tier
   */
  levels?: (run: DungeonRunRecord, foe: DungeonFoe, party: readonly number[]) => DungeonLevels;
  /**
   * Who the foe is, in a name and a sheet, for the battle row: what a
   * fight read back later calls the opponent and shows them as. Left
   * out, or answering null, the row keeps the foe's label and no sheet
   */
  describeFoe?: (run: DungeonRunRecord, foe: DungeonFoe, floor: Floor) => FoeFace | null;
}

/** What a won fight's hook did beyond the win, for the fight's answer to say */
export interface DungeonFoeWin {
  /** The party was healed, as the Companion Trail's partner does */
  healed?: boolean;
  /** The award the win hung, as a League member's mark */
  award?: Awards;
  /** What the win left, as a lair's hordes do: already in the bag */
  items?: ItemStack[];
}

/** What a clear hook is handed beside the transaction, read before it opens */
export interface DungeonClearContext {
  /** The player whose run it is */
  uid: string;
  /** The player's buddy, read before the transaction opens */
  buddy: Buddy | null;
  /** A purse as the player's buddy and Luck Incense make it, keyed like every purse */
  boostGold: (payKey: string, base: number) => number;
}

/** Whether a roster entry is one spawn rather than a whole party: a spawn starts with its species */
function isSpawn(entry: Spawn | Spawn[]): entry is Spawn {
  return typeof entry[0] === 'number';
}

/** A kind's party list for a foe, one party per trainer, whichever shape its roster answers */
export function listFoeParties(roster: Spawn[] | Spawn[][]): Spawn[][] {
  const parties: Spawn[][] = [];
  const single: Spawn[] = [];

  for (const entry of roster) {
    if (isSpawn(entry)) {
      single.push(entry);
    } else if (entry.length > 0) {
      parties.push(entry);
    }
  }
  if (single.length > 0) {
    parties.unshift(single);
  }
  return parties;
}

const KINDS = new Map<DungeonKind, DungeonKindSpec>();

/** Register the party each of a kind's foes fields, and its hooks */
export function registerDungeonKind(kind: DungeonKind, spec: DungeonKindSpec): void {
  KINDS.set(kind, spec);
}

/** A kind's spec as registered, with no loading. The fights read it through `getKindSpec` */
export function findDungeonKindSpec(kind: DungeonKind): DungeonKindSpec | undefined {
  return KINDS.get(kind);
}

/** What a kind's lock check is told about the player */
export interface DungeonAccount {
  /** Every award the player holds: badges, Elite Four marks, titles */
  awards: ReadonlySet<Awards>;
}

/**
 * Whether the player may enter one of a kind's dungeons; false shows its
 * gate locked. `key` is the entrance's key, for a kind whose gates ask
 * different things, such as each League tower its own region's badges
 */
export type DungeonLockCheck = (account: DungeonAccount, key: string) => boolean;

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

/** A kind's lock check, or undefined for a kind open to everybody */
export function findDungeonLock(kind: DungeonKind): DungeonLockCheck | undefined {
  return LOCKS.get(kind);
}

/**
 * Which floor a fresh run of a kind starts on, asked inside the open's
 * transaction, and on the plain connection by the entrance's read.
 * Floor 0 for a kind with none
 */
export type DungeonStartFloor = (
  transaction: Sql | Tx,
  uid: string,
  ref: DungeonGate,
) => number | Promise<number>;

const START_FLOORS = new Map<DungeonKind, DungeonStartFloor>();

/**
 * Register where a kind's fresh runs start, such as the League tower's
 * landing. One per kind; a second replaces the first, for tests
 */
export function registerDungeonStart(kind: DungeonKind, start: DungeonStartFloor): void {
  START_FLOORS.set(kind, start);
}

/** Where a kind's fresh runs start, or undefined for floor 0 */
export function findDungeonStart(kind: DungeonKind): DungeonStartFloor | undefined {
  return START_FLOORS.get(kind);
}
