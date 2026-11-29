import {
  type FoeTier,
  VICTORY_ROAD_FLOORS,
  getDungeonPurse,
} from '../../../data/overworld/dungeon';
import { ROOM_FIGHTS_MAX } from '../../../data/overworld/dungeon-floors';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import {
  ACE_OUTFIT,
  BOSS_OUTFIT,
  CHAMPION_OUTFIT,
  ELITE_OUTFIT,
  EXECUTIVE_OUTFIT,
  FRONTIER_OUTFIT,
  LEGEND_OUTFIT,
  PLAIN_OUTFIT,
  type StopOutfit,
} from '../../stop/outfits';
import {
  CHAMPION_PARTY_LEVELS,
  ELITE_PARTY_LEVELS,
  EXECUTIVE_PARTY_LEVELS,
  FRONTIER_PARTY_LEVELS,
  GIOVANNI_PARTY_LEVELS,
  LEGEND_PARTY_LEVELS,
  type LevelBand,
  ROCKET_PARTY_LEVELS,
} from '../../stop/levels';
import { rollStopGold } from '../../stop/gold';
import { ACE_TRAINER_LEVELS, TYPE_TRAINER_LEVELS } from '../../../data/overworld/trainers';
import { ACE_CLASSES, TRAINER_CHARSETS } from '../../../data/overworld/trainers/classes';
import { trainerNameIn } from '../../../data/overworld/trainers/names';
import { getFoeSheet } from '../../../canvas/dungeon/look';
import type { Floor, FloorFoe } from '../floor';

/**
 * The rules of a fight inside a dungeon run that both sides can read:
 * the key a purse is paid once under, which foes pay at all, how a
 * foe's party is raised, and the battle id that ties a fight to its
 * run and foe. Pure, so the server and the tests share it.
 */

/** A foe on a run's floor, as a kind's roster is asked about it */
export type DungeonFoe = FloorFoe;

/** Who a foe is on the battle row: a name, and the sheet they stand in */
export interface FoeFace {
  name: string;
  sprite: string;
}

/**
 * An ace trainer on a floor: the sheet the board stands them in, and
 * the name of the Ace class that wears it. Null for a sheet no Ace
 * wears, so the battle row keeps the foe's label
 */
export function describeAceFoe(kind: DungeonKind, floor: Floor, foe: FloorFoe): FoeFace | null {
  const sprite = getFoeSheet(kind, floor, foe);

  for (const ace of ACE_CLASSES) {
    if (TRAINER_CHARSETS[ace].includes(sprite)) {
      return { name: trainerNameIn(ace, sprite), sprite };
    }
  }
  return null;
}

/** How a foe's party is raised: its level band, its outfit, and whether it fields shadows */
export interface FoeStaging {
  levels: LevelBand;
  outfit: StopOutfit;
  shadow: boolean;
}

/**
 * The key a fight's purse is paid once under: the entrance, the run's
 * own window (never the clock's), and the foe, whose id names its
 * floor and room. The player is the marker row's own column
 */
export function getFightPayKey(run: DungeonRunRecord, foe: DungeonFoe): string {
  return `${run.ref.key}:${run.ref.windowAt}:fight:${foe.id}`;
}

/**
 * Whether beating a foe pays at all. Guards and bosses always do; of
 * the room fights and hordes only the first two on the floor do, so a
 * floor never pays more than its two room fights and its stairs
 */
export function isPayingFoe(floor: Floor, foe: DungeonFoe): boolean {
  if (foe.tier === 'guard' || foe.tier === 'boss') {
    return true;
  }

  let seen = 0;

  for (const placed of floor.foes) {
    if (placed.tier !== 'room' && placed.tier !== 'horde') {
      continue;
    }
    if (placed.id === foe.id) {
      return true;
    }
    seen += 1;
    if (seen >= ROOM_FIGHTS_MAX) {
      return false;
    }
  }
  return false;
}

/**
 * A won fight's purse before Luck Incense: rolled in the kind's band
 * for the foe's tier, seeded by the pay key and the player, so asking
 * again answers the same. Zero for a foe that pays nothing
 */
export function rollFightPurse(
  run: DungeonRunRecord,
  floor: Floor,
  foe: DungeonFoe,
  player: string,
): number {
  const band = getDungeonPurse(run.ref.kind, foe.tier, run.floor);

  if (band == null || !isPayingFoe(floor, foe)) {
    return 0;
  }
  return rollStopGold(`${getFightPayKey(run, foe)}:purse:${player}`, band);
}

/**
 * The start of every battle id a run's fight with a foe takes. Only the
 * server writes battle rows, so a battle whose id starts so was staged
 * for this run and this foe and no other
 */
export function getFightBattlePrefix(runId: string, foeId: string): string {
  return `${getRunBattlePrefix(runId)}${foeId}:`;
}

/** The start of every battle id any of a run's fights takes */
export function getRunBattlePrefix(runId: string): string {
  return `dungeon:${runId}:`;
}

/** Whether a battle id was staged for this run's fight with this foe */
export function isFightBattle(battleId: string, runId: string, foeId: string): boolean {
  const prefix = getFightBattlePrefix(runId, foeId);

  // What follows the prefix is a document id, which holds no colon, so
  // a foe id cannot be stretched to claim another foe's battle
  return (
    battleId.startsWith(prefix) &&
    battleId.length > prefix.length &&
    !battleId.slice(prefix.length).includes(':')
  );
}

/** How far under the run party's strongest a trail trainer may stand */
export const TRAIL_LEVEL_SPREAD = 5;

const PLAIN: FoeStaging = { levels: TYPE_TRAINER_LEVELS, outfit: PLAIN_OUTFIT, shadow: false };
const ACE: FoeStaging = { levels: ACE_TRAINER_LEVELS, outfit: ACE_OUTFIT, shadow: false };
const ELITE: FoeStaging = { levels: ELITE_PARTY_LEVELS, outfit: ELITE_OUTFIT, shadow: false };
const CHAMPION: FoeStaging = {
  levels: CHAMPION_PARTY_LEVELS,
  outfit: CHAMPION_OUTFIT,
  shadow: false,
};
const LEGEND: FoeStaging = { levels: LEGEND_PARTY_LEVELS, outfit: LEGEND_OUTFIT, shadow: false };
const SUMMIT_ACE: FoeStaging = {
  levels: LEGEND_PARTY_LEVELS,
  outfit: ACE_OUTFIT,
  shadow: false,
};
const FRONTIER: FoeStaging = {
  levels: FRONTIER_PARTY_LEVELS,
  outfit: FRONTIER_OUTFIT,
  shadow: false,
};

/**
 * How a foe's party is raised, by the stop it stands for: a hideout's
 * grunts, executive and boss are Team Rocket's ranks, the League's room
 * trainers are aces, its guards the Elite Four and its boss the
 * Champion, and so on. A kind node may refine its own. `partyTop` is
 * the run party's highest level, read for a kind with a partner
 */
export function stageDungeonFoe(
  kind: DungeonKind,
  tier: FoeTier,
  floor: number,
  partyTop?: number,
): FoeStaging {
  // The Companion Trail is the easy kind: its trainers stand just under
  // the run party's strongest, so a low filler does not drag them down
  if (kind === DungeonKind.CompanionTrail) {
    return {
      ...PLAIN,
      levels:
        partyTop == null ? PLAIN.levels : [Math.max(1, partyTop - TRAIL_LEVEL_SPREAD), partyTop],
    };
  }
  if (kind === DungeonKind.Hideout) {
    if (tier === 'boss') {
      return { levels: GIOVANNI_PARTY_LEVELS, outfit: BOSS_OUTFIT, shadow: true };
    }
    if (tier === 'guard') {
      return { levels: EXECUTIVE_PARTY_LEVELS, outfit: EXECUTIVE_OUTFIT, shadow: true };
    }
    return { levels: ROCKET_PARTY_LEVELS, outfit: PLAIN_OUTFIT, shadow: true };
  }
  if (kind === DungeonKind.EliteFour) {
    if (tier === 'boss') {
      return CHAMPION;
    }
    return tier === 'guard' && floor >= VICTORY_ROAD_FLOORS ? ELITE : ACE;
  }
  // The Summit's aces are raised in the legend's band, so the climb is the legend's own height
  if (kind === DungeonKind.Summit) {
    return tier === 'boss' ? LEGEND : SUMMIT_ACE;
  }
  if (kind === DungeonKind.Frontier) {
    return FRONTIER;
  }
  // A lair's hordes are wild: what they were rolled with, in the floor's band the kind
  // sets. Its legendary is built by the kind, at the ceiling
  if (kind === DungeonKind.Lair) {
    return tier === 'boss' ? LEGEND : PLAIN;
  }
  if (kind === DungeonKind.EndlessStair) {
    return ACE;
  }
  return PLAIN;
}
