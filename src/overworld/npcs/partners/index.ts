import { TrailPartner, findChunkPartner } from '../../../data/overworld/dungeon-trail';
import { DungeonKind, readDungeonKey } from '../../../model/dungeon-record';
import getWorld from '../../current';
import { dungeonAt } from '../../dungeon/entrances';
import buck from './buck';
import cheryl from './cheryl';
import type { PartnerNpc } from './create';
import marley from './marley';
import mira from './mira';
import riley from './riley';

export type { PartnerNpc } from './create';

/**
 * The Companion Trail's partners, one folder each, and the one question
 * both sides ask of a gate: who walks it. The server reads the partner
 * off the gate's key rather than trusting the one the browser sent, and
 * the board reads the same answer for the coats it draws.
 */

const PARTNER_NPCS: Record<TrailPartner, PartnerNpc> = {
  [TrailPartner.Cheryl]: cheryl,
  [TrailPartner.Mira]: mira,
  [TrailPartner.Riley]: riley,
  [TrailPartner.Buck]: buck,
  [TrailPartner.Marley]: marley,
};

/** One partner as a person */
export function getPartnerNpc(partner: TrailPartner): PartnerNpc {
  return PARTNER_NPCS[partner];
}

/**
 * The partner who walks the trail whose gate a key names, or null for a
 * key that names no trail gate standing in the shared world. A module
 * apart from `kinds/trail.ts`, since this one reads the world and the
 * kind files load while the world's modules are still loading
 */
export function findKeyPartner(key: string): TrailPartner | null {
  const parts = readDungeonKey(key);

  if (parts?.kind !== DungeonKind.CompanionTrail) {
    return null;
  }

  const chunk = getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY);

  // The gate on the cell must be the trail's own, under this very key
  if (dungeonAt(chunk, parts.cell)?.key !== key) {
    return null;
  }
  return findChunkPartner(chunk.biome, chunk.getLandmarkCells());
}
