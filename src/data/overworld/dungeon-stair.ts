import { MAX_LEVEL } from '../constants/levels';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import type { LevelBand } from '../../overworld/stop/levels';
import type Awards from '../ids/awards';
import { Items } from '../ids/items';
import { LEGENDS, LEGEND_HONORS } from './experts';

/**
 * The Endless Stair: a ladder with no top and no window, a gate of its
 * own out in the country. Each floor is one room with one ace trainer
 * before the stairs. The party is locked and only the player's own
 * medicine heals it, except for a full heal after every 8th floor. The
 * best floor reached is the score. The first time an account reaches
 * each 8th floor it is paid a cap and 2,500 gold times the floor; no
 * floor pays gold of its own (docs/strategy/dungeons.md, "Gold"). Only
 * a player who holds a legend's mark may climb. Pure, so the kind file,
 * the server and the tests read the same plan.
 *
 * Floors are counted from 1 here, the way the player reads them. A run
 * stores its floor from 0, so a run on `run.floor` stands on floor
 * `run.floor + 1`.
 */

/** Every this many floors, a milestone: a prize on the first reach and a heal once beaten */
export const STAIR_MILESTONE_EVERY = 8;

/** The first milestone that pays a Golden Bottle Cap; those below pay a Bottle Cap */
export const GOLDEN_CAP_FROM = 48;

/** What a milestone pays in gold for each floor climbed */
export const STAIR_MILESTONE_GOLD = 2500;

/** The label of the ace trainer on each floor's stairs */
export const STAIR_ACE_LABEL = 'stair-ace';

/**
 * The share of the country's chunks that hold a Stair gate: as many as
 * hold a Battle Frontier facility, the Summit's share
 */
export const STAIR_CHANCE = 1 / 40;

/** The draws of the Stair's gates: one site per chunk, under a name of its own */
export const STAIR_GATE_LABEL = 'stair';

/** How many players the leaderboard lists */
export const STAIR_BOARD_LIMIT = 100;

/**
 * The floor-to-level rule. The first floor stands this far under the
 * party's strongest, and each floor up adds `STAIR_LEVEL_STEP`, so
 * floor 6 meets the strongest and floor 48 stands 42 above it. The
 * strongest rather than the mean, so low fillers cannot drag the
 * floors down while one strong pokemon carries the climb
 */
export const STAIR_START_UNDER = 5;
export const STAIR_LEVEL_STEP = 1;

/** How far under the floor's level the weakest of a foe's party may stand */
export const STAIR_LEVEL_SPREAD = 3;

/** Every this many floors, the foe fields one more pokemon than the party it meets */
export const STAIR_PARTY_GROWTH = 16;

/** The most a foe fields */
const STAIR_PARTY_LIMIT = 6;

/** Whether a floor is a milestone: 8, 16, 24 and on */
export function isStairMilestone(floor: number): boolean {
  return floor > 0 && floor % STAIR_MILESTONE_EVERY === 0;
}

/** What reaching a floor pays the first time, or null for a floor that is no milestone */
export function getStairMilestone(floor: number): { item: Items; gold: number } | null {
  if (!isStairMilestone(floor)) {
    return null;
  }
  return {
    item: floor >= GOLDEN_CAP_FROM ? Items.GoldenBottleCap : Items.BottleCap,
    gold: STAIR_MILESTONE_GOLD * floor,
  };
}

/** Whether beating a floor's ace heals the party: only on a milestone floor */
export function isStairHealFloor(floor: number): boolean {
  return isStairMilestone(floor);
}

/**
 * The level band a floor's ace fields, from the run party's highest
 * level: the rule written once. Never under 1 or over the level cap
 */
export function getStairLevels(partyTop: number, floor: number): LevelBand {
  const top = Math.round(partyTop) - STAIR_START_UNDER + (floor - 1) * STAIR_LEVEL_STEP;
  const high = Math.min(MAX_LEVEL, Math.max(1, top));

  return [Math.max(1, high - STAIR_LEVEL_SPREAD), high];
}

/**
 * How many a floor's ace fields: as many as the party they meet, and
 * one more every 16 floors, up to six
 */
export function countStairParty(partySize: number, floor: number): number {
  const grown = partySize + Math.floor((floor - 1) / STAIR_PARTY_GROWTH);

  return Math.min(STAIR_PARTY_LIMIT, Math.max(1, grown));
}

/** What stands on every floor: one ace before the stairs */
export function listStairFoes(): FoeSpec[] {
  return [{ tier: 'guard', label: STAIR_ACE_LABEL }];
}

/** Whether a player holds any legend's mark, which opens every Stair */
export function holdsLegendMark(awards: ReadonlySet<Awards>): boolean {
  for (const legend of LEGENDS) {
    if (awards.has(LEGEND_HONORS[legend])) {
      return true;
    }
  }
  return false;
}

/** One line of the leaderboard */
export interface StairBoardEntry {
  nickname: string;
  /** The best floor reached, counted from 1 */
  best: number;
  /** Its place on the board, from 1; two players who reached one floor at once share it */
  rank: number;
}

/** The leaderboard, with the reader's own line */
export interface StairBoard {
  top: StairBoardEntry[];
  /** The reader's own best and rank, or null before their first climb */
  own: { best: number; rank: number } | null;
}
