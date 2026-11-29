import { fitsSurface, hasSpawnPool } from '../data/biome/__create';
import { SpawnSurface } from '../data/ids/biome';
import type Biome from '../data/ids/biome';
import type Lairs from '../data/ids/lairs';
import type { Species } from '../data/ids/species';
import {
  getBiomeLairs,
  getCaveLairs,
  getLairResidents,
  lairStandsOn,
} from '../data/overworld/lair';
import { canStageBoss } from './boss-species';

/**
 * Which lairs a tile can stage and who may be at home in them: a
 * question of the tile's country and surface alone, the same in every
 * window. A module of its own that reads no chunk and no snapshot, so
 * the gate plan, which runs while a chunk's landmarks are laid, can ask
 * it, and so can the snapshot.
 */

/**
 * The surface a pokemon is drawn for on a cell: ice a biome draws no
 * ice pool for is walked like land
 */
export function readDrawnSurface(biome: Biome, surface: SpawnSurface): SpawnSurface {
  return surface === SpawnSurface.Ice && !hasSpawnPool(biome, SpawnSurface.Ice)
    ? SpawnSurface.Land
    : surface;
}

/** Whether a species may be staged as a boss on this surface, so a lair on the water holds what swims or flies */
export function canHostOn(species: Species, surface: SpawnSurface): boolean {
  return canStageBoss(species) && fitsSurface(species, surface);
}

/** The biome's lairs whose place may be on a cell of this surface, only the underground ones in a cave */
export function listLairsOn(biome: Biome, surface: SpawnSurface, underground: boolean): Lairs[] {
  const wet = surface === SpawnSurface.Water;
  const lairs: Lairs[] = [];

  for (const lair of underground ? getCaveLairs(biome) : getBiomeLairs(biome)) {
    if (lairStandsOn(lair, wet)) {
      lairs.push(lair);
    }
  }
  return lairs;
}

/**
 * The lairs standing on a cell of this country and drawn surface with at
 * least one resident it can stage. Empty for a lair no legendary can be
 * at home in, which stays a shadow lair for good
 */
export function listStageableLairs(
  biome: Biome,
  surface: SpawnSurface,
  underground = false,
): Lairs[] {
  const lairs: Lairs[] = [];

  for (const lair of listLairsOn(biome, surface, underground)) {
    for (const resident of getLairResidents(lair)) {
      if (canHostOn(resident, surface)) {
        lairs.push(lair);
        break;
      }
    }
  }
  return lairs;
}
