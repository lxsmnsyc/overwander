import { createIconEmblem } from '../../../canvas/gate/emblems';
import {
  GateStyle,
  createPointCap,
  hasGateStyle,
  registerGateStyle,
} from '../../../canvas/gate/registry';
import type Biome from '../../../data/ids/biome';
import {
  PARTNERS,
  countTrailFloors,
  findChunkMouth,
  findChunkPartner,
  listTrailFoes,
} from '../../../data/overworld/dungeon-trail';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { Depth } from '../../depth';
import { type GateSite, type KindEntrance, createEntranceRef } from '../entrances';
import { type Floor, generateFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The Companion Trail's floors and its gates. Each floor is a generated
 * floor with no puzzle and no stash, two trainers in its rooms and one
 * on its stairs; the last floor ends in a trainer instead of stairs. A
 * run has 3 to 5 floors. One gate per partner's country, placed by a
 * draw named for the partner: a forest, a cave mouth (on the surface,
 * beside it), an island, a volcano or the badlands.
 */

function drawTrailFloor(run: DungeonRunRecord): Floor {
  const floor = generateFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.CompanionTrail,
    theme: null,
    foes: listTrailFoes(run.floor, countTrailFloors(run.seedKey)),
    branchEnds: 'trainers',
  });

  // The gift is the trail's prize, so the fallback maze's stashes go too
  return { ...floor, stashes: [] };
}

/**
 * The trail gate's look: green trim, pale green points and two people.
 * Proposed, awaiting the maintainer's approval, so the look is kept here
 * and in the `trail` entry of `EMBLEM_PATHS` alone
 */
function registerTrailGateStyle(): void {
  if (!hasGateStyle(GateStyle.CompanionTrail)) {
    registerGateStyle(GateStyle.CompanionTrail, {
      trim: '#3d9a5b',
      caps: createPointCap('#cfe8d5'),
      emblem: createIconEmblem('trail'),
    });
  }
}

/** The trail gate a surface chunk asks for: its partner's, beside the mouth for Mira */
function planTrailGate(biome: Biome, landmarks: ReadonlyMap<number, Landmark>): GateSite[] {
  const partner = findChunkPartner(biome, landmarks);

  if (partner == null) {
    return [];
  }

  const { label, chance } = PARTNERS[partner];
  const mouth = findChunkMouth(landmarks);

  return [mouth == null ? { label, chance } : { label, chance, anchor: mouth }];
}

export function createEntrance(): KindEntrance {
  registerTrailGateStyle();
  return {
    kind: DungeonKind.CompanionTrail,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.DungeonGate
        ? createEntranceRef(chunk, cell, DungeonKind.CompanionTrail)
        : null,
    plan: (chunk, landmarks) =>
      chunk.world.depth === Depth.Surface ? planTrailGate(chunk.biome, landmarks) : [],
    style: GateStyle.CompanionTrail,
  };
}

export default function createTrailFloors(): RunFloorSpec {
  return { kind: DungeonKind.CompanionTrail, draw: drawTrailFloor };
}
