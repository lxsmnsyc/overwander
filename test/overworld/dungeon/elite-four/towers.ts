import Landmark from '../../../../src/data/overworld/landmark';
import type Chunk from '../../../../src/overworld/chunk';
import { chunkOfCell } from '../../../../src/overworld/chunk';
import { CHUNK_CELLS } from '../../../../src/overworld/grid';
import { getTownLots, townOfRegion } from '../../../../src/overworld/town';
import type World from '../../../../src/overworld/world';

/** A town's `EliteFour` lot: the League gate */
export interface TowerLot {
  chunk: Chunk;
  cell: number;
}

/** The League gates of the towns near the origin, up to `limit` */
export function findTowerLots(world: World, limit: number): TowerLot[] {
  const lots: TowerLot[] = [];

  for (let regionY = -6; regionY < 6 && lots.length < limit; regionY++) {
    for (let regionX = -6; regionX < 6 && lots.length < limit; regionX++) {
      const town = townOfRegion(world, regionX, regionY);

      for (const lot of town == null ? [] : getTownLots(world, town)) {
        if (lot.landmark !== Landmark.EliteFour) {
          continue;
        }

        const chunkX = chunkOfCell(lot.x);
        const chunkY = chunkOfCell(lot.y);
        const cell = (lot.y - chunkY * CHUNK_CELLS) * CHUNK_CELLS + (lot.x - chunkX * CHUNK_CELLS);

        lots.push({ chunk: world.getChunk(chunkX, chunkY), cell });
      }
    }
  }
  return lots;
}
