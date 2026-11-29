import Landmark from '../../../../src/data/overworld/landmark';
import { DungeonKind, type DungeonRef } from '../../../../src/model/dungeon-record';
import type Chunk from '../../../../src/overworld/chunk';
import { dungeonAt } from '../../../../src/overworld/dungeon/entrances';
import type World from '../../../../src/overworld/world';

/** A Frontier house standing in the world, and the gate it opens */
export interface FrontierHouseCell {
  chunk: Chunk;
  cell: number;
  ref: DungeonRef;
}

/** The houses standing in one chunk */
function listChunkHouses(chunk: Chunk): FrontierHouseCell[] {
  const houses: FrontierHouseCell[] = [];

  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    const ref = landmark === Landmark.FrontierBrain ? dungeonAt(chunk, cell) : null;

    if (ref?.kind !== DungeonKind.Frontier) {
      continue;
    }
    houses.push({ chunk, cell, ref });
  }
  return houses;
}

/** The houses in the chunks round the origin, nearest rings first, up to `limit` */
export function findFrontierHouses(world: World, limit: number, reach = 24): FrontierHouseCell[] {
  const houses: FrontierHouseCell[] = [];

  for (let ring = 0; ring <= reach && houses.length < limit; ring++) {
    for (let chunkY = -ring; chunkY <= ring; chunkY++) {
      for (let chunkX = -ring; chunkX <= ring; chunkX++) {
        // Only the ring's own edge, so no chunk is read twice
        if (Math.max(Math.abs(chunkX), Math.abs(chunkY)) === ring) {
          houses.push(...listChunkHouses(world.getChunk(chunkX, chunkY)));
        }
      }
    }
  }
  return houses.slice(0, limit);
}
