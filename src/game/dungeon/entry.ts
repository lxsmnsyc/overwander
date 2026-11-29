import {
  readDungeonRun,
  readDungeonStart,
  readHallOfFame,
  readTrailGift,
} from '../../auth/dungeon';
import readStairBoard from '../../auth/dungeon-stair';
import type { StairBoard } from '../../data/overworld/dungeon-stair';
import type { HallOfFameEntry } from '../../data/overworld/dungeon-elite-four';
import { rollSummitLegend } from '../../data/overworld/dungeon-summit';
import type { TrailPartner } from '../../data/overworld/dungeon-trail';
import type { Species } from '../../data/ids/species';
import { getFrontierPartyLimit, getFrontierRule } from '../../data/overworld/dungeon-frontier';
import {
  FRONTIER_TEAM_SIZE,
  type FrontierBrain,
  FrontierRule,
  type Legend,
} from '../../data/overworld/experts';
import findKeyBrain from '../../overworld/dungeon/brains';
import { findKeySyndicate } from '../../overworld/dungeon/hideout';
import type { Syndicate } from '../../data/overworld/syndicate';
import { findLairLegend } from '../../overworld/dungeon/lair';
import type { Spawn } from '../../overworld/chunk-snapshot';
import { getFightPayKey } from '../../overworld/dungeon/fights';
import type { FloorFoe } from '../../overworld/dungeon/floor';
import { rentalOffer } from '../../overworld/stop/rental';
import { findKeyPartner } from '../../overworld/npcs/partners';
import {
  DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  getSeedKey,
  getSharedWindow,
} from '../../model/dungeon-record';

/**
 * What an entrance offers the player who walks up to it: their run to
 * go back into, a fresh run, or a gate already cleared this window
 */
export type DungeonEntryState = 'resume' | 'open' | 'cleared';

export interface DungeonEntry {
  ref: DungeonRef;
  /** The run the server answered with: the live one, or the last one this window */
  run: DungeonRunRecord | null;
  state: DungeonEntryState;
  /** The League tower's Hall of Fame, who cleared it this window; left out at any other gate */
  fame?: HallOfFameEntry[];
  /**
   * The floor a fresh run starts on, counted from 0. Above 0, the
   * entrance offers floor 1 beside it. Left out at gates that start at 0
   */
  start?: number;
  /** The partner who meets the player at a Companion Trail gate; left out at any other gate */
  partner?: TrailPartner;
  /** Whether that partner has already given the player their gift */
  gifted?: boolean;
  /** The Endless Stair's leaderboard, with the player's own best; left out at any other gate */
  stair?: StairBoard;
  /** The team that keeps a hideout, whose boss waits at the bottom; left out at any other gate */
  syndicate?: Syndicate;
  /** The house at a Frontier gate: its Brain, their rule and how many a run may bring */
  frontier?: FrontierHouse;
}

/** Who keeps a Frontier house and on what terms */
export interface FrontierHouse {
  brain: FrontierBrain;
  rule: FrontierRule;
  /** The most a run may lock: three, one at the Hall */
  limit: number;
}

/** What the Factory lays out for one fight, and how many the player takes off it */
export interface FightRental {
  offer: Spawn[];
  size: number;
}

/**
 * The Factory's table for a fight with a foe: drawn off the fight's pay
 * key, as the server draws it, so a reload deals the same six. Null for
 * a fight where the house lends nothing
 */
export function findFightRental(run: DungeonRunRecord, foe: FloorFoe): FightRental | null {
  if (findFrontierHouse(run.ref.key)?.rule !== FrontierRule.Rented) {
    return null;
  }
  return { offer: rentalOffer(getFightPayKey(run, foe)), size: FRONTIER_TEAM_SIZE };
}

/** The house at a Frontier gate, read off its key, or null at any other gate */
export function findFrontierHouse(key: string): FrontierHouse | null {
  const brain = findKeyBrain(key);

  if (brain == null) {
    return null;
  }
  return { brain, rule: getFrontierRule(brain), limit: getFrontierPartyLimit(brain) };
}

/** Whether an entrance is a Summit's, which opens only to a Champion */
export function isSummitEntry(entry: DungeonEntry): boolean {
  return entry.ref.kind === DungeonKind.Summit;
}

/**
 * Who waits at the top of a Summit: the legend of the open run's
 * window, or of the window open now for a fresh climb. Null at any
 * other gate
 */
export function findSummitSeat(entry: DungeonEntry, now: number): Legend | null {
  if (!isSummitEntry(entry)) {
    return null;
  }

  const seedKey =
    entry.run?.status === 'active'
      ? entry.run.seedKey
      : getSeedKey({ ...entry.ref, windowAt: getSharedWindow(now) });

  return rollSummitLegend(seedKey);
}

/**
 * Who waits at the end of a lair: the legendary of the open run's
 * window, or of the window open now for a fresh run. Null at any other
 * gate, or a lair with none
 */
export function findLairSeat(entry: DungeonEntry, now: number): Species | null {
  if (entry.ref.kind !== DungeonKind.Lair) {
    return null;
  }

  const windowAt = entry.run?.status === 'active' ? entry.run.ref.windowAt : getSharedWindow(now);

  return findLairLegend(entry.ref.key, windowAt);
}

/** The Hall of Fame at a League gate. A failed read lists nobody rather than barring the door */
async function readFame(ref: DungeonRef): Promise<HallOfFameEntry[]> {
  try {
    return await readHallOfFame(ref);
  } catch {
    return [];
  }
}

/** Whether a trail's partner has given their gift. A failed read greets the player as new */
async function readGifted(ref: DungeonRef): Promise<boolean> {
  try {
    return await readTrailGift(ref);
  } catch {
    return false;
  }
}

/** The Endless Stair's leaderboard. A failed read lists nobody rather than barring the door */
async function readBoard(): Promise<StairBoard> {
  try {
    return await readStairBoard();
  } catch {
    return { top: [], own: null };
  }
}

/** Where a fresh climb of a League tower starts. A failed read offers floor 1 alone */
async function readStart(ref: DungeonRef): Promise<number> {
  try {
    return await readDungeonStart(ref);
  } catch {
    return 0;
  }
}

/**
 * Read what an entrance offers. The server's answer decides: it hands
 * back the active run whatever its window, or else the last run this
 * window, so a cleared run there means the gate is shut until the
 * window turns. A failed or left run opens again, on the floor its
 * kind starts on
 */
export default async function readDungeonEntry(ref: DungeonRef): Promise<DungeonEntry> {
  const league = ref.kind === DungeonKind.EliteFour;
  const trail = ref.kind === DungeonKind.CompanionTrail;
  const stair = ref.kind === DungeonKind.EndlessStair;
  const [run, fame, start, gifted, board] = await Promise.all([
    readDungeonRun(ref),
    league ? readFame(ref) : Promise.resolve(undefined),
    league ? readStart(ref) : Promise.resolve(0),
    trail ? readGifted(ref) : Promise.resolve(false),
    stair ? readBoard() : Promise.resolve(undefined),
  ]);
  let state: DungeonEntryState = 'open';

  if (run?.status === 'active') {
    state = 'resume';
  } else if (run?.status === 'cleared') {
    state = 'cleared';
  }
  const entry: DungeonEntry = { ref, run, state };

  if (fame != null) {
    entry.fame = fame;
  }
  if (start > 0) {
    entry.start = start;
  }
  if (board != null) {
    entry.stair = board;
  }

  // A Frontier house is read off the gate, as its Brain is a fixture of the cell
  const house = findFrontierHouse(ref.key);

  if (house != null) {
    entry.frontier = house;
  }

  // A hideout's team is the ground's, read off the cell it stands on
  const syndicate = ref.kind === DungeonKind.Hideout ? findKeySyndicate(ref.key) : null;

  if (syndicate != null) {
    entry.syndicate = syndicate;
  }

  // A trail's partner is read off the gate, so the open sends the one standing there
  const partner = trail ? findKeyPartner(ref.key) : null;

  if (partner != null) {
    entry.partner = partner;
    entry.gifted = gifted;
  }
  return entry;
}
