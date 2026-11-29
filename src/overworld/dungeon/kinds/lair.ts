import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createCrystalCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import {
  LAIR_GATE_LABEL,
  LAIR_GATE_REACH,
  countLairFloors,
  drawLairThemes,
  listLairFoes,
} from '../../../data/overworld/dungeon-lair';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import type Chunk from '../../chunk';
import { Depth } from '../../depth';
import { listStageableLairs, readDrawnSurface } from '../../lair-hosts';
import { type GateSite, type KindEntrance, createEntranceRef } from '../entrances';
import { type Floor, generateFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The legendary lairs' floors and gates. Each floor is a generated
 * floor of one puzzle theme drawn for it (ice, cracked floor or dark
 * floor), with two wild hordes in its rooms and a third on its stairs;
 * the last floor ends in the lair's legendary instead of stairs. A run
 * has 3 to 7 floors, and the lair's corridors wander like a cave's.
 * One gate beside each legendary lair on the surface, placed by a draw
 * of its own anchored to the lair's cell.
 */

function drawLairFloor(run: DungeonRunRecord): Floor {
  const floors = countLairFloors(run.seedKey);
  const floor = generateFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.Lair,
    theme: drawLairThemes(run.seedKey, floors)[run.floor] ?? null,
    foes: listLairFoes(run.floor, floors),
    branchEnds: 'trainers',
  });
  const foes: Floor['foes'] = [];

  // A wild horde is walked into, the guard on the stairs among them, and
  // the legendary is reached for: none of them looks down a line
  for (const foe of floor.foes) {
    foes.push({ ...foe, sight: 0 });
  }

  // The legendary is the lair's prize, so the fallback maze's stashes go too
  return { ...floor, foes, stashes: [] };
}

/**
 * The lair gate's look: violet trim, violet crystals on the pillars and
 * a ball in outline. The look the gate demo drew for the lair, approved
 * by the maintainer
 */
function registerLairGateStyle(): void {
  if (!hasGateStyle(GateStyle.LegendaryLair)) {
    registerGateStyle(GateStyle.LegendaryLair, {
      trim: '#7b4fc0',
      caps: createCrystalCap('#9a6ee0'),
      emblem: createIconEmblem('lair'),
    });
  }
}

/**
 * The lair gate a surface chunk asks for: one beside its legendary lair,
 * when a legendary can be at home in it. A lair none can stand in stays
 * a shadow lair for good, so it gets no gate. Reads the lair's country
 * and surface off the chunk, which hold no landmarks
 */
function planLairGate(chunk: Chunk, landmarks: ReadonlyMap<number, Landmark>): GateSite[] {
  for (const [cell, landmark] of landmarks) {
    if (landmark !== Landmark.LegendaryLair) {
      continue;
    }

    const biome = chunk.getCellBiomes()[cell];
    const surface = readDrawnSurface(biome, chunk.getCellSurface(cell));

    if (listStageableLairs(biome, surface).length > 0) {
      return [{ label: LAIR_GATE_LABEL, anchor: cell, reach: LAIR_GATE_REACH }];
    }
  }
  return [];
}

export function createEntrance(): KindEntrance {
  registerLairGateStyle();
  return {
    kind: DungeonKind.Lair,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.DungeonGate ? createEntranceRef(chunk, cell, DungeonKind.Lair) : null,
    plan: (chunk, landmarks) =>
      chunk.world.depth === Depth.Surface ? planLairGate(chunk, landmarks) : [],
    style: GateStyle.LegendaryLair,
  };
}

export default function createLairFloors(): RunFloorSpec {
  return { kind: DungeonKind.Lair, draw: drawLairFloor };
}
