import {
  type TowerLeague,
  findLotLeague,
  getTowerLeague,
} from '../../data/overworld/dungeon-elite-four';
import Landmark from '../../data/overworld/landmark';
import { DungeonKind, readDungeonKey } from '../../model/dungeon-record';
import getWorld from '../current';

/**
 * Which league's tower stands at an entrance key, or null for a key
 * that names none. Shared by the server's rosters and the board's
 * sheets, so both name the same member and Champion. A module of its
 * own rather than part of `kinds/elite-four.ts`, because the kind files
 * load while the world's modules are still loading, and this one reads
 * the shared world
 */
export default function findKeyTower(key: string): TowerLeague | null {
  const parts = readDungeonKey(key);

  if (parts?.kind !== DungeonKind.EliteFour) {
    return null;
  }

  const chunk = getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY);

  if (chunk.getLandmarkCells().get(parts.cell) !== Landmark.EliteFour) {
    return null;
  }
  return getTowerLeague(findLotLeague(chunk.seed, chunk.biome, parts.cell));
}
