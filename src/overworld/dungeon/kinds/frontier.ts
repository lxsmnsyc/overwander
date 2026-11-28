import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import { listFrontierFoes } from '../../../data/overworld/dungeon-frontier';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { type KindEntrance, createEntranceRef } from '../entrances';
import { type Floor, ladderFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The Battle Frontier's floors and its door. Every floor is one room in
 * a straight ladder: floors 0 to 5 hold a Factory trainer on the
 * stairs, and floor 6 holds the Brain alone. The door is the house the
 * world already lays, every `FrontierBrain` cell, so no gate is placed.
 */

function drawFrontierFloor(run: DungeonRunRecord): Floor {
  return ladderFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.Frontier,
    theme: null,
    foes: listFrontierFoes(run.floor),
  });
}

/**
 * The Frontier gate's look: orange trim, orange points and a star.
 * Proposed, awaiting the maintainer's approval, so the look is kept here
 * and in the `frontier` entry of `EMBLEM_PATHS` alone
 */
function registerFrontierGateStyle(): void {
  if (!hasGateStyle(GateStyle.BattleFrontier)) {
    registerGateStyle(GateStyle.BattleFrontier, {
      trim: '#d9732b',
      caps: createPointCap('#d9732b'),
      emblem: createIconEmblem('frontier'),
    });
  }
}

/** The Frontier's door: every `FrontierBrain` house, drawn as the Frontier gate */
export function createEntrance(): KindEntrance {
  registerFrontierGateStyle();
  return {
    kind: DungeonKind.Frontier,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.FrontierBrain
        ? createEntranceRef(chunk, cell, DungeonKind.Frontier)
        : null,
    style: GateStyle.BattleFrontier,
  };
}

export default function createFrontierFloors(): RunFloorSpec {
  return { kind: DungeonKind.Frontier, draw: drawFrontierFloor };
}
