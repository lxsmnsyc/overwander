import { FloorTile, isTile, moveCell } from '../../data/overworld/dungeon-floors';
import type { Floor } from './floor';
import { getPuzzle } from './puzzles/index';

export interface FloorCheck {
  ok: boolean;
  /** Moves from the entry to the stairs, each puzzle's solution included; -1 when they are not reached. */
  steps: number;
}

/** Tiles the walk cannot cross with every door at its default. Puzzle tiles sit inside puzzle rooms only. */
const SOLID = new Set<number>([
  FloorTile.Wall,
  FloorTile.Pit,
  FloorTile.Hole,
  FloorTile.Boulder,
  FloorTile.Barrier,
  FloorTile.Block,
  FloorTile.Door,
  FloorTile.Pillar,
]);

/**
 * Whether every rock cell sits in some 2x2 block of rock, cells off the grid counting as rock.
 * The rock tiles are drawn in pairs, so a floor that breaks this cannot be drawn.
 */
export function hasPairedWalls(tiles: Uint8Array, width: number, height: number): boolean {
  function isRock(x: number, y: number): boolean {
    return (
      x < 0 || y < 0 || x >= width || y >= height || isTile(tiles, y * width + x, FloorTile.Wall)
    );
  }
  function isRockBlock(x: number, y: number): boolean {
    return isRock(x, y) && isRock(x + 1, y) && isRock(x, y + 1) && isRock(x + 1, y + 1);
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isRock(x, y)) {
        continue;
      }
      const held =
        isRockBlock(x, y) ||
        isRockBlock(x - 1, y) ||
        isRockBlock(x, y - 1) ||
        isRockBlock(x - 1, y - 1);
      if (!held) {
        return false;
      }
    }
  }
  return true;
}

/** The cell a floor's walk ends at: the stairs, or on the last floor where the boss stands. */
export function getFloorGoal(floor: Floor): number {
  if (floor.stairs !== null) {
    return floor.stairs;
  }
  for (const foe of floor.foes) {
    if (foe.tier === 'boss') {
      return foe.cell;
    }
  }
  for (const room of floor.rooms) {
    if (room.role === 'guard') {
      return (room.y + (room.h >> 1)) * floor.width + room.x + (room.w >> 1);
    }
  }
  return floor.entry;
}

/**
 * The solver walk: from the entry to the stairs with every door at its default, keys picked up
 * on the way, each puzzle room crossed as one link once its theme's search solves it. A floor
 * also fails when its rock is not paired, or when a gate puzzle can be walked around.
 */
export function checkFloor(floor: Floor): FloorCheck {
  const failed: FloorCheck = { ok: false, steps: -1 };
  if (!hasPairedWalls(floor.tiles, floor.width, floor.height)) {
    return failed;
  }

  // Each puzzle room must solve, and its cells are walked only through its link
  const links: number[] = [];
  for (const puzzle of floor.puzzles) {
    const moves = getPuzzle(puzzle.theme).solve(puzzle.built);
    if (!moves) {
      return failed;
    }
    links.push(moves.length);
  }

  // The stairs are reached with every gate open, and not with any one gate closed
  const goal = getFloorGoal(floor);
  const steps = walkLinks(floor, links, -1)[goal];
  if (steps < 0) {
    return failed;
  }
  for (let index = 0; index < floor.puzzles.length; index++) {
    if (floor.puzzles[index].gate && walkLinks(floor, links, index)[goal] >= 0) {
      return failed;
    }
  }
  return { ok: true, steps };
}

/**
 * The walk's distance from the entry to every cell, -1 where it does not reach: every door at its
 * default, keys opening their locks, each puzzle that solves crossed by its link.
 */
export function walkFloor(floor: Floor): Int32Array {
  const links: number[] = [];
  for (const puzzle of floor.puzzles) {
    links.push(getPuzzle(puzzle.theme).solve(puzzle.built)?.length ?? -1);
  }
  return walkLinks(floor, links, -1);
}

/** The walk with `links` as each puzzle's cost, -1 for one that does not solve, and gate `closed` shut. */
function walkLinks(floor: Floor, links: number[], closed: number): Int32Array {
  // Locks open once the walk reaches their key, so walk again until no new key is reached
  const locks = new Map<number, string>();
  const keys: [cell: number, lock: string][] = [];
  const open = new Set<string>();
  for (const door of floor.doors) {
    if (door.kind === 'lock' || door.kind === 'seal') {
      for (const cell of door.cells) {
        locks.set(cell, door.id);
      }
      // A seal opens once its guard is beaten, which the walk does by reaching it
      if (door.kind === 'seal') {
        open.add(door.id);
      }
    } else if (door.kind === 'key' && door.pair) {
      keys.push([door.cells[0], door.pair]);
    }
  }
  for (;;) {
    const distances = searchFloor(floor, links, closed, locks, open);
    let opened = false;
    for (const [cell, lock] of keys) {
      if (distances[cell] >= 0 && !open.has(lock)) {
        open.add(lock);
        opened = true;
      }
    }
    if (!opened) {
      return distances;
    }
  }
}

function searchFloor(
  floor: Floor,
  links: number[],
  closed: number,
  locks: Map<number, string>,
  open: Set<string>,
): Int32Array {
  const { tiles, width, height } = floor;
  const size = width * height;

  // Mark each puzzle room's cells, so the walk enters one only at a doorway
  const puzzleAt = new Int16Array(size).fill(-1);
  for (let index = 0; index < floor.puzzles.length; index++) {
    const { room } = floor.puzzles[index].built;
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        puzzleAt[y * width + x] = index;
      }
    }
  }

  function canEnter(from: number, to: number): boolean {
    if (isTile(tiles, to, FloorTile.Door)) {
      const lock = locks.get(to);
      if (lock === undefined || !open.has(lock)) {
        return false;
      }
    } else if (SOLID.has(tiles[to])) {
      return false;
    }
    const puzzle = puzzleAt[to];
    if (puzzle < 0) {
      return true;
    }
    if (puzzleAt[from] === puzzle) {
      return false;
    }
    const { room } = floor.puzzles[puzzle].built;
    return to === room.entry || to === room.exit;
  }

  // A bucket queue, since steps cost 1 and a puzzle link costs its solution's length
  const distances = new Int32Array(size).fill(-1);
  const buckets: number[][] = [[floor.entry]];
  const best = new Int32Array(size).fill(0x7fffffff);
  best[floor.entry] = 0;
  function relax(to: number, cost: number): void {
    if (distances[to] >= 0 || best[to] <= cost) {
      return;
    }
    best[to] = cost;
    (buckets[cost] ??= []).push(to);
  }
  for (let cost = 0; cost < buckets.length; cost++) {
    // Costs a link skips over leave holes in the queue
    const bucket = buckets.at(cost) ?? [];
    for (const cell of bucket) {
      if (distances[cell] >= 0) {
        continue;
      }
      distances[cell] = cost;
      const x = cell % width;
      for (const direction of [0, 1, 2, 3] as const) {
        const to = moveCell(cell, direction, width);
        const tx = to % width;
        if (to < 0 || to >= size || Math.abs(tx - x) > 1 || !canEnter(cell, to)) {
          continue;
        }
        relax(to, cost + 1);
      }
      const puzzle = puzzleAt[cell];
      const linked = puzzle >= 0 && puzzle !== closed && links[puzzle] >= 0;
      if (linked && floor.puzzles[puzzle].built.room.entry === cell) {
        relax(floor.puzzles[puzzle].built.room.exit, cost + Math.max(1, links[puzzle]));
      }
    }
  }
  return distances;
}
