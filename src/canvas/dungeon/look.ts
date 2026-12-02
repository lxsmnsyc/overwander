import Biome from '../../data/ids/biome';
import { CAVE_DARK_CELLS } from '../../data/overworld/cave';
import { FloorTile, isTile } from '../../data/overworld/dungeon-floors';
import {
  CHAMPION_LABEL,
  CHAMPION_ROOM,
  LANDING_FLOOR,
  MEMBER_LABEL,
  getFoeMember,
  getRoomMember,
} from '../../data/overworld/dungeon-elite-four';
import {
  LEGEND_LABEL,
  drawSummitAce,
  getLegendSheet,
  getSummitAceSheet,
  rollSummitLegend,
} from '../../data/overworld/dungeon-summit';
import {
  drawTrailTrainer,
  getTrailTrainerSeed,
  getTrailTrainerSheet,
} from '../../data/overworld/dungeon-trail';
import { BRAIN_LABEL } from '../../data/overworld/dungeon-frontier';
import { TYPE_COLORS, Types } from '../../data/constants/types';
import {
  CHAMPION_CHARSETS,
  ELITE_MEMBER_CHARSETS,
  ELITE_MEMBER_TYPES,
  FRONTIER_BRAIN_CHARSETS,
} from '../../data/overworld/experts';
import { BOSS_LABEL, EXECUTIVE_LABEL } from '../../data/overworld/dungeon-hideout';
import Npc from '../../data/overworld/npc';
import {
  EXECUTIVE_CHARSETS,
  SYNDICATE_BOSS_CHARSETS,
  SYNDICATE_GRUNT_CHARSETS,
} from '../../data/overworld/syndicate';
import { DungeonKind } from '../../model/dungeon-record';
import type { Floor, FloorFoe } from '../../overworld/dungeon/floor';
import findKeyBrain from '../../overworld/dungeon/brains';
import { drawFloorExecutive, findKeySyndicate } from '../../overworld/dungeon/hideout';
import findKeyTower from '../../overworld/dungeon/towers';
import { PuzzleTheme } from '../../overworld/dungeon/puzzles';
import { npcSheet } from '../../overworld/npcs';
import { type FloorSkin, registerSkin } from './skins';
import drawBase from './skins/looks/base';
import drawFacility from './skins/looks/facility';
import { drawChampionHall, drawMemberHall } from './skins/looks/hall';
import drawLair from './skins/looks/lair';
import drawSummit from './skins/looks/summit';
import drawTower from './skins/looks/tower';
import drawTrail from './skins/looks/trail';
import { readHex } from './skins/pixels';
import { findKeyPartner } from '../../overworld/npcs/partners';

/**
 * What a floor is drawn as on the board: which countries the terrain
 * sheet lends its ground and its rock, and how far the player's light
 * reaches.
 *
 * The floor goes through the board's own terrain drawing, the way a cave
 * chunk does: floor cells are cave ground, rock cells are `wall` cells a
 * level up, bare, so the sheet rings them with its cliff and the
 * laid-back board stands that cliff up as a face. Victory Road and a plain
 * cave are the mountain's stone.
 *
 * Every other kind has a look of its own (`skin`, from `skins/`): its own
 * floor, wall tops and faces, stairs, lamp and backdrop, drawn as terrains
 * the board's sheet does not hold. The country it names is then only the
 * one a floor's spawns and scenery are read in
 */
export interface FloorLook {
  /** The country of a floor cell, whose ground (or paving) is the floor */
  ground: Biome;
  /** Whether the floor is paved in its country's paving */
  paved: boolean;
  /** The country of a rock cell, whose cliff rings the rock */
  rock: Biome;
  /** How far the player's own light reaches, in cells */
  light: number;
  /** How much light reaches past it, from 0 (the cave's black) to 1 */
  dim: number;
  /**
   * The look of a kind that is not a cave: its own floor, walls, stairs and light.
   * Null where the floor is a cave, drawn from the country's sheet as above
   */
  skin: FloorSkin | null;
  /**
   * A floor of several halls drawn one look each, south to north (the League's
   * five), or null where the whole floor takes `skin`. `skin` is then the first
   */
  halls: FloorSkin[] | null;
}

type KindLook = Omit<FloorLook, 'light' | 'dim' | 'skin' | 'halls'>;

/** The League tower's grey stone, which a plain cave shares */
const STONE: KindLook = { ground: Biome.Mountain, paved: false, rock: Biome.Mountain };

/** Each kind's look; a kind left out is a plain cave */
const LOOKS: Partial<Record<DungeonKind, KindLook>> = {
  // The volcano's paving is the sheet's dark cobbles at their greyest, the nearest to slate
  [DungeonKind.Hideout]: { ground: Biome.Volcano, paved: true, rock: Biome.Mountain },
  [DungeonKind.Lair]: { ground: Biome.Volcano, paved: false, rock: Biome.Volcano },
  [DungeonKind.EliteFour]: STONE,
  [DungeonKind.VictoryRoad]: STONE,
};

/**
 * How far the light reaches on a floor, in cells, and how dark it is past
 * it. A floor is dim rather than black: the way on is seen a room ahead,
 * and the pool round the player is where it is bright
 */
const FLOOR_LIGHT = 7.5;
/** The mockup's 0.72 dark past the light, as the light that still reaches */
const FLOOR_DIM = 1 - 0.72;
/** A floor with a Dark room keeps only a glimmer past its two cells */
const DARK_FLOOR_DIM = 0.08;

/**
 * Cells round the player a wide screen frames on a floor, about twenty
 * across, so a charset stands about two cells tall as in the mockup. The
 * chunk view drawing the floor takes it as its own `framing`
 */
export const FLOOR_FRAMING = 8;

/** Whether a floor holds a dark room, which cuts the light to the dark-cave reach */
export function hasDarkRoom(floor: Floor): boolean {
  for (const puzzle of floor.puzzles) {
    if (puzzle.theme === PuzzleTheme.Dark) {
      return true;
    }
  }
  return false;
}

/**
 * How a kind's floor is drawn. On a floor with a dark room, `sight` is how
 * far the party sees (`getSightRadius`), which is 2 until a light is named
 */
export function getFloorLook(
  kind: DungeonKind,
  floor: Floor,
  sight: number = CAVE_DARK_CELLS,
): FloorLook {
  const dark = hasDarkRoom(floor);
  const halls = kind === DungeonKind.EliteFour ? findHallSkins(floor) : null;
  const skin = halls?.[0] ?? findSkin(kind);

  return {
    ...(LOOKS[kind] ?? STONE),
    light: dark ? sight : FLOOR_LIGHT,
    dim: dark ? DARK_FLOOR_DIM : (skin?.spec.ambient ?? FLOOR_DIM),
    skin,
    halls,
  };
}

/**
 * The look of a floor row: the hall it falls in on a floor of several, the
 * floor's one look on any other. A hall owns the rows down to the middle of
 * the flight below it, so a flight changes look half way up
 */
export function readSkinAt(look: FloorLook, floor: Floor, y: number): FloorSkin | null {
  const { halls } = look;

  if (halls == null || floor.flights == null) {
    return look.skin;
  }
  for (const flight of floor.flights) {
    if (y > flight.y + (flight.h >> 1)) {
      return halls[flight.from] ?? look.skin;
    }
  }
  return halls.at(-1) ?? look.skin;
}

/**
 * The look a floor is drawn in: each kind of dungeon has its own, and the
 * League's halls each take their member's type colour (`findHallSkins`). A
 * cave stays a cave: the Victory Road floors of the tower and the Reserved
 * kind keep the mountain's stone, and so does any kind this does not name
 */
function findSkin(kind: DungeonKind): FloorSkin | null {
  switch (kind) {
    case DungeonKind.Summit:
      return registerSkin('summit', drawSummit);
    case DungeonKind.Lair:
      return registerSkin('lair', drawLair);
    case DungeonKind.CompanionTrail:
      return registerSkin('trail', drawTrail);
    case DungeonKind.EndlessStair:
      return registerSkin('tower', drawTower);
    case DungeonKind.Frontier:
      return registerSkin('facility', drawFacility);
    case DungeonKind.Hideout:
      return registerSkin('base', drawBase);
    default:
      return null;
  }
}

/**
 * A League floor's halls, south to north: Victory Road's floors (below the
 * landing) are caves and have none, the League floor's four member halls are
 * worked in their member's type colour and the Champion's is the grandest.
 * A key that names no tower gives the Normal type's grey
 */
function findHallSkins(floor: Floor): FloorSkin[] | null {
  if (readFloorIndex(floor.id) < LANDING_FLOOR) {
    return null;
  }

  const tower = findKeyTower(readFloorKey(floor.id));
  const halls: FloorSkin[] = [];

  for (let room = 0; room < CHAMPION_ROOM; room++) {
    const member = tower == null ? null : getRoomMember(tower, room);
    const type = member == null ? Types.Normal : ELITE_MEMBER_TYPES[member];

    halls.push(
      registerSkin(`hall-${type}`, () =>
        drawMemberHall(`hall-${type}`, readHex(TYPE_COLORS[type])),
      ),
    );
  }
  halls.push(registerSkin('hall-champion', drawChampionHall));
  return halls;
}

/** Whether a floor cell is rock; anything off the grid is */
export function isRock(floor: Floor, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= floor.width || y >= floor.height) {
    return true;
  }
  return isTile(floor.tiles, y * floor.width + x, FloorTile.Wall);
}

/** The ace trainers the mockup stands on a floor, one coat or the other by foe */
const ACE_SHEETS = ['characters/hgss/ace-trainer', 'characters/hgss/ace-trainer-f'];

/**
 * The seed key a floor was drawn from: its id is `${seedKey}:${floor}`,
 * and the seed key is `${key}:${windowAt}`
 */
export function readFloorSeedKey(floorId: string): string {
  return floorId.slice(0, floorId.lastIndexOf(':'));
}

/** The floor index a floor id names, its last part */
function readFloorIndex(floorId: string): number {
  return Number(floorId.slice(floorId.lastIndexOf(':') + 1));
}

/** The entrance key a floor was drawn under, the seed key without its window */
function readFloorKey(floorId: string): string {
  const seedKey = readFloorSeedKey(floorId);

  return seedKey.slice(0, seedKey.lastIndexOf(':'));
}

/**
 * The League tower's Champion or the room's member in their own first
 * sheet, read off the tower whose key drew the floor. Null for any
 * other foe, or a key that names no tower
 */
function findTowerSheet(floor: Floor, foe: FloorFoe): string | null {
  if (foe.label !== CHAMPION_LABEL && foe.label !== MEMBER_LABEL) {
    return null;
  }

  const tower = findKeyTower(readFloorKey(floor.id));

  if (tower == null) {
    return null;
  }
  if (foe.label === CHAMPION_LABEL) {
    return CHAMPION_CHARSETS[tower.champion][0] ?? null;
  }

  const member = getFoeMember(tower, foe.id);

  return member == null ? null : (ELITE_MEMBER_CHARSETS[member][0] ?? null);
}

/**
 * A hideout foe in its syndicate's own coat: the team's grunt, the
 * floor's executive or the boss, read off the key that drew the floor.
 * The Rocket grunt's coat for a key that names no team
 */
function findHideoutSheet(floor: Floor, foe: FloorFoe): string {
  const syndicate = findKeySyndicate(readFloorKey(floor.id));
  const fallback = npcSheet(Npc.RocketGrunt);

  if (syndicate == null) {
    return fallback;
  }
  if (foe.label === BOSS_LABEL) {
    return SYNDICATE_BOSS_CHARSETS[syndicate]?.[0] ?? fallback;
  }
  if (foe.label === EXECUTIVE_LABEL) {
    const executive = drawFloorExecutive(
      syndicate,
      readFloorSeedKey(floor.id),
      readFloorIndex(floor.id),
    );

    return (executive == null ? null : EXECUTIVE_CHARSETS[executive]?.[0]) ?? fallback;
  }
  return SYNDICATE_GRUNT_CHARSETS[syndicate]?.[0] ?? fallback;
}

/**
 * The charset a foe stands in, on the board and on the battle row
 * alike. A hideout is a syndicate's, so its foes wear that team's coats.
 * The League tower's members and Champion, the Summit's legend and
 * aces, the Endless Stair's aces, the Companion Trail's trainers and
 * the Frontier's Brain wear their own, read off
 * the floor's seed. Everyone else wears
 * an ace trainer's, picked by the foe's place in the floor's list so a
 * floor keeps its coats
 */
export function getFoeSheet(kind: DungeonKind, floor: Floor, foe: FloorFoe): string {
  if (kind === DungeonKind.Hideout) {
    return findHideoutSheet(floor, foe);
  }
  if (kind === DungeonKind.EliteFour) {
    const own = findTowerSheet(floor, foe);

    if (own != null) {
      return own;
    }
  }
  if (kind === DungeonKind.Summit) {
    const seedKey = readFloorSeedKey(floor.id);

    // The legend of the floor's window, and each ace in their own class's coat
    if (foe.label === LEGEND_LABEL) {
      return getLegendSheet(rollSummitLegend(seedKey));
    }

    const seed = `${seedKey}:${foe.id}`;

    return getSummitAceSheet(drawSummitAce(seed), seed);
  }
  // Each floor of the Stair keeps one ace, in a coat of the class drawn from the floor's seed
  if (kind === DungeonKind.EndlessStair) {
    const seed = `${readFloorSeedKey(floor.id)}:${foe.id}`;

    return getSummitAceSheet(drawSummitAce(seed), seed);
  }
  // The Frontier's Brain stands in their own first sheet, read off the house whose key drew the floor
  if (kind === DungeonKind.Frontier && foe.label === BRAIN_LABEL) {
    const brain = findKeyBrain(readFloorKey(floor.id));
    const own = brain == null ? null : FRONTIER_BRAIN_CHARSETS[brain][0];

    if (own != null) {
      return own;
    }
  }
  if (kind === DungeonKind.CompanionTrail) {
    const partner = findKeyPartner(readFloorKey(floor.id));

    // The pair's first trainer, in a coat of the class drawn for them out of the partner's route
    if (partner != null) {
      const seed = getTrailTrainerSeed(readFloorSeedKey(floor.id), foe.id, 0);

      return getTrailTrainerSheet(drawTrailTrainer(partner, seed), seed);
    }
  }
  return ACE_SHEETS[floor.foes.indexOf(foe) % ACE_SHEETS.length] ?? ACE_SHEETS[0];
}
