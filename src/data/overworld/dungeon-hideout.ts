import AleaRNG from '../../core/alea';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import type { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import { HIDEOUT_THEMES } from './dungeon-floors';

/**
 * The syndicate hideouts: a Team Rocket cell that rolls the boss opens
 * a run of 3 to 5 floors, each with one puzzle theme (pads, conveyors
 * with spinners, or barriers), grunts in the rooms, an executive on the
 * stairs and the boss on the last floor. Pure, so the kind file, the
 * server and the tests read the same plan.
 *
 * Floors are counted from 0 here, as a run stores them.
 */

/** The fewest and most floors a hideout has, drawn per run */
export const HIDEOUT_FLOORS_MIN = 3;
export const HIDEOUT_FLOORS_MAX = 5;

/** How many grunts stand in the rooms of each floor */
export const HIDEOUT_ROOM_GRUNTS = 2;

/** The labels of the foes, which pick the roster */
export const GRUNT_LABEL = 'grunt';
export const EXECUTIVE_LABEL = 'executive';
export const BOSS_LABEL = 'boss';

/**
 * How often a Team Rocket cell holds a hideout in a window: one in
 * sixty-four, the odds the cell's boss had as a single fight, so a hideout
 * is no rarer than he was
 */
export const HIDEOUT_CHANCE = 1 / 64;

/**
 * The first dungeon window hideouts stand in. Before it a Team Rocket
 * cell keeps rolling the boss as a stop, which is what a stop already
 * staged or fought is read back as, so nothing in flight changes under a
 * player. A multiple of the window, so no window straddles it.
 *
 * The two clocks differ by zone: a stop's window is the player's local
 * three hours (their zone is in its seed), a hideout's is the shared UTC
 * three. Near this instant a zone that is not a whole number of three
 * hours from UTC can meet a stop staged before it as the old boss and a
 * hideout after it on the same cell, which is harmless: they are separate
 * records, and a stored boss row keeps paying as the boss
 */
export const HIDEOUT_OPENS_AT = Date.UTC(2026, 11, 1);

/**
 * Whether the Team Rocket cell of a chunk holds a hideout in a dungeon
 * window. A draw per cell and window on the chunk's own seed, with no
 * zone in it, so the server and every player read the same answer. It
 * moves no landmark: only what a standing cell offers in that window
 */
export function isHideoutOpen(chunkSeed: string, cell: number, windowAt: number): boolean {
  if (windowAt < HIDEOUT_OPENS_AT) {
    return false;
  }
  return new AleaRNG(`${chunkSeed}hideout${cell}:${windowAt}`).random() < HIDEOUT_CHANCE;
}

/** How many floors one run's hideout has, from its seed key, so a window keeps one length */
export function countHideoutFloors(seedKey: string): number {
  const rng = new AleaRNG(`${seedKey}:hideout-floors`);
  const spread = HIDEOUT_FLOORS_MAX - HIDEOUT_FLOORS_MIN + 1;

  return HIDEOUT_FLOORS_MIN + Math.floor(rng.random() * spread);
}

/** Whether a floor is the last of a hideout with this many floors, where the boss waits */
export function isHideoutBossFloor(floor: number, floors: number): boolean {
  return floor >= floors - 1;
}

/**
 * Who stands on one floor: grunts in the rooms, and the executive on
 * the stairs, or the boss at the end on the last floor
 */
export function listHideoutFoes(floor: number, floors: number): FoeSpec[] {
  const foes: FoeSpec[] = [
    isHideoutBossFloor(floor, floors)
      ? { tier: 'boss', label: BOSS_LABEL }
      : { tier: 'guard', label: EXECUTIVE_LABEL },
  ];

  for (let at = 0; at < HIDEOUT_ROOM_GRUNTS; at += 1) {
    foes.push({ tier: 'room', label: GRUNT_LABEL });
  }
  return foes;
}

/**
 * The puzzle theme of each floor of one run, in floor order: one of
 * `HIDEOUT_THEMES` drawn from the run's seed, never the same as the
 * floor before it
 */
export function drawHideoutThemes(seedKey: string, floors: number): PuzzleTheme[] {
  const rng = new AleaRNG(`${seedKey}:hideout-themes`);
  const themes: PuzzleTheme[] = [];

  for (let at = 0; at < floors; at += 1) {
    const options: PuzzleTheme[] = [];

    for (const theme of HIDEOUT_THEMES) {
      if (theme !== themes[at - 1]) {
        options.push(theme);
      }
    }

    themes.push(options[Math.floor(rng.random() * options.length)]);
  }
  return themes;
}
