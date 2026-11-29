import Landmark from '../../../../src/data/overworld/landmark';
import { DungeonKind, type DungeonRef } from '../../../../src/model/dungeon-record';
import type Chunk from '../../../../src/overworld/chunk';
import { dungeonAt } from '../../../../src/overworld/dungeon/entrances';
import type World from '../../../../src/overworld/world';

/** A lair gate standing in the world, and the lair beside it */
export interface LairGate {
  chunk: Chunk;
  cell: number;
  lair: number;
  ref: DungeonRef;
}

/** The lair gates standing in one chunk */
function listChunkGates(chunk: Chunk): LairGate[] {
  const gates: LairGate[] = [];
  let lair = -1;

  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    if (landmark === Landmark.LegendaryLair) {
      lair = cell;
    }
  }
  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    const ref = landmark === Landmark.DungeonGate ? dungeonAt(chunk, cell) : null;

    if (ref?.kind === DungeonKind.Lair) {
      gates.push({ chunk, cell, lair, ref });
    }
  }
  return gates;
}

/** Whether a chunk holds a legendary lair */
function holdsLair(chunk: Chunk): boolean {
  for (const landmark of chunk.getLandmarkCells().values()) {
    if (landmark === Landmark.LegendaryLair) {
      return true;
    }
  }
  return false;
}

/** Every chunk in the rings round the origin that holds a legendary lair, nearest rings first */
export function listLairChunks(world: World, limit: number, reach = 30): Chunk[] {
  const chunks: Chunk[] = [];

  for (let ring = 0; ring <= reach && chunks.length < limit; ring++) {
    for (let chunkY = -ring; chunkY <= ring; chunkY++) {
      for (let chunkX = -ring; chunkX <= ring; chunkX++) {
        // Only the ring's own edge, so no chunk is read twice
        if (Math.max(Math.abs(chunkX), Math.abs(chunkY)) !== ring) {
          continue;
        }

        const chunk = world.getChunk(chunkX, chunkY);

        if (holdsLair(chunk)) {
          chunks.push(chunk);
        }
      }
    }
  }
  return chunks.slice(0, limit);
}

/** The lair gates in the chunks round the origin, nearest rings first, up to `limit` */
export function findLairGates(world: World, limit: number, reach = 30): LairGate[] {
  const gates: LairGate[] = [];

  for (const chunk of listLairChunks(world, limit * 2, reach)) {
    gates.push(...listChunkGates(chunk));
  }
  return gates.slice(0, limit);
}
