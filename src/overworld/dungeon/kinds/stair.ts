import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import {
  STAIR_CHANCE,
  STAIR_GATE_LABEL,
  listStairFoes,
} from '../../../data/overworld/dungeon-stair';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { Depth } from '../../depth';
import { type KindEntrance, createEntranceRef } from '../entrances';
import { type Floor, ladderFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The Endless Stair's floors and its gate. Every floor is one room in a
 * straight ladder, with one ace before the stairs, and there is no top
 * floor. The gate stands alone out in the country, placed by a draw of
 * its own: a chance of one in forty a chunk, which stands in about 1.6%
 * of country chunks (one in sixty-five), less where no cell is free.
 */

function drawStairFloor(run: DungeonRunRecord): Floor {
  return ladderFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.EndlessStair,
    theme: null,
    foes: listStairFoes(),
  });
}

/**
 * The Stair gate's look: teal trim, pale teal points and stairs climbing
 * with an arrow. Proposed, awaiting the maintainer's approval, so the
 * look is kept here and in the `stair` entry of `EMBLEM_PATHS` alone
 */
function registerStairGateStyle(): void {
  if (!hasGateStyle(GateStyle.EndlessStair)) {
    registerGateStyle(GateStyle.EndlessStair, {
      trim: '#2a8c9c',
      caps: createPointCap('#cdeaee'),
      emblem: createIconEmblem('stair'),
    });
  }
}

/** The Stair's gates: one site per country chunk, standing in about one in sixty-five */
export function createEntrance(): KindEntrance {
  registerStairGateStyle();
  return {
    kind: DungeonKind.EndlessStair,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.DungeonGate
        ? createEntranceRef(chunk, cell, DungeonKind.EndlessStair)
        : null,
    plan: (chunk) =>
      chunk.world.depth === Depth.Surface
        ? [{ label: STAIR_GATE_LABEL, chance: STAIR_CHANCE }]
        : [],
    style: GateStyle.EndlessStair,
  };
}

export default function createStairFloors(): RunFloorSpec {
  return { kind: DungeonKind.EndlessStair, draw: drawStairFloor };
}
