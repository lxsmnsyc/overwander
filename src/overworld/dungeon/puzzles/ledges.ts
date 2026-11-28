import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import type { Floor } from '../floor';
import {
  clearRoom,
  enterByExit,
  expandSteps,
  findDoorwayGuard,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  readDirections,
  restoreRoom,
  rollBelow,
  saveRoom,
  scatterRock,
  searchGrid,
} from '../grid-search';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  PuzzleTheme,
} from './index';

/**
 * Ledges, after Victory Road. A trench a level down crosses the room
 * between its doorways. The rim of the ground above it is a ledge: the
 * walker hops down over it into the trench, and cannot climb back. Ramps
 * on the far rim are the only way up, so every cell the walker reaches
 * still leads on to the exit.
 *
 * The ground is terrace levels, as the overworld's is: a cell higher
 * than any cell round it is a face, drawn as the terrain's cliff, and a
 * ramp is a face with a way through, drawn as a slope. A face that is
 * not a ramp is a `Ledge` tile.
 */

/** What the room is built with, kept on `BuiltRoom.extra` */
export interface LedgeRoom {
  /** Each room cell's level by room index: 0 is the corridors' level, lower is down */
  levels: number[];
  /** Ramp cells, as floor cells */
  ramps: number[];
}

function isLedgeRoom(value: unknown): value is LedgeRoom {
  return hasKeys(value, ['levels', 'ramps']);
}

/** What a ledge room was built with */
export function readLedgeRoom(built: BuiltRoom): LedgeRoom {
  if (!isLedgeRoom(built.extra)) {
    throw new Error('not a ledge room');
  }
  return built.extra;
}

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 24;

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

const AROUND: readonly [number, number][] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

export default function createLedgePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Ledges,
    build: buildLedgeRoom,
    solve: solveLedgeRoom,
    band: getLedgeBand,
    step: stepLedgeRoom,
    tiles: [FloorTile.Ledge],
  };
}

function getLedgeBand(depth: number): [number, number] {
  return [6 + (depth >> 1), 80 + 10 * depth];
}

/** A ledge room read once into room-index arrays */
interface LedgeGrid {
  w: number;
  h: number;
  rock: Uint8Array;
  level: Int8Array;
  /** A face nobody walks on: a ledge to hop over */
  ledge: Uint8Array;
  ramp: Uint8Array;
}

const GRIDS = new WeakMap<BuiltRoom, LedgeGrid>();

function getLedgeGrid(built: BuiltRoom): LedgeGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const layout = readLedgeRoom(built);
  const size = room.w * room.h;
  const grid: LedgeGrid = {
    w: room.w,
    h: room.h,
    rock: new Uint8Array(size),
    level: new Int8Array(layout.levels),
    ledge: new Uint8Array(size),
    ramp: new Uint8Array(size),
  };

  for (let index = 0; index < size; index++) {
    const cell = getRoomCell(room, width, index);

    grid.rock[index] = isTile(tiles, cell, FloorTile.Wall) ? 1 : 0;
    grid.ledge[index] = isTile(tiles, cell, FloorTile.Ledge) ? 1 : 0;
  }
  for (const cell of layout.ramps) {
    grid.ramp[getRoomIndex(room, width, cell)] = 1;
  }
  GRIDS.set(built, grid);
  return grid;
}

/** The room index one step on, or -1 past the rim */
function stepGrid(grid: LedgeGrid, index: number, direction: Direction): number {
  const x = index % grid.w;

  if (direction === 0) {
    return index >= grid.w ? index - grid.w : -1;
  }
  if (direction === 2) {
    return index + grid.w < grid.w * grid.h ? index + grid.w : -1;
  }
  if (direction === 1) {
    return x + 1 < grid.w ? index + 1 : -1;
  }
  return x > 0 ? index - 1 : -1;
}

/**
 * One step of the walker by room index, the rule every search and
 * `step` share. Level ground is walked; a ramp joins two levels. Walking
 * into a ledge from the ground it rims hops over it, onto the lower
 * ground beyond; a ledge is never walked onto or climbed. A move that
 * goes nowhere answers the same index
 */
function moveLedges(grid: LedgeGrid, player: number, direction: Direction): number {
  const to = stepGrid(grid, player, direction);

  if (to < 0 || grid.rock[to] === 1) {
    return player;
  }

  // A ledge is hopped over from its own level, down onto ground that is not itself a ledge
  if (grid.ledge[to] === 1) {
    const beyond = stepGrid(grid, to, direction);
    const hops =
      grid.level[player] === grid.level[to] &&
      beyond >= 0 &&
      grid.rock[beyond] === 0 &&
      grid.ledge[beyond] === 0 &&
      grid.level[beyond] < grid.level[to];

    return hops ? beyond : player;
  }

  // Level ground is walked, and a ramp climbs or drops one level
  const rise = Math.abs(grid.level[to] - grid.level[player]);
  const ramp = grid.ramp[to] === 1 || grid.ramp[player] === 1;

  return rise === 0 || (rise === 1 && ramp) ? to : player;
}

function stepLedgeRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, width } = built;
  const grid = getLedgeGrid(built);
  const player = getRoomIndex(room, width, state.player);
  const next = moveLedges(grid, player, direction);

  if (next === player) {
    return { state, changed: [] };
  }
  return { state: { player: getRoomCell(room, width, next), extra: null }, changed: [] };
}

/** The room searched cell by cell: the shortest way through and whether no cell is a dead end */
function searchLedgeRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const grid = getLedgeGrid(built);
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player),
    expand: (cell) => expandSteps(cell, (from, direction) => moveLedges(grid, from, direction)),
    isGoal: (cell) => cell === exit,
    isOut: (cell) => cell === entry,
    whole,
  });

  if (found == null) {
    return null;
  }
  return { path: found.length == null ? null : readDirections(found.path), open: found.open };
}

function solveLedgeRoom(built: BuiltRoom): Direction[] | null {
  return searchLedgeRoom(built, false)?.path ?? null;
}

/**
 * Each cell's terrace level on a floor, for the board: the ledge rooms'
 * own levels, 0 everywhere else. Ramps are the faces with a way through,
 * which the board draws as slopes
 */
export function readLedgeGround(floor: Floor): { levels: Map<number, number>; ramps: Set<number> } {
  const levels = new Map<number, number>();
  const ramps = new Set<number>();

  for (const puzzle of floor.puzzles) {
    if (puzzle.theme !== PuzzleTheme.Ledges) {
      continue;
    }

    const { room, width } = puzzle.built;
    if (!isLedgeRoom(puzzle.built.extra)) {
      continue;
    }

    const layout = puzzle.built.extra;
    for (const [index, level] of layout.levels.entries()) {
      if (level !== 0) {
        levels.set(getRoomCell(room, width, index), level);
      }
    }
    for (const cell of layout.ramps) {
      ramps.add(cell);
    }
  }
  return { levels, ramps };
}

function buildFlatRoom(room: PuzzleRoom, tiles: Uint8Array, width: number): BuiltRoom {
  clearRoom(room, tiles, width);

  const levels: number[] = [];

  for (let index = 0; index < room.w * room.h; index++) {
    levels.push(0);
  }
  return {
    theme: PuzzleTheme.Ledges,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: { levels, ramps: [] } satisfies LedgeRoom,
  };
}

function buildLedgeRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getLedgeBand(depth);
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    // Each layout is drawn from an empty room and measured by the whole search
    clearRoom(room, tiles, width);

    const built = drawLedgeLayout(rng, room, depth, tiles, width);
    // Entered by either doorway, every cell reached leads to a way out
    const found = built == null ? null : searchLedgeRoom(built, true);
    const back = built == null ? null : searchLedgeRoom(enterByExit(built), true);
    const length = built == null ? null : solveLedgeRoom(built)?.length;

    if (built == null || found?.open !== true || back?.open !== true || length == null) {
      continue;
    }
    if (length >= min && length <= max) {
      return built;
    }

    // Outside the band, the nearest layout is kept for when every try misses
    const gap = length < min ? min - length : length - max;

    if (easiest == null || gap < easiest.gap) {
      easiest = { built, saved: saveRoom(room, tiles, width), gap };
    }
  }
  if (easiest == null) {
    return buildFlatRoom(room, tiles, width);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/**
 * The rows (or columns) a trench may run along, as its first and last,
 * with a ledge and a row of ground on each side and the doorways on
 * opposite sides of it
 */
function findTrenchPlaces(span: number, entry: number, exit: number): [number, number][] {
  const places: [number, number][] = [];
  const low = Math.min(entry, exit);
  const high = Math.max(entry, exit);

  for (let first = 2; first < span; first++) {
    for (let last = first + 1; last <= first + 2 && last + 2 < span; last++) {
      if (low <= first - 2 && high >= last + 2) {
        places.push([first, last]);
      }
    }
  }
  return places;
}

/** A layout of a trench, its ledges and ramps, or null when this draw cannot hold one */
function drawLedgeLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom | null {
  const { entry, exit } = room;
  const entryX = (entry % width) - room.x;
  const entryY = Math.floor(entry / width) - room.y;
  const exitX = (exit % width) - room.x;
  const exitY = Math.floor(exit / width) - room.y;

  // The trench runs across the room between the doorways, as rows or as columns
  const rows = findTrenchPlaces(room.h, entryY, exitY);
  const columns = findTrenchPlaces(room.w, entryX, exitX);
  // Across the camera's view where the doorways allow it, so the near rim's cliff faces the camera
  const across = rows.length > 0;
  const places = across ? rows : columns;

  // Doorways too close along both ways leave room only for a basin beside the way through
  const dug =
    places.length === 0
      ? digBasin(rng, room, width)
      : digTrench(rng, room, width, depth, across, places[rollBelow(rng, places.length)]);

  if (dug == null) {
    return null;
  }

  const { levels, ramps, rims } = dug;

  // Rock to walk round, more deeper down, never on a doorway, the rims or beside a ramp
  const kept = findDoorwayGuard(room, width);

  for (const ramp of ramps) {
    for (const [dx, dy] of [[0, 0], ...AROUND]) {
      kept.add(ramp + dy * width + dx);
    }
  }
  for (const rim of rims) {
    kept.add(rim);
  }
  scatterRock(rng, room, tiles, width, rollBelow(rng, 2 + (depth >> 1)), kept);

  // Every face that is not a ramp is a ledge
  for (let at = 0; at < room.w * room.h; at++) {
    const cell = getRoomCell(room, width, at);

    if (isTile(tiles, cell, FloorTile.Wall) || ramps.includes(cell)) {
      continue;
    }
    if (isFace(room, tiles, width, levels, at)) {
      tiles[cell] = FloorTile.Ledge;
    }
  }
  return {
    theme: PuzzleTheme.Ledges,
    room,
    tiles,
    width,
    start: { player: entry, extra: null },
    doors: [],
    extra: { levels, ramps } satisfies LedgeRoom,
  };
}

/** A dug room: each cell's level by room index, the ramps, and the rim cells kept clear of rock */
interface DugRoom {
  levels: number[];
  ramps: number[];
  rims: number[];
}

/**
 * A trench across the room between the doorways, from `first` to `last`
 * along the cross axis, with its ramps on the far rim. Deeper down there
 * is one ramp, set far along from the exit
 */
function digTrench(
  rng: AleaRNG,
  room: PuzzleRoom,
  width: number,
  depth: number,
  across: boolean,
  [first, last]: [number, number],
): DugRoom {
  const entryAt = across ? Math.floor(room.entry / width) - room.y : (room.entry % width) - room.x;
  const exitAlong = across ? (room.exit % width) - room.x : Math.floor(room.exit / width) - room.y;
  const downward = entryAt < first;
  const index = (along: number, at: number): number =>
    across ? at * room.w + along : along * room.w + at;
  const length = across ? room.w : room.h;
  const dug: DugRoom = { levels: [], ramps: [], rims: [] };

  for (let at = 0; at < room.w * room.h; at++) {
    dug.levels.push(0);
  }
  for (let at = first; at <= last; at++) {
    for (let along = 0; along < length; along++) {
      dug.levels[index(along, at)] = -1;
    }
  }
  for (let along = 0; along < length; along++) {
    dug.rims.push(getRoomCell(room, width, index(along, first - 1)));
    dug.rims.push(getRoomCell(room, width, index(along, last + 1)));
  }

  // Ramps on the far rim, so the near rim is ledges only and the way back is the way on
  const far = downward ? last + 1 : first - 1;
  const count = depth >= 4 ? 1 : 1 + rollBelow(rng, 2);

  for (let tries = 0; tries < 12 && dug.ramps.length < count; tries++) {
    const along = rollBelow(rng, length);
    const reach = Math.abs(along - exitAlong) / length;

    if (reach < Math.min(0.6, depth * 0.1) && tries < 8) {
      continue;
    }

    const cell = getRoomCell(room, width, index(along, far));

    if (!dug.ramps.includes(cell)) {
      dug.ramps.push(cell);
    }
  }
  return dug;
}

/**
 * A basin a level down inside the room, two cells or more from either
 * doorway, ledges all round it and a ramp on one side. Null when none fits
 */
function digBasin(rng: AleaRNG, room: PuzzleRoom, width: number): DugRoom | null {
  const doors = [room.entry, room.exit];

  for (let tries = 0; tries < 12; tries++) {
    const w = 2 + rollBelow(rng, Math.max(1, room.w - 5));
    const h = 2 + rollBelow(rng, Math.max(1, room.h - 5));
    const x = 1 + rollBelow(rng, Math.max(1, room.w - w - 1));
    const y = 1 + rollBelow(rng, Math.max(1, room.h - h - 1));

    if (x + w >= room.w || y + h >= room.h) {
      continue;
    }

    // No doorway on the basin's rim or a cell from it
    let near = false;

    for (const door of doors) {
      const dx = (door % width) - room.x;
      const dy = Math.floor(door / width) - room.y;

      near ||= dx >= x - 2 && dx <= x + w + 1 && dy >= y - 2 && dy <= y + h + 1;
    }
    if (near) {
      continue;
    }

    const dug: DugRoom = { levels: [], ramps: [], rims: [] };

    for (let at = 0; at < room.w * room.h; at++) {
      const ax = at % room.w;
      const ay = Math.floor(at / room.w);
      const inside = ax >= x && ax < x + w && ay >= y && ay < y + h;
      const rim = ax >= x - 1 && ax <= x + w && ay >= y - 1 && ay <= y + h;

      dug.levels.push(inside ? -1 : 0);
      if (rim && !inside) {
        dug.rims.push(getRoomCell(room, width, at));
      }
    }

    // One ramp in the middle of a side, never a corner
    const side = rollBelow(rng, 4);
    let rampX = x + rollBelow(rng, w);
    let rampY = y + rollBelow(rng, h);

    if (side === 0) {
      rampY = y - 1;
    } else if (side === 2) {
      rampY = y + h;
    } else if (side === 1) {
      rampX = x + w;
    } else {
      rampX = x - 1;
    }
    dug.ramps.push(getRoomCell(room, width, rampY * room.w + rampX));
    return dug;
  }
  return null;
}

/** Whether a room cell stands higher than any open cell round it, diagonals counted */
function isFace(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  levels: readonly number[],
  at: number,
): boolean {
  const x = at % room.w;
  const y = Math.floor(at / room.w);

  for (const [dx, dy] of AROUND) {
    const nx = x + dx;
    const ny = y + dy;

    if (nx < 0 || ny < 0 || nx >= room.w || ny >= room.h) {
      continue;
    }

    const near = ny * room.w + nx;

    if (
      !isTile(tiles, getRoomCell(room, width, near), FloorTile.Wall) &&
      levels[near] < levels[at]
    ) {
      return true;
    }
  }
  return false;
}

/** For tests: every direction a walker tries from a cell, through the room's own rule */
export function listLedgeMoves(built: BuiltRoom, cell: number): number[] {
  const moves: number[] = [];

  for (const direction of DIRECTIONS) {
    moves.push(stepLedgeRoom(built, { player: cell, extra: null }, direction).state.player);
  }
  return moves;
}
