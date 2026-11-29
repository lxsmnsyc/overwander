import AleaRNG from '../../core/alea';
import {
  type Executive,
  SYNDICATE_EXECUTIVES,
  type Syndicate,
  getSyndicate,
} from '../../data/overworld/syndicate';
import Landmark from '../../data/overworld/landmark';
import { DungeonKind, readDungeonKey } from '../../model/dungeon-record';
import { asOffset } from '../../model/local-time';
import ChunkSnapshot, { RocketRank, type Spawn } from '../chunk-snapshot';
import getWorld from '../current';
import type { FloorFoe } from './floor';

/**
 * What a hideout's key names: the Team Rocket cell it stands on, the
 * syndicate that keeps the ground, the executive on each floor's
 * stairs and the six each foe fields. Shared by the server's rosters
 * and the board's coats and entrance, so all name the same people. A
 * module of its own, as `lair.ts` is, since the kind files load while
 * the world's modules are still loading.
 */

/** The cell a hideout key stands on, with its chunk read in a window */
export interface KeyHideout {
  snapshot: ChunkSnapshot;
  cell: number;
}

/**
 * The Team Rocket cell a hideout key names, read at a dungeon window
 * in zone 0, or null for a key that names none
 */
export function findKeyHideout(key: string, windowAt: number): KeyHideout | null {
  const parts = readDungeonKey(key);

  if (parts?.kind !== DungeonKind.Hideout) {
    return null;
  }

  const chunk = getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY);

  if (chunk.getLandmarkCells().get(parts.cell) !== Landmark.TeamRocket) {
    return null;
  }
  return { snapshot: new ChunkSnapshot(chunk, windowAt, asOffset(0)), cell: parts.cell };
}

/** Which team keeps a hideout's ground, or null for a key that names none */
export function findKeySyndicate(key: string): Syndicate | null {
  const parts = readDungeonKey(key);

  if (parts?.kind !== DungeonKind.Hideout) {
    return null;
  }
  return getSyndicate(getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY).biome);
}

/** The executive who holds the stairs of one floor of a run, from its seed, or null for a team with none */
export function drawFloorExecutive(
  syndicate: Syndicate,
  seedKey: string,
  floor: number,
): Executive | null {
  const roster = SYNDICATE_EXECUTIVES[syndicate];
  const rng = new AleaRNG(`${seedKey}:${floor}:hideout-executive`);

  return roster.at(Math.floor(rng.random() * roster.length)) ?? null;
}

/** The rank a foe of a hideout holds, by the tier it stands in */
export function getFoeRank(foe: FloorFoe): RocketRank {
  if (foe.tier === 'boss') {
    return RocketRank.Boss;
  }
  return foe.tier === 'guard' ? RocketRank.Executive : RocketRank.Grunt;
}

/**
 * The six one foe fields: the stop's recipe for its rank, off the
 * run's seed and the foe, so a reload fields the same party. Empty for
 * a key that names no cell or a biome with nothing to fight from
 */
export function rollHideoutParty(
  key: string,
  windowAt: number,
  seedKey: string,
  foe: FloorFoe,
): Spawn[] {
  const found = findKeyHideout(key, windowAt);

  return (
    found?.snapshot.getHideoutParty(found.cell, getFoeRank(foe), `${seedKey}:${foe.id}:hideout`) ??
    []
  );
}
