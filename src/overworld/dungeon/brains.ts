import { rollCellBrain } from '../../data/overworld/dungeon-frontier';
import type { FrontierBrain } from '../../data/overworld/experts';
import Landmark from '../../data/overworld/landmark';
import { DungeonKind, readDungeonKey } from '../../model/dungeon-record';
import getWorld from '../current';

/**
 * Which Brain keeps the house at a Frontier entrance key, or null for a
 * key that names none. Shared by the server's rosters and locks and by
 * the board's sheets and entrance, so all name the same Brain. A module
 * of its own rather than part of `kinds/frontier.ts`, for the reason
 * `towers.ts` is: the kind files load while the world's modules are
 * still loading, and this one reads the shared world
 */
export default function findKeyBrain(key: string): FrontierBrain | null {
  const parts = readDungeonKey(key);

  if (parts?.kind !== DungeonKind.Frontier) {
    return null;
  }

  const chunk = getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY);

  if (chunk.getLandmarkCells().get(parts.cell) !== Landmark.FrontierBrain) {
    return null;
  }
  return rollCellBrain(chunk.seed, parts.cell);
}
