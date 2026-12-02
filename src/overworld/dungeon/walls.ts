import { FloorTile, isTile } from '../../data/overworld/dungeon-floors';
import type { Rect } from './floor';
import { type BuiltRoom, type PuzzleRoomSpec, isWing } from './puzzles/index';

/**
 * Rock the board draws as a wall needs a flat top: a cell stands as high as
 * rock only when all four corners do, so a block of rock narrower than 3
 * cells in either direction draws as a pyramid. The floor's outer rock, the
 * rock off the grid and everything joined to either is wide enough already;
 * what is left is an island, a run of rock cells joined side to side that
 * touches neither the edge of the floor nor any other rock. An island has
 * to hold a 3x3 square, and `mendWalls` makes it so: it widens the island
 * into the room's plain floor, or opens it, whichever the room's puzzle
 * still solves with.
 */

/** A puzzle room as the mend needs it: its theme, its build and the depth it was solved at. */
export interface WallPuzzle {
  spec: PuzzleRoomSpec;
  built: BuiltRoom;
  depth: number;
}

/** How many widenings are tried for an island before it is opened */
const WIDEN_TRIES = 8;

/** The four sides of a cell */
const SIDES: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** The cells of every island of rock in the grid with no 3x3 square in it. */
export function findThinIslands(tiles: Uint8Array, width: number, height: number): number[][] {
  const seen = new Uint8Array(width * height);
  const islands: number[][] = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] === 1 || !isTile(tiles, start, FloorTile.Wall)) {
      continue;
    }

    // The rock joined to this cell side to side, and whether it reaches the edge of the grid
    const cells: number[] = [];
    const queue = [start];
    seen[start] = 1;
    let edge = false;
    for (let head = 0; head < queue.length; head++) {
      const cell = queue[head];
      const x = cell % width;
      const y = Math.floor(cell / width);
      cells.push(cell);
      edge ||= x === 0 || y === 0 || x === width - 1 || y === height - 1;
      for (const [dx, dy] of SIDES) {
        const nx = x + dx;
        const ny = y + dy;
        const next = ny * width + nx;
        if (
          nx >= 0 &&
          ny >= 0 &&
          nx < width &&
          ny < height &&
          seen[next] === 0 &&
          isTile(tiles, next, FloorTile.Wall)
        ) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    if (!edge && !holdsSquare(cells, width)) {
      islands.push(cells);
    }
  }
  return islands;
}

/** Whether a set of cells holds a 3x3 square */
function holdsSquare(cells: number[], width: number): boolean {
  const held = new Set(cells);
  for (const cell of cells) {
    let whole = true;
    for (let dy = 0; dy < 3 && whole; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        if (!held.has(cell + dy * width + dx) || (cell % width) + dx >= width) {
          whole = false;
          break;
        }
      }
    }
    if (whole) {
      return true;
    }
  }
  return false;
}

/**
 * Mends every island of rock in the floor. An island in a puzzle's rectangle is widened by
 * the plain floor beside it to hold a 3x3 square, trying the cheapest squares first, or
 * opened to that floor; the first change the puzzle still solves with, inside its depth's
 * band, is kept. An island between corridors is only widened, by corridor floor outside
 * every room, and only where the floor's open cells stay in as many parts and the corridors
 * in as many runs as before, so no corridor is cut or joined to another. Cells in `keep` and
 * the puzzle's doorways and start are never changed. False when an island has no change
 * that is accepted, which leaves the floor to be drawn again.
 */
export function mendWalls(
  tiles: Uint8Array,
  width: number,
  height: number,
  puzzles: WallPuzzle[],
  keep: ReadonlySet<number>,
  rooms: Rect[],
): boolean {
  for (let guard = 0; guard < width * height; guard++) {
    const islands = findThinIslands(tiles, width, height);
    if (islands.length === 0) {
      return true;
    }
    const island = islands[0];
    const owner = findOwner(puzzles, island, width);
    let mended: boolean;
    if (owner) {
      const { room } = owner.built;
      mended = mendIsland(tiles, width, height, island, {
        inside: (x, y) => isInside(room, x, y),
        ground: findGround(tiles, width, room),
        pinned: listPinned(owner.built, keep),
        accept: () => isSolvable(owner),
        open: true,
      });
    } else {
      const before = measureOpen(tiles, width, height, rooms);
      mended = mendIsland(tiles, width, height, island, {
        inside: (x, y) => !isInRooms(rooms, x, y),
        ground: FloorTile.Floor,
        pinned: keep,
        accept: () => {
          const after = measureOpen(tiles, width, height, rooms);
          return after.parts === before.parts && after.runs === before.runs;
        },
        open: false,
      });
    }
    if (!mended) {
      return false;
    }
  }
  return false;
}

function isInRooms(rooms: Rect[], x: number, y: number): boolean {
  for (const room of rooms) {
    if (isInside(room, x, y)) {
      return true;
    }
  }
  return false;
}

/** How many parts the open cells fall into, and how many of those runs lie outside the rooms */
function measureOpen(
  tiles: Uint8Array,
  width: number,
  height: number,
  rooms: Rect[],
): { parts: number; runs: number } {
  return {
    parts: countRegions(tiles, width, height, rooms, false),
    runs: countRegions(tiles, width, height, rooms, true),
  };
}

/** How many regions of open cells there are, joined side to side, counting only those outside every room when `outside` */
function countRegions(
  tiles: Uint8Array,
  width: number,
  height: number,
  rooms: Rect[],
  outside: boolean,
): number {
  const seen = new Uint8Array(width * height);
  let regions = 0;
  for (let start = 0; start < width * height; start++) {
    if (seen[start] === 1 || !isOpenCell(tiles, width, rooms, start, outside)) {
      continue;
    }
    regions++;
    seen[start] = 1;
    const stack: number[] = [start];
    for (let head = 0; head < stack.length; head++) {
      const cell = stack[head];
      for (const [dx, dy] of SIDES) {
        const nx = (cell % width) + dx;
        const ny = Math.floor(cell / width) + dy;
        const next = ny * width + nx;
        const inGrid = nx >= 0 && ny >= 0 && nx < width && ny < height;
        if (inGrid && seen[next] === 0 && isOpenCell(tiles, width, rooms, next, outside)) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
  }
  return regions;
}

/** Whether a cell is open and, when `outside`, outside every room */
function isOpenCell(
  tiles: Uint8Array,
  width: number,
  rooms: Rect[],
  cell: number,
  outside: boolean,
): boolean {
  if (isTile(tiles, cell, FloorTile.Wall)) {
    return false;
  }
  return !outside || !isInRooms(rooms, cell % width, Math.floor(cell / width));
}

/** The puzzle whose rectangle holds a cell of the island, if any */
function findOwner(puzzles: WallPuzzle[], island: number[], width: number): WallPuzzle | null {
  for (const puzzle of puzzles) {
    const { room } = puzzle.built;
    for (const cell of island) {
      if (isInside(room, cell % width, Math.floor(cell / width))) {
        return puzzle;
      }
    }
  }
  return null;
}

function isInside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

/** The tile most of the room's open cells are, which a widening is made of and an opening becomes */
function findGround(tiles: Uint8Array, width: number, room: Rect): FloorTile {
  const counts = new Map<number, number>();
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const tile = tiles[y * width + x];
      if (!isTile(tiles, y * width + x, FloorTile.Wall)) {
        counts.set(tile, (counts.get(tile) ?? 0) + 1);
      }
    }
  }
  let ground = FloorTile.Floor;
  let most = 0;
  for (const [tile, count] of [...counts.entries()].toSorted((one, two) => one[0] - two[0])) {
    if (count > most) {
      most = count;
      ground = tile;
    }
  }
  return ground;
}

/** Cells a change may never touch: the doorways, the start, the doors and the kept cells */
function listPinned(built: BuiltRoom, keep: ReadonlySet<number>): Set<number> {
  const pinned = new Set<number>(keep);
  pinned.add(built.room.entry);
  pinned.add(built.room.exit);
  pinned.add(built.start.player);
  for (const door of built.doors) {
    for (const cell of door.cells) {
      pinned.add(cell);
    }
  }
  if (isWing(built.room)) {
    for (const room of built.room.rooms) {
      for (const cell of room.keep) {
        pinned.add(cell);
      }
    }
  }
  return pinned;
}

/** Whether the puzzle still solves inside its depth's band, and its solution still walks */
function isSolvable(puzzle: WallPuzzle): boolean {
  const moves = puzzle.spec.solve(puzzle.built);
  const [least, most] = puzzle.spec.band(puzzle.depth);
  if (moves == null || moves.length < least || moves.length > most) {
    return false;
  }

  // A theme that kept cells of its own from the build may solve on them though rock now stands
  // there, so the solution is also walked through the theme's own step to the exit
  let state = puzzle.built.start;
  for (const move of moves) {
    state = puzzle.spec.step(puzzle.built, state, move).state;
  }
  return state.player === puzzle.built.room.exit;
}

/** What a change to an island may touch, and what it must leave true */
interface Mend {
  /** Where cells may be changed */
  inside: (x: number, y: number) => boolean;
  /** The tile a widening is taken from and an opening becomes */
  ground: FloorTile;
  /** Cells never changed */
  pinned: ReadonlySet<number>;
  /** Whether the floor is still sound with a change made */
  accept: () => boolean;
  /** Whether the island may be opened when no widening is accepted */
  open: boolean;
}

/** Widens or opens one island; false when no change is accepted */
function mendIsland(
  tiles: Uint8Array,
  width: number,
  height: number,
  island: number[],
  mend: Mend,
): boolean {
  const { ground, pinned } = mend;

  // Each 3x3 square over the island, with the cells it would take from the floor
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (const cell of island) {
    minX = Math.min(minX, cell % width);
    maxX = Math.max(maxX, cell % width);
    minY = Math.min(minY, Math.floor(cell / width));
    maxY = Math.max(maxY, Math.floor(cell / width));
  }
  const options: number[][] = [];
  for (let y = minY - 2; y <= maxY; y++) {
    for (let x = minX - 2; x <= maxX; x++) {
      const fills = listFills(tiles, width, height, x, y, mend);
      if (fills != null && fills.length > 0) {
        options.push(fills);
      }
    }
  }
  options.sort((one, two) => one.length - two.length);
  for (const fills of options.slice(0, WIDEN_TRIES)) {
    for (const cell of fills) {
      tiles[cell] = FloorTile.Wall;
    }
    if (mend.accept()) {
      return true;
    }
    for (const cell of fills) {
      tiles[cell] = ground;
    }
  }

  // Opened: every cell of the island goes back to the floor
  if (!mend.open) {
    return false;
  }
  for (const cell of island) {
    if (pinned.has(cell) || !mend.inside(cell % width, Math.floor(cell / width))) {
      return false;
    }
  }
  for (const cell of island) {
    tiles[cell] = ground;
  }
  if (mend.accept()) {
    return true;
  }
  for (const cell of island) {
    tiles[cell] = FloorTile.Wall;
  }
  return false;
}

/**
 * The cells a 3x3 square at (x, y) takes from the floor to be rock, or null when it
 * cannot be: off the inside of the grid, or over a cell that is not plain ground or is pinned
 */
function listFills(
  tiles: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  mend: Mend,
): number[] | null {
  if (x < 1 || y < 1 || x + 3 > width - 1 || y + 3 > height - 1) {
    return null;
  }
  const fills: number[] = [];
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const cell = (y + dy) * width + x + dx;
      if (isTile(tiles, cell, FloorTile.Wall)) {
        continue;
      }
      const free = isTile(tiles, cell, mend.ground) && !mend.pinned.has(cell);
      if (!free || !mend.inside(x + dx, y + dy)) {
        return null;
      }
      fills.push(cell);
    }
  }
  return fills;
}
