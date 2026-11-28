import AleaRNG from '../../core/alea';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import type { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import type Awards from '../ids/awards';
import type { Species } from '../ids/species';
import { CHAMPION_TITLES, LEGENDS, LEGEND_CHARSETS, LEGEND_PARTIES, type Legend } from './experts';
import { ACE_CLASSES, TRAINER_CHARSETS, type TrainerClass } from './trainers/classes';

/**
 * The Summit: the legends' own dungeon, a gate of its own out in the
 * country. Floors 1 to 4 (indices 0 to 3) are puzzle floors, each with
 * a different theme, two ace trainers in the rooms and an ace on the
 * stairs. Floor 5 (index 4) is one room with the window's legend alone.
 * Only a player who holds any region's Champion title may climb. Pure,
 * so the kind file, the server and the tests read the same plan.
 */

/** Every floor of the Summit, the legend's included */
export const SUMMIT_FLOORS = 5;

/** The legend's floor index, the top */
export const LEGEND_FLOOR = SUMMIT_FLOORS - 1;

/** How many ace trainers stand in the rooms of each puzzle floor, besides the ace on the stairs */
export const SUMMIT_TRAINERS = 2;

/** The label of an ace trainer on the way up, which picks the foe's roster */
export const SUMMIT_ACE_LABEL = 'ace';

/** The label of the legend at the top */
export const LEGEND_LABEL = 'legend';

/**
 * The share of the country's chunks that hold a Summit gate: about as
 * many as hold a Battle Frontier facility, which lands in 2 to 3 chunks
 * in a hundred
 */
export const SUMMIT_CHANCE = 1 / 40;

/** The draws of the Summit's gates: one site per chunk, under a name of its own */
export const SUMMIT_GATE_LABEL = 'summit';

/**
 * The theme a floor takes when the registry holds fewer themes than
 * the Summit has puzzle floors. Written as Plain's number, because the
 * kind file loads this module while the puzzle registry that declares
 * `PuzzleTheme` is still loading
 */
const PLAIN_THEME = 0 as PuzzleTheme;

/** Whether a floor index is one of the puzzle floors below the legend */
export function isSummitPuzzleFloor(floor: number): boolean {
  return floor >= 0 && floor < LEGEND_FLOOR;
}

/**
 * The themes of one run's puzzle floors, in floor order: every theme
 * the puzzle registry holds but Plain (`getPuzzleThemes()`), shuffled
 * by the run's seed, so no theme comes twice in a run and a theme
 * joins the Summit as its node lands. A floor left over when fewer
 * themes are registered than there are puzzle floors takes Plain rooms
 */
export function drawSummitThemes(seedKey: string, registered: readonly PuzzleTheme[]): PuzzleTheme[] {
  const pool: PuzzleTheme[] = [];

  for (const theme of registered) {
    if (theme !== PLAIN_THEME && !pool.includes(theme)) {
      pool.push(theme);
    }
  }

  // A seeded shuffle of the whole pool, then the first floor's worth
  const rng = new AleaRNG(`${seedKey}:summit-themes`);

  for (let at = pool.length - 1; at > 0; at -= 1) {
    const pick = Math.floor(rng.random() * (at + 1));

    [pool[at], pool[pick]] = [pool[pick], pool[at]];
  }

  const themes = pool.slice(0, LEGEND_FLOOR);

  while (themes.length < LEGEND_FLOOR) {
    themes.push(PLAIN_THEME);
  }
  return themes;
}

/** What stands on one Summit floor: aces on the way up, the legend alone at the top */
export function listSummitFoes(floor: number): FoeSpec[] {
  if (floor >= LEGEND_FLOOR) {
    return [{ tier: 'boss', label: LEGEND_LABEL }];
  }

  const foes: FoeSpec[] = [{ tier: 'guard', label: SUMMIT_ACE_LABEL }];

  for (let at = 0; at < SUMMIT_TRAINERS; at += 1) {
    foes.push({ tier: 'room', label: SUMMIT_ACE_LABEL });
  }
  return foes;
}

/**
 * The legend seated at a Summit for one window, from the run's seed
 * key (`${key}:${windowAt}`, so the gate's cell and the window). The
 * gate's entrance shows the same roll before the player commits
 */
export function rollSummitLegend(seedKey: string): Legend {
  const rng = new AleaRNG(`${seedKey}:summit-legend`);

  return LEGENDS[Math.floor(rng.random() * LEGENDS.length)];
}

/** The sheet a legend stands in on the top floor */
export function getLegendSheet(legend: Legend): string {
  return LEGEND_CHARSETS[legend][0];
}

/**
 * The Ace class one ace on the way up stands for, drawn once from the
 * foe's seed (`${seedKey}:${foe.id}`). It names them, fields their
 * party from its pool and dresses them in its sheet, so a Johto Ace
 * never carries a Kalos party
 */
export function drawSummitAce(seed: string): TrainerClass {
  const rng = new AleaRNG(`${seed}:ace`);

  return ACE_CLASSES[Math.floor(rng.random() * ACE_CLASSES.length)];
}

/** The sheet a Summit ace stands in: one of their class's own, drawn from the same seed */
export function getSummitAceSheet(ace: TrainerClass, seed: string): string {
  const sheets = TRAINER_CHARSETS[ace];
  const rng = new AleaRNG(`${seed}:sheet`);

  return sheets[Math.floor(rng.random() * sheets.length)] ?? '';
}

/** A spawn roll: the species, its individual value and its trait value */
export type SummitSpawn = [species: Species, individualValue: number, traitValue: number];

/** A legend's own six, only the values drawn */
export function createLegendParty(legend: Legend, seed: string): SummitSpawn[] {
  const rng = new AleaRNG(seed);
  const party: SummitSpawn[] = [];

  for (const species of LEGEND_PARTIES[legend]) {
    party.push([species, rng.int32(), rng.int32()]);
  }
  return party;
}

/** Whether a player holds any region's Champion title, which opens every Summit */
export function holdsChampionTitle(awards: ReadonlySet<Awards>): boolean {
  for (const title of Object.values(CHAMPION_TITLES)) {
    if (awards.has(title)) {
      return true;
    }
  }
  return false;
}
