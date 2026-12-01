import AleaRNG from '../../core/alea';
import type { FoeSpec } from '../../overworld/dungeon/floor';
import type { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';
import { ACE_LABEL, LANDING_FLOOR } from './dungeon-elite-four';
import { VICTORY_ROAD_FIRST, VICTORY_ROAD_THEMES } from './dungeon-floors';

/**
 * Victory Road: the League tower's floors 1 to 3 (indices 0 to 2),
 * below the landing. Each floor is a generated floor with one puzzle
 * theme, two ace trainers in its rooms and an ace on its stairs. It
 * holds no stash, and it pays only what its trainers pay. Pure, so the
 * kind file, the server and the tests read the same plan.
 */

/** How many ace trainers stand in the rooms of each road floor, besides the ace on the stairs */
export const ROAD_TRAINERS = 2;

/** Whether a tower floor index is on Victory Road, below the landing */
export function isRoadFloor(floor: number): boolean {
  return floor >= 0 && floor < LANDING_FLOOR;
}

/**
 * The puzzle theme of a road floor, or null for a floor off the road.
 * The first floor draws Boulders or Stones by the run's seed key, and
 * without one takes Boulders
 */
export function getRoadTheme(floor: number, seedKey: string | null = null): PuzzleTheme | null {
  if (!isRoadFloor(floor)) {
    return null;
  }
  if (floor === 0 && seedKey != null) {
    const rng = new AleaRNG(`${seedKey}:road-first`);

    return VICTORY_ROAD_FIRST[Math.floor(rng.random() * VICTORY_ROAD_FIRST.length)];
  }
  return VICTORY_ROAD_THEMES[floor] ?? null;
}

/** What stands on every road floor: an ace on the stairs and two in the rooms */
export function listRoadFoes(): FoeSpec[] {
  const foes: FoeSpec[] = [{ tier: 'guard', label: ACE_LABEL }];

  for (let at = 0; at < ROAD_TRAINERS; at += 1) {
    foes.push({ tier: 'room', label: ACE_LABEL });
  }
  return foes;
}

/**
 * The `dungeon_clears` key that records a player's Victory Road at one
 * tower, which is one region's. Kept apart from the tower's own key,
 * which records the Champion's clear
 */
export function getRoadClearKey(towerKey: string): string {
  return `${towerKey}:road`;
}
