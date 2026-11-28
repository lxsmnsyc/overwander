import Landmark from '../../../../src/data/overworld/landmark';
import { DungeonKind, type DungeonRef } from '../../../../src/model/dungeon-record';
import type Chunk from '../../../../src/overworld/chunk';
import { dungeonAt } from '../../../../src/overworld/dungeon/entrances';
import type World from '../../../../src/overworld/world';

/** A Summit gate standing in the world */
export interface SummitGate {
  chunk: Chunk;
  cell: number;
  ref: DungeonRef;
}

/** The Summit gates standing in one chunk */
function listChunkGates(chunk: Chunk): SummitGate[] {
  const gates: SummitGate[] = [];

  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    const ref = landmark === Landmark.DungeonGate ? dungeonAt(chunk, cell) : null;

    if (ref?.kind === DungeonKind.Summit) {
      gates.push({ chunk, cell, ref });
    }
  }
  return gates;
}

/** The Summit gates in the chunks round the origin, nearest rings first, up to `limit` */
export function findSummitGates(world: World, limit: number, reach = 24): SummitGate[] {
  const gates: SummitGate[] = [];

  for (let ring = 0; ring <= reach && gates.length < limit; ring++) {
    for (let chunkY = -ring; chunkY <= ring; chunkY++) {
      for (let chunkX = -ring; chunkX <= ring; chunkX++) {
        // Only the ring's own edge, so no chunk is read twice
        if (Math.max(Math.abs(chunkX), Math.abs(chunkY)) === ring) {
          gates.push(...listChunkGates(world.getChunk(chunkX, chunkY)));
        }
      }
    }
  }
  return gates.slice(0, limit);
}
