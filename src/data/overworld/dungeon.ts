import { DungeonKind } from '../../model/dungeon-record';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import {
  ACE_TRAINER_GOLD,
  CHAMPION_GOLD,
  ELITE_GOLD,
  EXECUTIVE_GOLD,
  FRONTIER_GOLD,
  GIOVANNI_GOLD,
  type GoldBand,
  LEGEND_GOLD,
  ROCKET_GRUNT_GOLD,
} from '../../overworld/stop/gold';

/**
 * What a dungeon fight pays, by the kind of dungeon and the foe's tier.
 *
 * A fight pays what the same foe pays as a stop, so the bands are the
 * stops' own (`src/overworld/stop/gold.ts`). The three a stop has no
 * match for are here: a lair's hordes, its legendary, and the Companion
 * Trail's trainers. The table is the one in docs/strategy/dungeons.md,
 * "Gold". Each purse is paid once per window, and Luck Incense doubles
 * it as it does every purse.
 */

export type FoeTier = FoeSpec['tier'];

/** What each tier of foe pays in one kind of dungeon; null pays nothing */
export type DungeonPurses = Readonly<Record<FoeTier, GoldBand | null>>;

/** A lair's hordes in its rooms */
export const LAIR_HORDE_GOLD: GoldBand = [10000, 25000];

/** The legendary at the foot of a lair: one fixed purse, since the prize is the legendary */
export const LAIR_LEGEND_GOLD: GoldBand = [80000, 80000];

/** A Companion Trail's trainers, room and stairs alike: a little gold, since the gift is the prize */
export const COMPANION_TRAINER_GOLD: GoldBand = [2500, 7500];

/** How many of the League tower's floors are Victory Road, whose guards are ace trainers */
export const VICTORY_ROAD_FLOORS = 3;

const NOTHING: DungeonPurses = { room: null, guard: null, boss: null, horde: null };

/**
 * The purses by kind. The League tower's guards are the Elite Four;
 * `getDungeonPurse` pays its Victory Road floors' guards as ace trainers
 */
export const DUNGEON_PURSES: Readonly<Record<DungeonKind, DungeonPurses>> = {
  [DungeonKind.Hideout]: {
    room: ROCKET_GRUNT_GOLD,
    guard: EXECUTIVE_GOLD,
    boss: GIOVANNI_GOLD,
    horde: ROCKET_GRUNT_GOLD,
  },
  [DungeonKind.Lair]: {
    room: LAIR_HORDE_GOLD,
    guard: ACE_TRAINER_GOLD,
    boss: LAIR_LEGEND_GOLD,
    horde: LAIR_HORDE_GOLD,
  },
  [DungeonKind.EliteFour]: {
    room: ACE_TRAINER_GOLD,
    guard: ELITE_GOLD,
    boss: CHAMPION_GOLD,
    horde: ACE_TRAINER_GOLD,
  },
  // Reserved and unused: Victory Road is the League tower's first floors
  [DungeonKind.VictoryRoad]: NOTHING,
  [DungeonKind.Frontier]: {
    room: null,
    guard: ACE_TRAINER_GOLD,
    boss: FRONTIER_GOLD,
    horde: null,
  },
  // The Stair has no window, so its easy floors would be farmed: it pays
  // only its milestones, under a reason of their own
  [DungeonKind.EndlessStair]: NOTHING,
  [DungeonKind.CompanionTrail]: {
    room: COMPANION_TRAINER_GOLD,
    guard: COMPANION_TRAINER_GOLD,
    boss: null,
    horde: COMPANION_TRAINER_GOLD,
  },
  [DungeonKind.Summit]: {
    room: ACE_TRAINER_GOLD,
    guard: ACE_TRAINER_GOLD,
    boss: LEGEND_GOLD,
    horde: ACE_TRAINER_GOLD,
  },
};

/** The band a beaten foe's purse is rolled in, or null for a foe that pays nothing */
export function getDungeonPurse(kind: DungeonKind, tier: FoeTier, floor: number): GoldBand | null {
  // Victory Road's stairs are held by ace trainers, not by the Elite Four
  if (kind === DungeonKind.EliteFour && tier === 'guard' && floor < VICTORY_ROAD_FLOORS) {
    return ACE_TRAINER_GOLD;
  }
  return DUNGEON_PURSES[kind]?.[tier] ?? null;
}
