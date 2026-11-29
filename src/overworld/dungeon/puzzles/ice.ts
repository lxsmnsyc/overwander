import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import {
  clearRoom,
  enterByExit,
  expandSteps,
  findDoorwayGuard,
  getRoomCell,
  getRoomIndex,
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
 * Ice sliding, after the ice gyms and the Ice Path. The room's floor is
 * ice, with rocks scattered on it. A step onto ice does not stop: the
 * walker slides on in the same direction until the next cell is rock or
 * the room's rim. The two doorway cells are bare floor, so a slide stops
 * on them.
 *
 * A layout is drawn at random and measured by a search over where each
 * slide stops. It is kept when its shortest way through is inside the
 * depth's band, and when the walker can never stand where neither
 * doorway can be reached again.
 */

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 120;

export default function createIcePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Ice,
    build: buildIceRoom,
    solve: solveIceRoom,
    band: getIceBand,
    step: stepIceRoom,
    tiles: [FloorTile.Ice],
  };
}

/** The shortest solution a room may have at a depth: a deeper room asks for more stops */
function getIceBand(depth: number): [number, number] {
  return [3 + (depth >> 2), 14 + 4 * depth];
}

/** An ice room read once into room-index arrays */
interface IceGrid {
  w: number;
  h: number;
  rock: Uint8Array;
  ice: Uint8Array;
}

const GRIDS = new WeakMap<BuiltRoom, IceGrid>();

function getIceGrid(built: BuiltRoom): IceGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const size = room.w * room.h;
  const grid: IceGrid = {
    w: room.w,
    h: room.h,
    rock: new Uint8Array(size),
    ice: new Uint8Array(size),
  };

  for (let index = 0; index < size; index++) {
    const cell = getRoomCell(room, width, index);

    grid.rock[index] = isTile(tiles, cell, FloorTile.Wall) ? 1 : 0;
    grid.ice[index] = isTile(tiles, cell, FloorTile.Ice) ? 1 : 0;
  }
  GRIDS.set(built, grid);
  return grid;
}

/** The room index one step on, or -1 past the rim */
function stepGrid(grid: IceGrid, index: number, direction: Direction): number {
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
 * Where a move ends, by room index, the rule every search and `step`
 * share. A move into rock or past the rim stays put; a step onto ice
 * slides on until the next cell is rock or past the rim
 */
function slideIce(grid: IceGrid, from: number, direction: Direction): number {
  let at = stepGrid(grid, from, direction);

  if (at < 0 || grid.rock[at] === 1) {
    return from;
  }
  while (grid.ice[at] === 1) {
    const next = stepGrid(grid, at, direction);

    if (next < 0 || grid.rock[next] === 1) {
      break;
    }
    at = next;
  }
  return at;
}

function stepIceRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, width } = built;
  const grid = getIceGrid(built);
  const from = getRoomIndex(room, width, state.player);
  const to = slideIce(grid, from, direction);

  if (to === from) {
    return { state, changed: [] };
  }
  return { state: { player: getRoomCell(room, width, to), extra: null }, changed: [] };
}

/** The room searched stop by stop: the shortest way through and whether no stop is a dead end */
function searchIceRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const grid = getIceGrid(built);
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player),
    expand: (cell) => expandSteps(cell, (from, direction) => slideIce(grid, from, direction)),
    isGoal: (cell) => cell === exit,
    isOut: (cell) => cell === entry,
    whole,
  });

  if (found == null) {
    return null;
  }
  return { path: found.length == null ? null : readDirections(found.path), open: found.open };
}

function solveIceRoom(built: BuiltRoom): Direction[] | null {
  return searchIceRoom(built, false)?.path ?? null;
}

function buildIceRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getIceBand(depth);
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    const built = drawIceLayout(rng, room, depth, tiles, width);
    // Entered by either doorway, every stop leads to a way out
    const found = searchIceRoom(built, true);
    const back = searchIceRoom(enterByExit(built), true);
    const length = found?.open === true ? solveIceRoom(built)?.length : null;

    if (back?.open !== true || length == null) {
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
    return drawIceLayout(rng, room, 0, tiles, width, 0);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/** One layout: rocks on a bare room, then every open cell but the doorways turned to ice */
function drawIceLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
  rocks = 5 + (depth >> 1) + rollBelow(rng, 4),
): BuiltRoom {
  clearRoom(room, tiles, width);
  scatterRock(rng, room, tiles, width, rocks, findDoorwayGuard(room, width));

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.Floor) && cell !== room.entry && cell !== room.exit) {
      tiles[cell] = FloorTile.Ice;
    }
  }
  return {
    theme: PuzzleTheme.Ice,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: null,
  };
}
