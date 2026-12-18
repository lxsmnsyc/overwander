import { DungeonKind } from '../../model/dungeon-record';
import type { PuzzleTheme } from '../../overworld/dungeon/puzzles/index';

/**
 * The numbers the dungeon floor generator draws within. A floor is laid out on a grid of
 * blocks, each 2x2 cells, so the rock always comes in pairs.
 */

/**
 * What a floor cell holds. Re-exported by `src/overworld/dungeon/floor.ts`, and kept here so the
 * generator's own files share it without importing one another.
 */
export const enum FloorTile {
  Wall = 0,
  Floor = 1,
  Ledge = 2,
  Ice = 3,
  Pit = 4,
  Cracked = 5,
  Dark = 6,
  Arrow = 7,
  Pad = 8,
  Boulder = 9,
  Switch = 10,
  Barrier = 11,
  // 12 was Gate, the rotating gates' turnstile, dropped
  Door = 13,
  Block = 14,
  BarrierA = 15,
  BarrierB = 16,
  Toggle = 17,
  Spinner = 18,
  ButtonA = 19,
  ButtonB = 20,
  Stop = 21,
  Stone = 22,
  Hole = 23,
  Current = 24,
  Sandbar = 25,
  Void = 26,
  Plank = 27,
  Pillar = 28,
} // append-only; drawing and treading are registered per tile by the puzzle-room nodes

/** 0 north, 1 east, 2 south, 3 west. */
export type Direction = 0 | 1 | 2 | 3;

const BACK: Direction[] = [2, 3, 0, 1];
const OFFSETS = [-1, 1, 1, -1];

/** The way opposite `direction`. */
export function turnBack(direction: number): Direction {
  return BACK[direction & 3];
}

/** The cell one step away. The caller checks it did not run off the grid or wrap a row. */
export function moveCell(cell: number, direction: Direction, width: number): number {
  return (
    cell + (direction === 0 || direction === 2 ? OFFSETS[direction] * width : OFFSETS[direction])
  );
}

/** Whether a cell of a floor's grid holds `tile`. */
export function isTile(tiles: Uint8Array, cell: number, tile: FloorTile): boolean {
  // oxlint-disable-next-line typescript/no-unsafe-enum-comparison
  return tiles[cell] === tile;
}

export type CorridorStyle = 'straight' | 'wandering';

/** How many times a floor is drawn again before it settles for a plain maze. */
export const FLOOR_TRIES = 12;

/** The longest line of sight a trainer or guard gets, in cells. */
export const SIGHT_MAX = 4;

/** Paying fights in a floor's rooms, the stairs' guard aside (the gold rule). */
export const ROOM_FIGHTS_MAX = 2;

/** A room's size in cells: [min width, max width, min height, max height]. */
export const PLAIN_ROOM: readonly [number, number, number, number] = [5, 9, 5, 7];
export const PUZZLE_ROOM: readonly [number, number, number, number] = [8, 11, 7, 9];

/**
 * How far apart a puzzle room's two doorways stand at least, in cells
 * across or down the room. A trench, a wall of turnstiles or a ring of
 * holes needs that much room between them, and a room drawn with its
 * doorways closer is drawn again
 */
export const PUZZLE_DOORS_APART = 5;

/**
 * Victory Road's puzzle theme on each of its floors, floor 1 first:
 * Boulders, Ledges, then Ice. Floor 1's entry is the default; the seed
 * draws floor 1 from `VICTORY_ROAD_FIRST`. Written as the enum's
 * numbers, because the theme files load this module while the puzzle
 * registry that declares `PuzzleTheme` is still loading. A test pins
 * each to its name
 */
export const VICTORY_ROAD_THEMES: readonly PuzzleTheme[] = [2, 9, 1];

/**
 * The themes Victory Road's first floor draws from by the run's seed:
 * Boulders or Stones. `VICTORY_ROAD_THEMES` keeps Boulders for the
 * first floor, as the one a caller without a seed gets. Written as the
 * enum's numbers for the reason that list is
 */
export const VICTORY_ROAD_FIRST: readonly PuzzleTheme[] = [2, 10];

/**
 * A legendary lair's puzzle themes, Ice, Cracked, Dark, Clues and Currents, which each
 * lair floor draws from. Written as the enum's numbers for the reason
 * `VICTORY_ROAD_THEMES` is. A test pins each to its name
 */
export const LAIR_THEMES: readonly PuzzleTheme[] = [1, 7, 8, 11, 12];

/**
 * A hideout's puzzle themes, Pads, Conveyors and Barriers, which each
 * hideout floor draws from. Written as the enum's numbers for the reason
 * `VICTORY_ROAD_THEMES` is. A test pins each to its name
 */
export const HIDEOUT_THEMES: readonly PuzzleTheme[] = [4, 5, 6];

/** The smallest leaf the binary partition leaves, in blocks: a 3-block room and a block of rock each side. */
export const LEAF_MIN = 5;

/** A leaf this size or smaller may stop splitting, in blocks. */
export const LEAF_STOP = 9;

export interface FloorShape {
  /** The floor's size in blocks. */
  blocks: [width: number, height: number];
  /** Rooms on the main path, entry and guard included. */
  path: [min: number, max: number];
  /** Puzzle rooms that gate the main path, when the floor has a theme. */
  gates: number;
  /** Side branches tried, before any fail to fit. */
  branches: [min: number, max: number];
}

/** What a floor at a depth looks like: early floors are short, deeper ones long. */
export function getFloorShape(floor: number): FloorShape {
  if (floor < 2) {
    return { blocks: [30, 24], path: [4, 6], gates: 1, branches: [2, 3] };
  }
  if (floor < 4) {
    return { blocks: [36, 28], path: [6, 8], gates: 2, branches: [2, 4] };
  }
  return { blocks: [42, 32], path: [8, 10], gates: 2, branches: [3, 4] };
}

/** A lair's corridors wander like a cave's; every other kind's run straight. */
export function getCorridorStyle(kind: DungeonKind): CorridorStyle {
  return kind === DungeonKind.Lair ? 'wandering' : 'straight';
}
