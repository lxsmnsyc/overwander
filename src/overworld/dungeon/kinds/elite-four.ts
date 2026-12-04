import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import {
  CHAMPION_HALL_ROWS,
  CHAMPION_STAIRS,
  LEAGUE_HALL_WIDTH,
  LEAGUE_STAIRS_WIDTH,
  MEMBER_HALL_ROWS,
  MEMBER_STAIRS,
} from '../../../data/overworld/dungeon-approaches';
import {
  CHAMPION_LABEL,
  LANDING_FLOOR,
  MEMBER_LABEL,
  MEMBER_ROOMS,
} from '../../../data/overworld/dungeon-elite-four';
import {
  getRoadTheme,
  isRoadFloor,
  listRoadFoes,
} from '../../../data/overworld/dungeon-victory-road';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { type KindEntrance, createEntranceRef } from '../entrances';
import { buildApproach } from '../approach';
import { type Floor, type FoeSpec, generateFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The League tower's floors and its door. Victory Road (floors 0 to 2)
 * is three generated floors, boulders, ledges and gates in that order,
 * each with two ace trainers in its rooms and an ace on its stairs.
 * Floor 3 is the League itself, one floor of five halls: the four Elite
 * Four members' in order, each joined to the next by a wide staircase
 * sealed until its member is beaten, and the Champion's at the top of a
 * longer one.
 */

/** What stands on one tower floor */
export function listTowerFoes(floor: number): FoeSpec[] {
  // Victory Road: aces in the rooms and on the stairs
  if (isRoadFloor(floor)) {
    return listRoadFoes();
  }

  // The League floor: the four members from the south up, then the Champion at the top
  const foes: FoeSpec[] = [];

  for (let at = 0; at < MEMBER_ROOMS; at++) {
    foes.push({ tier: 'guard', label: MEMBER_LABEL });
  }
  foes.push({ tier: 'boss', label: CHAMPION_LABEL });
  return foes;
}

/**
 * The League floor: five grand halls with a colonnade down each side, three short stairs
 * between the members and a long one to the Champion, whose hall is the deepest
 */
function drawLeagueFloor(run: DungeonRunRecord): Floor {
  const halls: number[] = [];
  const flights: number[] = [];

  for (let at = 0; at < MEMBER_ROOMS; at++) {
    halls.push(MEMBER_HALL_ROWS);
  }
  halls.push(CHAMPION_HALL_ROWS);
  for (let at = 1; at < MEMBER_ROOMS; at++) {
    flights.push(MEMBER_STAIRS);
  }
  flights.push(CHAMPION_STAIRS);
  return buildApproach(
    {
      seedKey: run.seedKey,
      floor: LANDING_FLOOR,
      kind: DungeonKind.EliteFour,
      theme: null,
      foes: listTowerFoes(LANDING_FLOOR),
    },
    {
      halls,
      flights,
      sealed: true,
      width: LEAGUE_HALL_WIDTH,
      stairs: LEAGUE_STAIRS_WIDTH,
      colonnade: true,
    },
  );
}

/**
 * A Victory Road floor: its theme's puzzle rooms on the way to the
 * stairs, and its side branches each ending in a room fight. The road
 * holds no stash, so the fallback maze's stashes are dropped too
 */
function drawRoadFloor(run: DungeonRunRecord): Floor {
  const floor = generateFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.EliteFour,
    theme: getRoadTheme(run.floor, run.seedKey),
    foes: listTowerFoes(run.floor),
    branchEnds: 'trainers',
  });

  return { ...floor, stashes: [] };
}

function drawTowerFloor(run: DungeonRunRecord): Floor {
  if (isRoadFloor(run.floor)) {
    return drawRoadFloor(run);
  }
  return drawLeagueFloor(run);
}

/** The League gate's look: gold trim, gold points and the crown */
function registerLeagueGateStyle(): void {
  if (!hasGateStyle(GateStyle.LeagueGate)) {
    registerGateStyle(GateStyle.LeagueGate, {
      trim: '#c79a2c',
      caps: createPointCap('#e0b03a'),
      emblem: createIconEmblem('league'),
    });
  }
}

/** The tower's door: every town's `EliteFour` lot, drawn as the League gate */
export function createEntrance(): KindEntrance {
  registerLeagueGateStyle();
  return {
    kind: DungeonKind.EliteFour,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.EliteFour
        ? createEntranceRef(chunk, cell, DungeonKind.EliteFour)
        : null,
    style: GateStyle.LeagueGate,
  };
}

export default function createEliteFourFloors(): RunFloorSpec {
  return { kind: DungeonKind.EliteFour, draw: drawTowerFloor };
}
