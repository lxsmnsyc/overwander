import AleaRNG from '../../core/alea';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import type { Spawn } from '../../overworld/chunk-snapshot';
import type Awards from '../ids/awards';
import type { Species } from '../ids/species';
import {
  FRONTIER_BRAINS,
  FRONTIER_BRAIN_RULES,
  FRONTIER_BRAIN_SYMBOLS,
  FRONTIER_BRAIN_TITLES,
  FRONTIER_TEAM_SIZE,
  type FrontierBrain,
  FrontierRule,
  frontierTeamSize,
  getFrontierParty,
  getRentalPool,
} from './experts';

/**
 * The Battle Frontier: a `FrontierBrain` house opens seven ladder
 * floors, every fight under that Brain's house rule. Floors 1 to 6 hold
 * one Factory trainer on the stairs, three from the rental crate, and
 * floor 7 holds the Brain alone. The rooms hold nobody, so they pay
 * nothing (docs/strategy/dungeons.md, "Gold"). Only the region's
 * Champion may enter. The first clear pays the house's silver symbol,
 * and a clear by a holder of the silver one fields the Brain's second
 * three and pays the gold one. Pure, so the kind file, the server, the
 * board and the tests read the same plan.
 */

/** How many floors a Frontier run climbs */
export const FRONTIER_FLOORS = 7;

/** The floor the Brain stands on, counted from 0: the last */
export const BRAIN_FLOOR = 6;

/** The label of the Factory trainer on each floor's stairs */
export const FACTORY_LABEL = 'factory';

/** The label of the Brain on the top floor */
export const BRAIN_LABEL = 'brain';

/**
 * Which house stands at a `FrontierBrain` cell: a fixture roll off the
 * chunk's seed and the cell, the same for every window, so a house
 * keeps its Brain the way a gym keeps its leader
 */
export function rollCellBrain(chunkSeed: string, cell: number): FrontierBrain | null {
  const rng = new AleaRNG(`${chunkSeed}frontier${cell}`);

  return FRONTIER_BRAINS[Math.floor(rng.random() * FRONTIER_BRAINS.length)] ?? null;
}

/** What stands on one Frontier floor: a Factory trainer on the stairs, or the Brain on top */
export function listFrontierFoes(floor: number): FoeSpec[] {
  if (floor >= BRAIN_FLOOR) {
    return [{ tier: 'boss', label: BRAIN_LABEL }];
  }
  return [{ tier: 'guard', label: FACTORY_LABEL }];
}

/** The rule every fight of a Brain's run is fought under */
export function getFrontierRule(brain: FrontierBrain): FrontierRule {
  return FRONTIER_BRAIN_RULES[brain];
}

/**
 * How many pokemon a run at a Brain's house may lock: three a side, one
 * at the Hall. The Factory lends every fight's three, so the party it
 * locks only stands at the door
 */
export function getFrontierPartyLimit(brain: FrontierBrain): number {
  return frontierTeamSize(getFrontierRule(brain));
}

/**
 * Whether the house answers what the player brings: the Dome and the
 * Hall draw each foe's party against the party frozen for the fight
 */
export function isCounterRule(rule: FrontierRule): boolean {
  return rule === FrontierRule.Countered || rule === FrontierRule.Singled;
}

/** Three drawn from the rental crate, seeded so the same foe fields the same three */
export function drawRentalParty(seed: string): Spawn[] {
  const rng = new AleaRNG(seed);
  const pool = getRentalPool();
  const party: Spawn[] = [];

  for (let at = 0; at < FRONTIER_TEAM_SIZE; at += 1) {
    party.push([pool[Math.floor(rng.random() * pool.length)], rng.int32(), rng.int32()]);
  }
  return party;
}

/**
 * The Brain's three: the first hand, or the second for a holder of the
 * silver symbol. A house with no named party (the Factory) rents its
 * three from the crate
 */
export function createBrainParty(brain: FrontierBrain, gold: boolean, seed: string): Spawn[] {
  const named: Species[] = getFrontierParty(brain, gold);

  if (named.length === 0) {
    return drawRentalParty(seed);
  }

  const rng = new AleaRNG(seed);
  const party: Spawn[] = [];

  for (const species of named) {
    party.push([species, rng.int32(), rng.int32()]);
  }
  return party;
}

/** Whether a player holds the crown a Brain asks for: the Champion title of the house's region */
export function holdsFrontierCrown(awards: ReadonlySet<Awards>, brain: FrontierBrain): boolean {
  return awards.has(FRONTIER_BRAIN_TITLES[brain]);
}

/** The symbol a clear pays: silver the first time, gold once the silver one is held */
export function getFrontierSymbol(brain: FrontierBrain, holdsSilver: boolean): Awards {
  const [silver, gold] = FRONTIER_BRAIN_SYMBOLS[brain];

  return holdsSilver ? gold : silver;
}
