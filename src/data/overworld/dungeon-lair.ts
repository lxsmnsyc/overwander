import AleaRNG from '../../core/alea';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import type { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import type { LevelBand } from '../../overworld/stop/levels';
import { MAX_LEVEL } from '../constants/levels';
import { Items } from '../ids/items';
import type { Species } from '../ids/species';
import { LAIR_THEMES } from './dungeon-floors';
import type { ItemStack } from './item-pool';

/**
 * The explorable legendary lairs: a gate beside each legendary lair, a
 * run of 3 to 7 cave floors, wild guardian hordes in the rooms and on
 * the stairs, and at the last floor the lair's own legendary, which a
 * player may catch. Every floor draws its puzzle theme from the lair
 * themes (ice, cracked floor, dark floor). Pure, so the kind file, the
 * server and the tests read the same plan.
 *
 * Floors are counted from 0 here, as a run stores them.
 */

/** The fewest and most floors a lair has, drawn per run */
export const LAIR_FLOORS_MIN = 3;
export const LAIR_FLOORS_MAX = 7;

/** How many hordes stand in the rooms of each floor, besides the one on the stairs or the legend */
export const LAIR_ROOM_HORDES = 2;

/** The label of every horde, which picks the roster */
export const LAIR_HORDE_LABEL = 'horde';

/** The label of the legendary on the last floor */
export const LAIR_LEGEND_LABEL = 'legend';

/** The draws of the lair gates: one site per lair, under a name of its own */
export const LAIR_GATE_LABEL = 'lair';

/**
 * How far from its lair a gate may stand, in cells. A lair's own ring
 * and its surroundings are often water, scenery or a slope, so a gate
 * beside it takes the nearest free cell out to here. A lair out at sea
 * with no flat dry cell within reach has no gate
 */
export const LAIR_GATE_REACH = 6;

/** The fewest a horde has on the first floor, and the most any horde has */
export const LAIR_HORDE_MIN = 3;
export const LAIR_HORDE_MAX = 6;

/**
 * The level a horde fights at on the first floor and on the last: the
 * floors in between step evenly from one to the other, and the lair's
 * legendary stands at the ceiling above them all
 */
export const LAIR_LEVEL_FIRST = 30;
export const LAIR_LEVEL_LAST = 90;

/** How far above its floor's level the strongest of a horde may stand */
export const LAIR_LEVEL_SPREAD = 6;

/** How much more often than a wild meeting the lair's legendary sparkles when caught */
export const LAIR_SHINY_BOOST = 16;

/** How many of the caught legendary's stats are perfect, whichever three the player's roll picks */
export const LAIR_PERFECT_STATS = 3;

/** One thing the hordes of a floor may leave */
export interface LairDrop {
  item: Items;
  /** The first floor it drops on, from 0 */
  from: number;
  /** The share of floors it drops on once it can, 1 for every one */
  chance: number;
  amount: number;
}

/**
 * What the hordes of one floor leave, once per floor and window: Heart
 * Scales on every floor, PP Max from floor 3 and Max Revive from floor
 * 5, each rarer than the one before it
 */
export const LAIR_DROPS: readonly LairDrop[] = [
  { item: Items.HeartScale, from: 0, chance: 1, amount: 2 },
  { item: Items.PPMax, from: 2, chance: 1 / 2, amount: 1 },
  { item: Items.MaxRevive, from: 4, chance: 1 / 4, amount: 1 },
];

/** How many floors one run's lair has, from its seed key, so a window keeps one length */
export function countLairFloors(seedKey: string): number {
  const rng = new AleaRNG(`${seedKey}:lair-floors`);
  const spread = LAIR_FLOORS_MAX - LAIR_FLOORS_MIN + 1;

  return LAIR_FLOORS_MIN + Math.floor(rng.random() * spread);
}

/** Whether a floor is the last of a lair with this many floors, where the legendary waits */
export function isLairLegendFloor(floor: number, floors: number): boolean {
  return floor >= floors - 1;
}

/**
 * Who stands on one floor: two hordes in the rooms and one on the
 * stairs, or the lair's legendary at the end on the last floor
 */
export function listLairFoes(floor: number, floors: number): FoeSpec[] {
  const foes: FoeSpec[] = [
    isLairLegendFloor(floor, floors)
      ? { tier: 'boss', label: LAIR_LEGEND_LABEL }
      : { tier: 'guard', label: LAIR_HORDE_LABEL },
  ];

  for (let at = 0; at < LAIR_ROOM_HORDES; at += 1) {
    foes.push({ tier: 'horde', label: LAIR_HORDE_LABEL });
  }
  return foes;
}

/**
 * The puzzle theme of each floor of one run, in floor order: one of
 * `LAIR_THEMES` drawn from the run's seed, never the same as the floor
 * before it
 */
export function drawLairThemes(seedKey: string, floors: number): PuzzleTheme[] {
  const rng = new AleaRNG(`${seedKey}:lair-themes`);
  const themes: PuzzleTheme[] = [];

  for (let at = 0; at < floors; at += 1) {
    const options: PuzzleTheme[] = [];

    for (const theme of LAIR_THEMES) {
      if (theme !== themes[at - 1]) {
        options.push(theme);
      }
    }

    themes.push(options[Math.floor(rng.random() * options.length)]);
  }
  return themes;
}

/** How many pokemon the horde of a floor fields: three on the first, one more each floor, at most six */
export function getHordeSize(floor: number): number {
  return Math.min(LAIR_HORDE_MAX, LAIR_HORDE_MIN + floor);
}

/**
 * The level band the horde of a floor fights in. The first floor stands
 * at `LAIR_LEVEL_FIRST` and the last at `LAIR_LEVEL_LAST`, each floor
 * between a step above the one before it, so every floor of a longer
 * lair is stronger than the one under it
 */
export function getHordeLevels(floor: number, floors: number): LevelBand {
  const steps = Math.max(1, floors - 1);
  const base = Math.round(
    LAIR_LEVEL_FIRST + ((LAIR_LEVEL_LAST - LAIR_LEVEL_FIRST) * Math.min(floor, steps)) / steps,
  );

  return [base, Math.min(MAX_LEVEL, base + LAIR_LEVEL_SPREAD)];
}

/** A species the biome offers, with how often */
export interface LairEntry {
  species: Species;
  weight: number;
}

/**
 * A horde's species out of the biome's own, drawn without replacement
 * by weight from the seed: `size` of them, or every one the biome has
 * when it has fewer. `isBarred` names the species that never join a
 * horde (the legendaries and mythicals), which is asked by the caller
 * since this module loads before the species registry
 */
export function pickHorde(
  entries: readonly LairEntry[],
  seed: string,
  size: number,
  isBarred: (species: Species) => boolean,
): Species[] {
  const pool: LairEntry[] = [];

  for (const entry of entries) {
    if (entry.weight > 0 && !isBarred(entry.species)) {
      pool.push(entry);
    }
  }

  const rng = new AleaRNG(`${seed}:horde`);
  const picked: Species[] = [];

  while (picked.length < size && pool.length > 0) {
    let total = 0;

    for (const entry of pool) {
      total += entry.weight;
    }

    let roll = rng.random() * total;
    let at = 0;

    while (at < pool.length - 1 && roll >= pool[at].weight) {
      roll -= pool[at].weight;
      at += 1;
    }
    picked.push(pool[at].species);
    pool.splice(at, 1);
  }
  return picked;
}

/**
 * What the hordes of one floor leave this player: each drop its floor
 * has reached, rolled off the pay key and the player so a settle asked
 * again answers the same
 */
export function rollLairDrops(payKey: string, floor: number, player: string): ItemStack[] {
  const rng = new AleaRNG(`${payKey}:${player}:drops`);
  const items: ItemStack[] = [];

  for (const drop of LAIR_DROPS) {
    // Every drop takes its draw, so one that has not been reached moves none after it
    const rolled = rng.random() < drop.chance;

    if (floor >= drop.from && rolled) {
      items.push({ item: drop.item, amount: drop.amount });
    }
  }
  return items;
}
