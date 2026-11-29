import AleaRNG from '../../core/alea';
import {
  SPAWN_BAND_KEYS,
  getSpawnPool,
  isLegendarySpecies,
  isMythicalSpecies,
  spawnBand,
} from '../../data/biome/__create';
import type Biome from '../../data/ids/biome';
import { TimeOfDay } from '../../data/ids/biome';
import Abilities from '../../data/ids/abilities';
import type { Species } from '../../data/ids/species';
import { type LairEntry, getHordeSize, pickHorde } from '../../data/overworld/dungeon-lair';
import Landmark from '../../data/overworld/landmark';
import type { CatchSnapshot } from '../../model/catch-snapshot';
import { DungeonKind, readDungeonKey } from '../../model/dungeon-record';
import { asOffset } from '../../model/local-time';
import ChunkSnapshot, { type RaidRoll, type Spawn } from '../chunk-snapshot';
import getWorld from '../current';
import { createRaidBossSnapshot } from '../raid/index';
import type { FloorFoe } from './floor';

/**
 * What a lair's key names: the lair beside the gate, the legendary
 * waiting in it this window and the horde each foe is. Shared by the
 * server's rosters, locks and catch and by the board's sprites and
 * entrance, so all name the same legendary. A module of its own rather
 * than part of `kinds/lair.ts`, for the reason `towers.ts` is: the kind
 * files load while the world's modules are still loading, and this one
 * reads the shared world.
 *
 * The window is the dungeon's, counted on the server's UTC clock, so
 * the legendary is the lair's roll in that window read in the zone 0.
 * A player in another zone sees the lair's own raid roll at a window
 * that does not line up with it.
 */

/** A lair a gate stands beside */
export interface KeyLair {
  /** The chunk's snapshot in the window asked for */
  snapshot: ChunkSnapshot;
  /** The lair's own cell */
  cell: number;
}

/** The lair a lair gate's key stands beside, read in a window, or null for a key that names none */
export function findKeyLair(key: string, windowAt: number): KeyLair | null {
  const parts = readDungeonKey(key);

  if (parts?.kind !== DungeonKind.Lair) {
    return null;
  }

  const chunk = getWorld(parts.depth).getChunk(parts.chunkX, parts.chunkY);

  if (chunk.getLandmarkCells().get(parts.cell) !== Landmark.DungeonGate) {
    return null;
  }

  // A chunk holds one legendary lair at most, so the gate's is the only one there
  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    if (landmark === Landmark.LegendaryLair) {
      return { snapshot: new ChunkSnapshot(chunk, windowAt, asOffset(0)), cell };
    }
  }
  return null;
}

/**
 * The legendary a lair gate holds in a window: who waits at the end,
 * and the lair they are at home in. Null for a key that names no lair
 * or a lair nothing can be staged in
 */
export function rollKeyLegend(key: string, windowAt: number): RaidRoll | null {
  const lair = findKeyLair(key, windowAt);

  return lair == null ? null : lair.snapshot.getLairLegend(lair.cell);
}

/** The species a lair's legendary is in a run's window, or null where there is none */
export function findLairLegend(key: string, windowAt: number): Species | null {
  return rollKeyLegend(key, windowAt)?.species ?? null;
}

/** Whether a species is too rare for a horde: a legendary or a mythical */
function isGodlike(species: Species): boolean {
  return isLegendarySpecies(species) || isMythicalSpecies(species);
}

/** The species the biome offers on land, by weight, from every rarity band */
function listBiomeEntries(biome: Biome): LairEntry[] {
  const groups = getSpawnPool(biome, TimeOfDay.Day);
  const weights = new Map<Species, number>();

  for (const band of SPAWN_BAND_KEYS) {
    for (const entry of spawnBand(groups, band)) {
      weights.set(entry.species, Math.max(weights.get(entry.species) ?? 0, entry.weight));
    }
  }

  const entries: LairEntry[] = [];

  for (const [species, weight] of weights) {
    entries.push({ species, weight });
  }
  return entries;
}

/**
 * One horde, as spawn rolls: up to six of the biome's own species,
 * more of them each floor. The species, and the values each is rolled
 * with, come from the run's seed and the foe, so a reload fields the
 * same horde and the board shows who leads it
 */
export function rollLairHorde(
  biome: Biome,
  seedKey: string,
  foe: FloorFoe,
  floor: number,
): Spawn[] {
  const seed = `${seedKey}:${foe.id}`;
  const species = pickHorde(listBiomeEntries(biome), seed, getHordeSize(floor), isGodlike);
  const rng = new AleaRNG(`${seed}:horde-values`);
  const horde: Spawn[] = [];

  for (const one of species) {
    horde.push([one, rng.int32(), rng.int32()]);
  }
  return horde;
}

/** The biome a lair gate's lair stands in, or null for a key that names none */
export function findKeyBiome(key: string, windowAt: number): Biome | null {
  const lair = findKeyLair(key, windowAt);

  return lair == null ? null : lair.snapshot.biomeAt(lair.cell);
}

/**
 * The legendary at the end as a catch snapshot: the raid boss, at the
 * ceiling with perfect values and every effort value, but marked a
 * Guardian instead of a Boss. A Guardian is the same boss tuned for one
 * player rather than a lobby (see `GUARDIAN_HEALTH_SCALE`)
 */
export function createLairBossSnapshot(species: Species, traitValue: number): CatchSnapshot {
  const boss = createRaidBossSnapshot(species, traitValue);
  const abilities: Abilities[] = [];

  for (const ability of boss.abilities) {
    abilities.push(ability === Abilities.Boss ? Abilities.Guardian : ability);
  }
  return { ...boss, abilities };
}
