import { getBiomeRoster, spawnRanks } from '../../../data/biome/__create';
import type Biome from '../../../data/ids/biome';
import { TimeOfDay } from '../../../data/ids/biome';
import {
  countHideoutFloors,
  drawHideoutThemes,
  isHideoutOpen,
  listHideoutFoes,
} from '../../../data/overworld/dungeon-hideout';
import Landmark from '../../../data/overworld/landmark';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import { type KindEntrance, createEntranceRef } from '../entrances';
import { type Floor, generateFloor } from '../floor';
import type { RunFloorSpec } from '../run-floor';

/**
 * The syndicate hideouts' floors and door. Each floor is a generated
 * floor of one puzzle theme drawn for it (pads, conveyors or barriers),
 * with two grunts in its rooms and the executive on its stairs; the last
 * floor ends in the boss instead of stairs. A run has 3 to 5 floors and
 * the corridors run straight. The door is the Team Rocket cell itself,
 * so no gate stands on the ground and nothing placed there moves.
 */

function drawHideoutFloor(run: DungeonRunRecord): Floor {
  const floors = countHideoutFloors(run.seedKey);
  const floor = generateFloor({
    seedKey: run.seedKey,
    floor: run.floor,
    kind: DungeonKind.Hideout,
    theme: drawHideoutThemes(run.seedKey, floors)[run.floor] ?? null,
    foes: listHideoutFoes(run.floor, floors),
    branchEnds: 'trainers',
  });

  // A hideout pays gold and the boss's mark, so the fallback maze's stashes go
  return { ...floor, stashes: [] };
}

const FIGHT_HOURS = [TimeOfDay.Morning, TimeOfDay.Day, TimeOfDay.Evening, TimeOfDay.Night];

/**
 * Whether a biome has a pool a syndicate can field a party from, at some
 * hour: the stop's own test (`fightBands` in the chunk snapshot), so a
 * hideout never opens where its grunts, executive and boss have no party
 */
export function canFieldHideout(biome: Biome): boolean {
  for (const time of FIGHT_HOURS) {
    for (const band of spawnRanks(getBiomeRoster(biome, time))) {
      if (band.length > 0) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The hideout's door: every Team Rocket cell resolves, and a cell
 * offers it only in the windows it rolled one (`isOpen`). It draws no
 * gate: the board marks the cell by the boss's coat and aura
 */
export function createEntrance(): KindEntrance {
  return {
    kind: DungeonKind.Hideout,
    resolve: (chunk, cell, landmark) =>
      landmark === Landmark.TeamRocket ? createEntranceRef(chunk, cell, DungeonKind.Hideout) : null,
    isOpen: (chunk, cell, windowAt) =>
      isHideoutOpen(chunk.seed, cell, windowAt) && canFieldHideout(chunk.getCellBiomes()[cell]),
  };
}

export default function createHideoutFloors(): RunFloorSpec {
  return { kind: DungeonKind.Hideout, draw: drawHideoutFloor };
}
