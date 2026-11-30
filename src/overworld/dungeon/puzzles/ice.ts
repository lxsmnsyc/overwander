import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
import {
  clearRoom,
  expandSteps,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  readDirections,
  rollBelow,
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
 * Ice sliding, after the ice gyms and the Ice Path: a wide room of open
 * ice with a few rocks. A step onto ice does not stop: the walker slides
 * on in the same direction until the next cell is rock or the room's
 * rim, so a slide never stops on open ice. The two doorway cells are
 * bare floor, so a slide stops on them.
 *
 * The solution is drawn first, as a list of slides. Each slide gets a
 * direction and a length, and a block of rock (or the rim) is put just
 * past where it stops, never on a cell an earlier slide crossed. A few
 * more blocks are laid as decoys, to make stops that look like progress.
 * Then the room is searched: a slide is not undone by sliding back, so a
 * stop can be one from which no doorway is reached again. Only when the
 * list leaves such a stop does a rock go in to give it a way out, which
 * grows the list into a tree; a room that cannot be mended is drawn
 * again. The search also confirms that no shortcut beats the list.
 */

/** How many lists are drawn before the room is left open and easy */
const LIST_TRIES = 400;
/** The share of the room's cells that may be rock, so at least 70% stays open */
const ROCK_SHARE = 0.22;
/** How many blocks are tried for each decoy, and for each mend */
const DECOY_TRIES = 14;
const MEND_TRIES = 40;
/** How many mends a list gets before it is drawn again */
const MEND_ROUNDS = 6;
/** How many rounds, and blocks a round, close the shortcuts a list leaves */
const SHORTCUT_ROUNDS = 8;
const SHORTCUT_TRIES = 40;

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

export default function createIcePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Ice,
    build: buildIceRoom,
    solve: solveIceRoom,
    band: getIceBand,
    step: stepIceRoom,
    tiles: [FloorTile.Ice],
    size: [15, 20, 15, 20],
  };
}

/** How many slides the drawn list holds at a depth: a deeper room asks for more */
export function getIceSlides(depth: number, extra: number): number {
  return 4 + depth + extra;
}

/** The shortest solution a room may have at a depth, in slides */
function getIceBand(depth: number): [number, number] {
  return [getIceSlides(depth, 0), getIceSlides(depth, 2)];
}

/** An ice room read once into room-index arrays */
export interface IceGrid {
  w: number;
  h: number;
  /** Room index of the entry and exit doorways */
  entry: number;
  exit: number;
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
  const grid = createIceGrid(
    room.w,
    room.h,
    getRoomIndex(room, width, room.entry),
    getRoomIndex(room, width, room.exit),
  );

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    grid.rock[index] = isTile(tiles, cell, FloorTile.Wall) ? 1 : 0;
    grid.ice[index] = isTile(tiles, cell, FloorTile.Ice) ? 1 : 0;
  }
  GRIDS.set(built, grid);
  return grid;
}

/** A room of open ice with bare floor at the two doorways */
export function createIceGrid(w: number, h: number, entry: number, exit: number): IceGrid {
  const grid: IceGrid = {
    w,
    h,
    entry,
    exit,
    rock: new Uint8Array(w * h),
    ice: new Uint8Array(w * h).fill(1),
  };

  grid.ice[entry] = 0;
  grid.ice[exit] = 0;
  return grid;
}

function copyIceGrid(grid: IceGrid): IceGrid {
  return { ...grid, rock: grid.rock.slice(), ice: grid.ice.slice() };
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
 * slides on until the next cell is rock or past the rim, so a slide
 * never stops on open ice, only on a doorway, against rock or at the rim
 */
export function slideIce(grid: IceGrid, from: number, direction: Direction): number {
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

/** The list a room was drawn from, empty for a room built without one */
export function readIceList(built: BuiltRoom): Direction[] {
  const list: Direction[] = [];

  if (!hasKeys(built.extra, ['list']) || !Array.isArray(built.extra.list)) {
    return list;
  }
  for (const move of Array.from<unknown>(built.extra.list)) {
    if (move === 0 || move === 1 || move === 2 || move === 3) {
      list.push(move);
    }
  }
  return list;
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

function solveIceRoom(built: BuiltRoom): Direction[] | null {
  const { room, width } = built;
  const grid = getIceGrid(built);
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player),
    expand: (cell) => expandSteps(cell, (from, direction) => slideIce(grid, from, direction)),
    isGoal: (cell) => cell === exit,
  });

  if (found?.length == null) {
    return null;
  }
  return readDirections(found.path);
}

/** Every stop the walker reaches from `start`, with its distance in slides, nearest first */
interface StopSearch {
  /** Slides to each room index, -1 where it is never a stop */
  dist: Int16Array;
  /** How many different shortest ways of slides reach each stop, up to 2 */
  ways: Uint8Array;
  order: number[];
}

/** A search over the stops from `start`; the walker leaves at the exit, so it is not expanded */
function searchStops(grid: IceGrid, start: number): StopSearch {
  const dist = new Int16Array(grid.w * grid.h).fill(-1);
  const ways = new Uint8Array(grid.w * grid.h);
  const order = [start];

  dist[start] = 0;
  ways[start] = 1;
  for (let head = 0; head < order.length; head++) {
    const from = order[head];

    if (from === grid.exit) {
      continue;
    }
    for (const direction of DIRECTIONS) {
      const to = slideIce(grid, from, direction);

      if (dist[to] < 0) {
        dist[to] = dist[from] + 1;
        order.push(to);
      }
      if (to !== from && dist[to] === dist[from] + 1) {
        ways[to] = Math.min(2, ways[to] + ways[from]);
      }
    }
  }
  return { dist, ways, order };
}

/**
 * The stops from which no doorway can be reached again, over every stop
 * the walker reaches from either doorway. A slide is not undone by
 * sliding back, so such a stop can exist in a room that is solvable
 */
export function findIceTraps(grid: IceGrid): number[] {
  const reached = new Uint8Array(grid.w * grid.h);
  const queue = [grid.entry, grid.exit];
  const next = new Int32Array(grid.w * grid.h * 4);

  reached[grid.entry] = 1;
  reached[grid.exit] = 1;
  for (let head = 0; head < queue.length; head++) {
    for (const direction of DIRECTIONS) {
      const to = slideIce(grid, queue[head], direction);

      next[queue[head] * 4 + direction] = to;
      if (reached[to] === 0) {
        reached[to] = 1;
        queue.push(to);
      }
    }
  }

  // A stop is free when some slide from it reaches a free stop; the doorways are free
  const free = new Uint8Array(grid.w * grid.h);
  let changed = true;

  free[grid.entry] = 1;
  free[grid.exit] = 1;
  while (changed) {
    changed = false;
    for (const stop of queue) {
      if (free[stop] === 1) {
        continue;
      }
      for (const direction of DIRECTIONS) {
        if (free[next[stop * 4 + direction]] === 1) {
          free[stop] = 1;
          changed = true;
          break;
        }
      }
    }
  }

  const traps: number[] = [];

  for (const stop of queue) {
    if (free[stop] === 0) {
      traps.push(stop);
    }
  }
  return traps;
}

/** The cells of the 3 by 3 round each doorway: no rock goes there, so each doorway stays open */
function markDoorways(grid: IceGrid, marks: Uint8Array): void {
  for (const door of [grid.entry, grid.exit]) {
    const x = door % grid.w;
    const y = Math.floor(door / grid.w);

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx >= 0 && x + dx < grid.w && y + dy >= 0 && y + dy < grid.h) {
          marks[(y + dy) * grid.w + x + dx] = 1;
        }
      }
    }
  }
}

/** The top-left room indexes of the 2 by 2 blocks that hold `index`, lie in the room and touch no marked cell */
function findCorners(grid: IceGrid, marks: Uint8Array, index: number): number[] {
  const x = index % grid.w;
  const y = Math.floor(index / grid.w);
  const corners: number[] = [];

  for (let top = y - 1; top <= y; top++) {
    for (let left = x - 1; left <= x; left++) {
      if (left < 0 || top < 0 || left + 1 >= grid.w || top + 1 >= grid.h) {
        continue;
      }

      const at = top * grid.w + left;

      if (marks[at] + marks[at + 1] + marks[at + grid.w] + marks[at + grid.w + 1] === 0) {
        corners.push(at);
      }
    }
  }
  return corners;
}

/** Lay the 2 by 2 block of rock whose top left is `corner`; rock stays in blocks so the floor can draw it */
function layBlock(grid: IceGrid, corner: number): void {
  for (const at of [corner, corner + 1, corner + grid.w, corner + grid.w + 1]) {
    grid.rock[at] = 1;
    grid.ice[at] = 0;
  }
}

function countRock(grid: IceGrid): number {
  let count = 0;

  for (const rock of grid.rock) {
    count += rock;
  }
  return count;
}

function shuffle(rng: AleaRNG, items: unknown[]): void {
  for (let at = items.length - 1; at > 0; at--) {
    const other = rollBelow(rng, at + 1);
    const held = items[at];

    items[at] = items[other];
    items[other] = held;
  }
}

/** One slide of the list as it could be drawn: where it stops and the block that stops it, -1 when the rim or a rock does */
interface SlideOption {
  direction: Direction;
  stop: number;
  corner: number;
}

/**
 * The slides from `at` that could join the list: each stop along a
 * direction, at least two cells on, with the block that would hold it
 * there. Cells of earlier slides, doorway cells and the cells of this
 * slide are never rock, so `marks` holds them
 */
function listSlides(
  grid: IceGrid,
  marks: Uint8Array,
  at: number,
  stopped: ReadonlySet<number>,
  banned: Direction | -1,
): SlideOption[] {
  const options: SlideOption[] = [];

  for (const direction of DIRECTIONS) {
    if (direction === banned) {
      continue;
    }

    const crossed: number[] = [];
    let cell = at;

    for (;;) {
      cell = stepGrid(grid, cell, direction);
      if (cell < 0 || grid.rock[cell] === 1 || grid.ice[cell] === 0) {
        break;
      }

      // This cell is a stop if the cell past it is the rim, rock or room for a block
      crossed.push(cell);
      const past = stepGrid(grid, cell, direction);
      if (crossed.length < 2 || stopped.has(cell)) {
        continue;
      }
      if (past < 0 || grid.rock[past] === 1) {
        options.push({ direction, stop: cell, corner: -1 });
        continue;
      }
      if (grid.ice[past] === 0) {
        continue;
      }
      for (const mark of crossed) {
        marks[mark] += 1;
      }
      for (const corner of findCorners(grid, marks, past)) {
        options.push({ direction, stop: cell, corner });
      }
      for (const mark of crossed) {
        marks[mark] -= 1;
      }
    }
  }
  return options;
}

/** A list of slides drawn into a grid */
interface IceList {
  directions: Direction[];
  /** The stops in order, the entry first and the exit last */
  stops: number[];
  /** Cells any slide crossed, which no rock may take */
  trail: Uint8Array;
}

/** Whether a slide from `stop` reaches the exit, in some direction */
function findExitSlide(grid: IceGrid, stop: number): Direction | null {
  for (const direction of DIRECTIONS) {
    if (slideIce(grid, stop, direction) === grid.exit) {
      return direction;
    }
  }
  return null;
}

/**
 * Mark every cell a slide from `from` to `to` crossed, the two ends
 * included, the way a walker would
 */
function markTrail(grid: IceGrid, trail: Uint8Array, from: number, direction: Direction): void {
  const to = slideIce(grid, from, direction);
  let cell = from;

  trail[cell] = 1;
  while (cell !== to) {
    cell = stepGrid(grid, cell, direction);
    trail[cell] = 1;
  }
}

/**
 * Draw `count` slides from the entry to the exit, laying the block past
 * each stop into `grid`. The last two slides are fitted to the exit: the
 * second to last stops where the exit can be reached in one slide.
 * Answers null when a stop has no slide to go on with
 */
function drawSlides(rng: AleaRNG, grid: IceGrid, marks: Uint8Array, count: number): IceList | null {
  const stopped = new Set<number>([grid.entry]);
  const list: IceList = {
    directions: [],
    stops: [grid.entry],
    trail: new Uint8Array(grid.w * grid.h),
  };
  let at = grid.entry;
  let banned: Direction | -1 = -1;

  for (let slide = 0; slide < count - 1; slide++) {
    const options = listSlides(grid, marks, at, stopped, banned);
    let chosen: SlideOption | null = null;

    shuffle(rng, options);
    for (const option of options) {
      const tried = copyIceGrid(grid);

      if (option.corner >= 0) {
        layBlock(tried, option.corner);
      }

      // The block must stop the slide where it was drawn to, and the last turn must see the exit
      if (slideIce(tried, at, option.direction) !== option.stop) {
        continue;
      }
      if (slide === count - 2 && findExitSlide(tried, option.stop) == null) {
        continue;
      }
      chosen = option;
      break;
    }
    if (chosen == null) {
      return null;
    }
    if (chosen.corner >= 0) {
      layBlock(grid, chosen.corner);
    }
    markTrail(grid, list.trail, at, chosen.direction);
    for (let cell = 0; cell < marks.length; cell++) {
      marks[cell] = marks[cell] === 1 || list.trail[cell] === 1 ? 1 : 0;
    }
    list.directions.push(chosen.direction);
    list.stops.push(chosen.stop);
    stopped.add(chosen.stop);
    at = chosen.stop;
    banned = turnBack(chosen.direction);
  }

  const last = findExitSlide(grid, at);

  if (last == null) {
    return null;
  }
  markTrail(grid, list.trail, at, last);
  list.directions.push(last);
  list.stops.push(grid.exit);
  return list;
}

/**
 * How many stops off the way tempt: reached from the entry in no more
 * slides than the way takes to its second to last stop, in line with the
 * exit, and yet with no slide to it. The player sees the exit from there
 */
function countTempting(
  grid: IceGrid,
  search: StopSearch,
  onWay: ReadonlySet<number>,
  slides: number,
): number {
  const exitX = grid.exit % grid.w;
  const exitY = Math.floor(grid.exit / grid.w);
  let count = 0;

  for (const stop of search.order) {
    if (onWay.has(stop) || search.dist[stop] > slides - 2) {
      continue;
    }
    if (
      (stop % grid.w === exitX || Math.floor(stop / grid.w) === exitY) &&
      findExitSlide(grid, stop) == null
    ) {
      count++;
    }
  }
  return count;
}

/** A random 2 by 2 block of the room that touches no marked cell, as its top left, or -1 */
function findFreeCorner(rng: AleaRNG, grid: IceGrid, marks: Uint8Array): number {
  const corner = rollBelow(rng, grid.h - 1) * grid.w + rollBelow(rng, grid.w - 1);

  if (marks[corner] + marks[corner + 1] + marks[corner + grid.w] + marks[corner + grid.w + 1] > 0) {
    return -1;
  }
  return corner;
}

/** How good a room's shortest way is for a list of `slides`: the list's length, with no second way of it the best */
function rateWay(grid: IceGrid, search: StopSearch, slides: number): number {
  const length = search.dist[grid.exit];

  if (length < 0 || length > slides) {
    return -1;
  }
  return length * 4 - search.ways[grid.exit];
}

/**
 * Close the shortcuts the list's own rocks leave, and the second ways
 * of its length: while the shortest way is shorter than the list or is
 * not the only one, lay the block, off the trail, that rates the way
 * best without passing the list. Answers whether the list is the way
 */
function closeShortcuts(rng: AleaRNG, grid: IceGrid, marks: Uint8Array, slides: number): boolean {
  const limit = Math.floor(grid.w * grid.h * ROCK_SHARE);
  const done = slides * 4 - 1;
  let rating = rateWay(grid, searchStops(grid, grid.entry), slides);

  for (let round = 0; round < SHORTCUT_ROUNDS && rating < done; round++) {
    let best: IceGrid | null = null;

    for (let tries = 0; tries < SHORTCUT_TRIES; tries++) {
      const corner = findFreeCorner(rng, grid, marks);

      if (corner < 0) {
        continue;
      }

      const tried = copyIceGrid(grid);

      layBlock(tried, corner);

      const found = rateWay(tried, searchStops(tried, grid.entry), slides);

      if (found > rating && countRock(tried) <= limit) {
        best = tried;
        rating = found;
      }
    }
    if (best != null) {
      grid.rock.set(best.rock);
      grid.ice.set(best.ice);
    }
  }
  return rating === done;
}

/**
 * Lay up to `wanted` blocks of decoy rock, each the best of a few random
 * places for the wrong stops it makes, kept only when the shortest way is
 * still the list
 */
function drawDecoys(
  rng: AleaRNG,
  grid: IceGrid,
  marks: Uint8Array,
  list: IceList,
  wanted: number,
): void {
  const onWay = new Set<number>(list.stops);
  const limit = Math.floor(grid.w * grid.h * ROCK_SHARE);

  for (let made = 0; made < wanted; made++) {
    let best: IceGrid | null = null;
    let bestScore = -1;

    for (let tries = 0; tries < DECOY_TRIES; tries++) {
      const corner = findFreeCorner(rng, grid, marks);

      if (corner < 0) {
        continue;
      }

      const tried = copyIceGrid(grid);

      layBlock(tried, corner);
      if (countRock(tried) > limit) {
        continue;
      }

      const search = searchStops(tried, grid.entry);

      if (rateWay(tried, search, list.directions.length) !== list.directions.length * 4 - 1) {
        continue;
      }

      // Stops that line up with the exit tempt the most; any new stop adds a little
      const score =
        countTempting(tried, search, onWay, list.directions.length) * 8 + search.order.length;

      if (score > bestScore) {
        best = tried;
        bestScore = score;
      }
    }
    if (best != null) {
      grid.rock.set(best.rock);
      grid.ice.set(best.ice);
    }
  }
}

/**
 * Give every trap a way out by laying more blocks, one at a time: the
 * block that leaves the fewest traps wins, and none may touch the list's
 * trail or lengthen or shorten the way. Answers whether no trap is left
 */
export function mendIceTraps(
  rng: AleaRNG,
  grid: IceGrid,
  marks: Uint8Array,
  slides: number,
): boolean {
  const limit = Math.floor(grid.w * grid.h * ROCK_SHARE);

  for (let round = 0; round < MEND_ROUNDS; round++) {
    const traps = findIceTraps(grid);

    if (traps.length === 0) {
      return true;
    }

    // Cells a trap's slides cross are where a rock gives it a new stop
    const near = new Set<number>();

    for (const trap of traps) {
      for (const direction of DIRECTIONS) {
        for (
          let cell = stepGrid(grid, trap, direction);
          cell >= 0 && grid.rock[cell] === 0;
          cell = stepGrid(grid, cell, direction)
        ) {
          near.add(cell);
        }
      }
    }

    const cells = [...near];
    let best: IceGrid | null = null;
    let bestTraps = traps.length;

    shuffle(rng, cells);
    for (const cell of cells.slice(0, MEND_TRIES)) {
      const corners = findCorners(grid, marks, cell);

      if (corners.length === 0) {
        continue;
      }

      const tried = copyIceGrid(grid);

      layBlock(tried, corners[rollBelow(rng, corners.length)]);
      if (
        countRock(tried) > limit ||
        rateWay(tried, searchStops(tried, grid.entry), slides) !== slides * 4 - 1
      ) {
        continue;
      }

      const left = findIceTraps(tried).length;

      if (left < bestTraps) {
        best = tried;
        bestTraps = left;
      }
    }
    if (best == null) {
      return false;
    }
    grid.rock.set(best.rock);
    grid.ice.set(best.ice);
  }
  return findIceTraps(grid).length === 0;
}

/** A room drawn as a list and mended, before it is laid into the floor */
export interface IceLayout {
  grid: IceGrid;
  list: Direction[];
  /** The stops of the list, the entry first and the exit last */
  stops: number[];
  /** Stops the list left with no way out before any rock was added to mend them */
  softlocks: number;
  /** Blocks laid to give them a way out */
  mends: number;
  /** Wrong stops off the way that line up with the exit */
  tempting: number;
  /** Stops reached from the entry */
  reached: number;
}

/** The fewest wrong stops that tempt a room must hold at a depth */
function getTempting(depth: number): number {
  return depth < 2 ? 1 : 2;
}

/**
 * Draw one room as a list of slides, a few decoy blocks and the blocks
 * that mend any trap; null when this draw cannot be mended or leaves a
 * shortcut
 */
export function drawIceLayout(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  depth: number,
): IceLayout | null {
  const grid = createIceGrid(w, h, entry, exit);
  const marks = new Uint8Array(w * h);
  const slides = getIceSlides(depth, rollBelow(rng, 2));

  markDoorways(grid, marks);

  const list = drawSlides(rng, grid, marks, slides);

  if (list == null) {
    return null;
  }
  for (let cell = 0; cell < marks.length; cell++) {
    marks[cell] = marks[cell] === 1 || list.trail[cell] === 1 ? 1 : 0;
  }
  if (!closeShortcuts(rng, grid, marks, slides)) {
    return null;
  }
  drawDecoys(rng, grid, marks, list, 3 + (depth >> 1));

  // The list left traps? Mend them with blocks off its trail
  const softlocks = findIceTraps(grid).length;
  const before = countRock(grid);

  if (!mendIceTraps(rng, grid, marks, slides)) {
    return null;
  }

  // No shortcut: the shortest way is the list
  const search = searchStops(grid, entry);
  const tempting = countTempting(grid, search, new Set(list.stops), slides);

  if (rateWay(grid, search, slides) !== slides * 4 - 1 || tempting < getTempting(depth)) {
    return null;
  }
  if (countRock(grid) > Math.floor(w * h * ROCK_SHARE)) {
    return null;
  }
  return {
    grid,
    list: list.directions,
    stops: list.stops,
    softlocks,
    mends: (countRock(grid) - before) / 4,
    tempting,
    reached: search.order.length,
  };
}

/** Lists are drawn until one is kept, up to `LIST_TRIES`; the layout is null, and `tries` is the cap, when none was */
export function drawIceRoom(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  depth: number,
): { layout: IceLayout | null; tries: number } {
  for (let tries = 1; tries <= LIST_TRIES; tries++) {
    const layout = drawIceLayout(rng, w, h, entry, exit, depth);

    if (layout != null) {
      return { layout, tries };
    }
  }
  return { layout: null, tries: LIST_TRIES };
}

function buildIceRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const { layout } = drawIceRoom(rng, room.w, room.h, entry, exit, depth);

  // The fallback: a room no draw could mend is left as open ice. It never traps and solves in a
  // slide or two, which is outside the depth's band, so the tests pin that it is never used
  const grid = layout?.grid ?? createIceGrid(room.w, room.h, entry, exit);

  clearRoom(room, tiles, width);
  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (grid.rock[index] === 1) {
      tiles[cell] = FloorTile.Wall;
    } else if (grid.ice[index] === 1) {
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
    extra: { list: layout?.list ?? [] },
  };
}
