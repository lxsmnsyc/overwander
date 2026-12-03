import { CARPET_WIDTH } from '../../data/overworld/dungeon-approaches';
import type { Floor } from '../../overworld/dungeon/floor';
import { isRock } from './look';

/**
 * The carpet of a hall: the cells it is laid on, from the way in to the
 * foot of the way on (or the Champion's seat), and on past it down the
 * aisle to the room's far wall. Laid on the floor only where a look has a
 * carpet, and never over the stairs or the entry, which are drawn on the
 * floor cell themselves
 */

const runners = new WeakMap<Floor, Set<number>>();

/** The cell a walk across the floor ends at: before the stairs, or on the seat of a boss */
function findGoal(floor: Floor): number | null {
  if (floor.stairs != null) {
    return floor.stairs + floor.width;
  }
  for (const foe of floor.foes) {
    if (foe.tier === 'boss') {
      return foe.cell;
    }
  }
  return null;
}

/**
 * The way from `from` to `to` with the fewest steps, and of those the
 * fewest turns: an L of carpet rather than a staircase of it. A small
 * search over the floor's own cells, which are few
 */
function findPath(floor: Floor, from: number, to: number): number[] {
  const { width, height } = floor;
  const ways = [1, -1, width, -width];
  // The cheapest known cost to a cell arriving by a way, with a turn costing a little
  const cost = new Map<number, number>();
  const came = new Map<number, number>();
  const open: [cell: number, way: number, cost: number][] = [[from, -1, 0]];

  cost.set(from * 4 + 3, 0);
  while (open.length > 0) {
    let best = 0;

    for (let at = 1; at < open.length; at++) {
      if (open[at][2] < open[best][2]) {
        best = at;
      }
    }

    const [cell, way, spent] = open.splice(best, 1)[0];

    if (cell === to) {
      const path = [cell];
      let along = cell * 4 + way;

      while (came.has(along)) {
        const before = came.get(along) ?? 0;

        path.push(Math.floor(before / 4));
        along = before;
      }
      return path;
    }
    for (const [index, step] of ways.entries()) {
      const next = cell + step;
      const x = next % width;
      const wrapped = Math.abs((cell % width) - x) > 1;

      if (
        wrapped ||
        next < 0 ||
        next >= width * height ||
        isRock(floor, x, Math.floor(next / width))
      ) {
        continue;
      }

      const total = spent + 10 + (way >= 0 && way !== index ? 1 : 0);
      const key = next * 4 + index;

      if (total < (cost.get(key) ?? Number.POSITIVE_INFINITY)) {
        cost.set(key, total);
        came.set(key, cell * 4 + (way < 0 ? 3 : way));
        open.push([next, index, total]);
      }
    }
  }
  return [];
}

/**
 * The carpet of a floor of flights: `CARPET_WIDTH` columns on the way in's
 * column, from the way in's row to the row of the last seat, so it runs up
 * every flight to every member and the Champion
 */
function readFlightRunner(floor: Floor, goal: number): Set<number> {
  const cells = new Set<number>();
  const column = floor.entry % floor.width;
  const side = CARPET_WIDTH >> 1;
  const top = Math.floor(goal / floor.width);

  for (let row = Math.floor(floor.entry / floor.width); row >= top; row--) {
    for (let x = column - side; x <= column + side; x++) {
      if (!isRock(floor, x, row)) {
        cells.add(row * floor.width + x);
      }
    }
  }
  return cells;
}

/** The cells a hall's carpet is laid on, kept for the floor */
export default function readRunner(floor: Floor): Set<number> {
  const kept = runners.get(floor);

  if (kept != null) {
    return kept;
  }

  const goal = findGoal(floor);

  if (goal != null && (floor.flights?.length ?? 0) > 0) {
    const cells = readFlightRunner(floor, goal);

    runners.set(floor, cells);
    return cells;
  }

  const cells = new Set<number>();

  if (goal != null) {
    for (const cell of findPath(floor, floor.entry, goal)) {
      cells.add(cell);
    }
    // On down the aisle, past the seat, to the far wall
    for (
      let at = goal;
      !isRock(floor, at % floor.width, Math.floor(at / floor.width));
      at += floor.width
    ) {
      cells.add(at);
    }
  }
  cells.delete(floor.entry);
  if (floor.stairs != null) {
    cells.delete(floor.stairs);
  }
  runners.set(floor, cells);
  return cells;
}
