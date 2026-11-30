import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import {
  ACE_LABEL,
  CHAMPION_FLOOR,
  CHAMPION_LABEL,
  LADDER_TRAINERS,
  MEMBER_LABEL,
} from '../../../data/overworld/dungeon-elite-four';
import {
  getRoadTheme,
  isRoadFloor,
  listRoadFoes,
} from '../../../data/overworld/dungeon-victory-road';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { type KindEntrance, createEntranceRef } from '../entrances';
import { type Floor, type FoeSpec, generateFloor, ladderFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The League tower's floors and its door. Victory Road (floors 0 to 2)
 * is three generated floors, boulders, ledges and gates in that order,
 * each with two ace trainers in its rooms and an ace on its stairs.
 * Floors 3 to 6 are one ladder room each, an Elite Four member on the
 * stairs with two of their trainers, and floor 7 is the Champion alone.
 */

/** What stands on one tower floor */
export function listTowerFoes(floor: number): FoeSpec[] {
  // The top: the Champion, with nobody before them
  if (floor >= CHAMPION_FLOOR) {
    return [{ tier: 'boss', label: CHAMPION_LABEL }];
  }

  // Victory Road: aces in the rooms and on the stairs
  if (isRoadFloor(floor)) {
    return listRoadFoes();
  }

  // A member's floor: the member on the stairs and their trainers in the room
  const foes: FoeSpec[] = [{ tier: 'guard', label: MEMBER_LABEL }];

  for (let at = 0; at < LADDER_TRAINERS; at += 1) {
    foes.push({ tier: 'room', label: ACE_LABEL });
  }
  return foes;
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
  return ladderFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.EliteFour,
    theme: null,
    foes: listTowerFoes(run.floor),
  });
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
