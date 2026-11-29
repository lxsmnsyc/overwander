import type { TrailPartner } from '../../../../src/data/overworld/dungeon-trail';
import Landmark from '../../../../src/data/overworld/landmark';
import { DungeonKind, type DungeonRef } from '../../../../src/model/dungeon-record';
import type Chunk from '../../../../src/overworld/chunk';
import { dungeonAt } from '../../../../src/overworld/dungeon/entrances';
import { findKeyPartner } from '../../../../src/overworld/npcs/partners';
import type World from '../../../../src/overworld/world';

/** A Companion Trail gate standing in the world, and who walks it */
export interface TrailGate {
  chunk: Chunk;
  cell: number;
  ref: DungeonRef;
  partner: TrailPartner | null;
}

/** The trail gates standing in one chunk */
function listChunkGates(chunk: Chunk): TrailGate[] {
  const gates: TrailGate[] = [];

  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    const ref = landmark === Landmark.DungeonGate ? dungeonAt(chunk, cell) : null;

    if (ref?.kind === DungeonKind.CompanionTrail) {
      gates.push({ chunk, cell, ref, partner: findKeyPartner(ref.key) });
    }
  }
  return gates;
}

/**
 * The first trail gate of each partner in the chunks round the origin,
 * nearest rings first, stopping once every partner asked for is found
 */
export function findTrailGates(
  world: World,
  partners: readonly TrailPartner[],
  reach = 40,
): Map<TrailPartner, TrailGate> {
  const found = new Map<TrailPartner, TrailGate>();

  for (let ring = 0; ring <= reach && found.size < partners.length; ring++) {
    for (const chunk of listRingChunks(world, ring)) {
      for (const gate of listChunkGates(chunk)) {
        if (gate.partner != null && partners.includes(gate.partner) && !found.has(gate.partner)) {
          found.set(gate.partner, gate);
        }
      }
    }
  }
  return found;
}

/** The first `count` gates of one partner round the origin, nearest rings first */
export function findPartnerGates(
  world: World,
  partner: TrailPartner,
  count: number,
  reach = 40,
): TrailGate[] {
  const gates: TrailGate[] = [];

  for (let ring = 0; ring <= reach && gates.length < count; ring++) {
    for (const chunk of listRingChunks(world, ring)) {
      for (const gate of listChunkGates(chunk)) {
        if (gate.partner === partner && gates.length < count) {
          gates.push(gate);
        }
      }
    }
  }
  return gates;
}

/** The chunks on one ring's own edge round the origin, so no chunk is read twice */
function listRingChunks(world: World, ring: number): Chunk[] {
  const chunks: Chunk[] = [];

  for (let chunkY = -ring; chunkY <= ring; chunkY++) {
    for (let chunkX = -ring; chunkX <= ring; chunkX++) {
      if (Math.max(Math.abs(chunkX), Math.abs(chunkY)) === ring) {
        chunks.push(world.getChunk(chunkX, chunkY));
      }
    }
  }
  return chunks;
}
