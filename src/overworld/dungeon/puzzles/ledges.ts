import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import type { Floor } from '../floor';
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
 * Ledges, after the ledge mazes of Route 111 and Route 210. Pits a level
 * or two down are dug into the room. The rim of the ground above a pit
 * is a ledge: the walker hops down over it, and cannot climb back.
 * Ramps are the only way up, and every pit has one, so every cell the
 * walker reaches still leads to a doorway.
 *
 * The layout is grown from a flat room by reshaping it one rectangle at a
 * time, keeping each change that leaves the room fair and nearer the
 * brief: a shortest way at least twice the straight distance, a drop on
 * it that leads away from the exit, and a tempting drop off it into a
 * dead end that costs a walk back. Once it meets the brief, further
 * changes only take away ledges and ramps, so the room reads as a few
 * terraces. No rock is laid, so a room has no thin island for the wall
 * mend to widen.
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

/** How many layouts are grown from flat before the closest is kept */
const ROUNDS = 80;

/** How many reshapes are tried on one layout */
const STEPS = 500;

/** What scoreLedgePuzzle gives a room that meets the whole brief */
const FULL_SCORE = 3;

/** How many reshapes are tried after a layout meets the brief, to tidy it */
const TIDY_STEPS = 300;

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

const SIDES: readonly [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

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
  const [, max] = getLedgeBand(depth);
  let best: { levels: number[]; ramps: number[]; score: number } | null = null;

  // Layouts are drawn from a flat room and reshaped one patch at a time, a change kept
  // when the room is still fair and no further from the brief. Once it meets the brief the
  // reshapes go on to take away ledges and ramps, so the room reads as a few clear terraces
  for (let round = 0; round < ROUNDS && !(best != null && best.score >= FULL_SCORE); round++) {
    let levels: number[] = Array.from({ length: room.w * room.h }, () => 0);
    let ramps: number[] = [];
    let score = -1;
    let tidy = Infinity;
    let left = STEPS;

    for (let step = 0; step < left; step++) {
      const next = reshapeLedges(rng, room, width, levels, ramps, score >= FULL_SCORE);

      if (next == null) {
        continue;
      }

      const grid = deriveLedgeGrid(room, next.levels, next.ramps);
      const measure = isOpenGrid(grid, room, width) ? measureGrid(grid, room, width) : null;

      if (measure == null || measure.length > max) {
        continue;
      }

      const gained = scoreLedgePuzzle(measure);
      const cost = countLedges(grid) + 3 * next.ramps.length;

      if (gained > score || (gained === score && (score < FULL_SCORE || cost <= tidy))) {
        if (gained >= FULL_SCORE && score < FULL_SCORE) {
          left = step + TIDY_STEPS;
        }
        levels = next.levels;
        ramps = next.ramps;
        score = gained;
        tidy = cost;
      }
    }
    if (score >= 0 && (best == null || score > best.score)) {
      best = { levels, ramps, score };
    }
  }
  if (best == null) {
    return buildFlatRoom(room, tiles, width);
  }
  return layLedgeRoom(room, tiles, width, best.levels, best.ramps);
}

function countLedges(grid: LedgeGrid): number {
  let count = 0;

  for (const ledge of grid.ledge) {
    count += ledge;
  }
  return count;
}

/** What a ledge room asks of the walker, read off its shortest way through */
export interface LedgeMeasure {
  /** Moves on the shortest way from the entry to the exit */
  length: number;
  /** The entry's straight (Manhattan) distance from the exit */
  straight: number;
  /** Drops on the shortest way that land farther from the exit than they left */
  away: number;
  /** Drops off the shortest way that land nearer the exit and cost a walk back to the way on */
  deadEnds: number;
}

/** How many moves more than the cell it dropped from a dead end's landing must be from the exit */
const DEAD_END_COST = 4;

function measureApart(grid: LedgeGrid, from: number, to: number): number {
  return (
    Math.abs((from % grid.w) - (to % grid.w)) +
    Math.abs(Math.floor(from / grid.w) - Math.floor(to / grid.w))
  );
}

/** A ledge grid read straight from levels and ramps, with every face that is no ramp a ledge */
function deriveLedgeGrid(
  room: PuzzleRoom,
  levels: readonly number[],
  ramps: readonly number[],
): LedgeGrid {
  const size = room.w * room.h;
  const grid: LedgeGrid = {
    w: room.w,
    h: room.h,
    rock: new Uint8Array(size),
    level: new Int8Array(levels),
    ledge: new Uint8Array(size),
    ramp: new Uint8Array(size),
  };

  for (const ramp of ramps) {
    grid.ramp[ramp] = 1;
  }
  for (let at = 0; at < size; at++) {
    grid.ledge[at] = grid.ramp[at] === 0 && isFace(room, levels, at) ? 1 : 0;
  }
  return grid;
}

/**
 * Whether every cell a walker reaches from either doorway still leads
 * to one of them, so no drop can strand anyone
 */
function isOpenGrid(grid: LedgeGrid, room: PuzzleRoom, width: number): boolean {
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const reached = new Set<number>([entry, exit]);
  const order = [entry, exit];
  const back = new Map<number, number[]>();

  for (let head = 0; head < order.length; head++) {
    for (const direction of DIRECTIONS) {
      const to = moveLedges(grid, order[head], direction);

      if (to === order[head]) {
        continue;
      }

      const before = back.get(to) ?? [];

      before.push(order[head]);
      back.set(to, before);
      if (!reached.has(to)) {
        reached.add(to);
        order.push(to);
      }
    }
  }

  const leads = new Set<number>([entry, exit]);
  const queue = [entry, exit];

  for (let head = 0; head < queue.length; head++) {
    for (const before of back.get(queue[head]) ?? []) {
      if (!leads.has(before)) {
        leads.add(before);
        queue.push(before);
      }
    }
  }
  return leads.size === reached.size;
}

/**
 * The shortest way through a ledge room measured against what the
 * mainline ledge mazes ask: how long it is next to the straight
 * distance, how many drops on it lead away from the exit, and how many
 * tempting drops off it lead into a dead end. Null when the room does
 * not solve
 */
function measureGrid(grid: LedgeGrid, room: PuzzleRoom, width: number): LedgeMeasure | null {
  const exit = getRoomIndex(room, width, room.exit);
  const start = getRoomIndex(room, width, room.entry);
  const size = grid.w * grid.h;

  // Every cell reached from the start, by distance, with the cells one move on from each
  const from = new Int32Array(size).fill(-1);
  const parent = new Int32Array(size).fill(-1);
  const order: number[] = [start];
  const moves = new Map<number, number[]>();

  from[start] = 0;
  for (let head = 0; head < order.length; head++) {
    const cell = order[head];
    const next: number[] = [];

    for (const direction of DIRECTIONS) {
      const to = moveLedges(grid, cell, direction);

      if (to === cell) {
        continue;
      }
      next.push(to);
      if (from[to] < 0) {
        from[to] = from[cell] + 1;
        parent[to] = cell;
        order.push(to);
      }
    }
    moves.set(cell, next);
  }
  if (from[exit] < 0) {
    return null;
  }

  // Each reached cell's distance to the exit, over the moves reversed
  const back = new Map<number, number[]>();

  for (const cell of order) {
    for (const to of moves.get(cell) ?? []) {
      const before = back.get(to) ?? [];

      before.push(cell);
      back.set(to, before);
    }
  }

  const toExit = new Int32Array(size).fill(-1);
  const queue = [exit];

  toExit[exit] = 0;
  for (let head = 0; head < queue.length; head++) {
    for (const before of back.get(queue[head]) ?? []) {
      if (toExit[before] < 0) {
        toExit[before] = toExit[queue[head]] + 1;
        queue.push(before);
      }
    }
  }

  // The shortest way, cell by cell
  const route: number[] = [];

  for (let cell = exit; cell >= 0; cell = parent[cell]) {
    route.push(cell);
  }
  route.reverse();

  const way = new Set(route);
  let away = 0;
  let deadEnds = 0;

  // A drop is a move of two cells in one line
  for (let at = 1; at < route.length; at++) {
    if (
      measureApart(grid, route[at], route[at - 1]) >= 2 &&
      measureApart(grid, route[at], exit) > measureApart(grid, route[at - 1], exit)
    ) {
      away++;
    }
  }
  for (const cell of route) {
    for (const to of moves.get(cell) ?? []) {
      if (
        measureApart(grid, cell, to) >= 2 &&
        !way.has(to) &&
        measureApart(grid, to, exit) < measureApart(grid, cell, exit) &&
        toExit[to] >= toExit[cell] + DEAD_END_COST
      ) {
        deadEnds++;
      }
    }
  }
  return { length: from[exit], straight: measureApart(grid, start, exit), away, deadEnds };
}

/**
 * A built ledge room measured: the shortest way through against the
 * straight distance, the drops on it that lead away from the exit, and
 * the tempting drops off it that lead into a dead end. Null when it
 * does not solve
 */
export function measureLedgeRoom(built: BuiltRoom): LedgeMeasure | null {
  return measureGrid(getLedgeGrid(built), built.room, built.width);
}

/** Whether a measured ledge room is the puzzle the brief asks for */
export function isLedgePuzzle(measure: LedgeMeasure): boolean {
  return measure.length >= 2 * measure.straight && measure.away >= 1 && measure.deadEnds >= 1;
}

/** How much of the brief a room meets: up to 1 each for the length, an away drop and a dead end, and a little for more length */
function scoreLedgePuzzle(measure: LedgeMeasure): number {
  const ratio = measure.length / (2 * measure.straight);

  return (
    Math.min(ratio, 1) +
    Math.min(measure.away, 1) +
    Math.min(measure.deadEnds, 1) +
    (ratio < 1 ? 0 : 0)
  );
}

/**
 * A change to a layout: a rectangle dug into a pit, raised to ground or
 * dug deeper, or a ramp moved, then every pit given a climb out. Null
 * when the change leaves a pit with nowhere to set one
 */
function reshapeLedges(
  rng: AleaRNG,
  room: PuzzleRoom,
  width: number,
  levels: readonly number[],
  ramps: readonly number[],
  tidy: boolean,
): { levels: number[]; ramps: number[] } | null {
  const next = [...levels];
  let kept = [...ramps];
  const size = room.w * room.h;

  if (rollBelow(rng, 4) === 0 && kept.length > 0) {
    // A ramp is taken out, and the pit it served gets another below
    kept.splice(rollBelow(rng, kept.length), 1);
  } else {
    const w = 1 + rollBelow(rng, 4);
    const h = 1 + rollBelow(rng, 3);
    const flip = rollBelow(rng, 2) === 0;
    const x = rollBelow(rng, room.w - (flip ? h : w) + 1);
    const y = rollBelow(rng, room.h - (flip ? w : h) + 1);
    const level = tidy ? [0, 0, -1][rollBelow(rng, 3)] : [-1, -1, 0, -2][rollBelow(rng, 4)];

    for (let cy = y; cy < y + (flip ? w : h); cy++) {
      for (let cx = x; cx < x + (flip ? h : w); cx++) {
        const at = cy * room.w + cx;

        // Lowered cells stay two cells from each doorway, so the doorway itself is level ground
        if (isNearDoor(room, width, cx, cy) && level < 0) {
          continue;
        }
        // A deeper pit digs only into a pit
        if (level >= 0 || next[at] > level) {
          next[at] = level;
        }
      }
    }
  }

  // Ramps still on a face with ground one side and a pit the other
  const still: number[] = [];

  for (const ramp of kept) {
    if (isFace(room, next, ramp) && hasRampSides(room, next, ramp)) {
      still.push(ramp);
    }
  }
  kept = still;

  // Each pit needs a climb out, taken from the faces that rim it
  const seen = new Uint8Array(size);

  for (let first = 0; first < size; first++) {
    if (seen[first] === 1 || next[first] >= 0) {
      continue;
    }

    const pit = [first];
    const rims: number[] = [];
    let served = false;

    seen[first] = 1;
    for (let head = 0; head < pit.length; head++) {
      const x = pit[head] % room.w;
      const y = Math.floor(pit[head] / room.w);

      for (const [dx, dy] of SIDES) {
        const nx = x + dx;
        const ny = y + dy;

        if (nx < 0 || ny < 0 || nx >= room.w || ny >= room.h) {
          continue;
        }

        const near = ny * room.w + nx;

        if (next[near] === next[first] && seen[near] === 0) {
          seen[near] = 1;
          pit.push(near);
        } else if (
          next[near] === next[first] + 1 &&
          isFace(room, next, near) &&
          hasRampSides(room, next, near)
        ) {
          served ||= kept.includes(near);
          rims.push(near);
        }
      }
    }
    if (!served) {
      if (rims.length === 0) {
        return null;
      }
      kept.push(rims[rollBelow(rng, rims.length)]);
    }
  }
  return { levels: next, ramps: kept };
}

/** Whether a room position is within two cells of a doorway */
function isNearDoor(room: PuzzleRoom, width: number, x: number, y: number): boolean {
  for (const door of [room.entry, room.exit]) {
    const dx = (door % width) - room.x;
    const dy = Math.floor(door / width) - room.y;

    if (Math.max(Math.abs(x - dx), Math.abs(y - dy)) < 2) {
      return true;
    }
  }
  return false;
}

/** A layout laid into the floor: levels and ramps kept on the room, every other face a ledge */
function layLedgeRoom(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  levels: number[],
  ramps: number[],
): BuiltRoom {
  clearRoom(room, tiles, width);

  const cells: number[] = [];

  for (const ramp of ramps) {
    cells.push(getRoomCell(room, width, ramp));
  }
  for (let at = 0; at < room.w * room.h; at++) {
    const cell = getRoomCell(room, width, at);

    if (!cells.includes(cell) && isFace(room, levels, at)) {
      tiles[cell] = FloorTile.Ledge;
    }
  }
  return {
    theme: PuzzleTheme.Ledges,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: { levels, ramps: cells } satisfies LedgeRoom,
  };
}

/** Whether a face has ground at its own level on one side and the next level down opposite */
function hasRampSides(room: PuzzleRoom, levels: readonly number[], at: number): boolean {
  const x = at % room.w;
  const y = Math.floor(at / room.w);

  for (const [dx, dy] of SIDES) {
    const ax = x + dx;
    const ay = y + dy;
    const bx = x - dx;
    const by = y - dy;

    if (
      ax < 0 ||
      ay < 0 ||
      ax >= room.w ||
      ay >= room.h ||
      bx < 0 ||
      by < 0 ||
      bx >= room.w ||
      by >= room.h
    ) {
      continue;
    }
    if (levels[ay * room.w + ax] === levels[at] && levels[by * room.w + bx] === levels[at] - 1) {
      return true;
    }
  }
  return false;
}

/** Whether a room cell stands higher than any cell round it, diagonals counted */
function isFace(room: PuzzleRoom, levels: readonly number[], at: number): boolean {
  const x = at % room.w;
  const y = Math.floor(at / room.w);

  for (const [dx, dy] of AROUND) {
    const nx = x + dx;
    const ny = y + dy;

    if (nx < 0 || ny < 0 || nx >= room.w || ny >= room.h) {
      continue;
    }
    if (levels[ny * room.w + nx] < levels[at]) {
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
