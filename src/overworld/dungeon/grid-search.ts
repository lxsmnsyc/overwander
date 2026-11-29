import type AleaRNG from '../../core/alea';
import { type Direction, FloorTile, isTile } from '../../data/overworld/dungeon-floors';
import type { BuiltRoom, PuzzleRoom } from './puzzles/index';

/**
 * The search the puzzle themes share, and the room arithmetic they all
 * need. It sits beside `puzzles/` rather than in it, because every file
 * in that folder is loaded as a theme.
 *
 * A theme names each state of its room by a number (the walker's cell
 * inside the room and its own pieces, packed), and hands over a `next`
 * that is its own `step` read through that numbering. The search walks
 * every state it reaches, breadth first, and gives up past a cap, so a
 * room whose states run away is thrown out rather than checked slowly.
 */

/** How many states a room may have before its layout is thrown away */
export const SEARCH_CAP = 60_000;

export interface GridSearch {
  /** Moves on the shortest way from the start to a goal state, or null when none is reached */
  length: number | null;
  /**
   * That way, as each move's place in its state's `expand` answer (the
   * direction, for a search by steps). Empty when the whole space was walked
   */
  path: number[];
  /** States reached */
  states: number;
  /**
   * Whether every state reached can still get to a way out (a goal, or
   * a state `isOut` names, such as standing on a doorway), so a walker
   * never stands where neither door can be reached again
   */
  open: boolean;
}

export interface GridSearchRules {
  start: number;
  /**
   * The states one move from `state` reaches. A theme that searches by
   * steps answers its four; one that searches by pushes answers a state
   * for each push the walker can reach
   */
  expand: (state: number) => Iterable<number>;
  isGoal: (state: number) => boolean;
  /** States a walker may leave from besides the goal, for the `open` check */
  isOut?: (state: number) => boolean;
  cap?: number;
  /** Walk every state, for the `open` check, rather than stopping at the first goal */
  whole?: boolean;
}

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

/** The direction a quarter turn count away from `direction`, clockwise, wrapping round */
export function turnDirection(direction: number, quarters: number): Direction {
  return DIRECTIONS[(((direction + quarters) % 4) + 4) % 4];
}

/** A search's path read as directions, for a theme that searches by steps */
export function readDirections(path: readonly number[]): Direction[] {
  const directions: Direction[] = [];

  for (const move of path) {
    directions.push(turnDirection(move, 0));
  }
  return directions;
}

/** Whether a value is an object carrying every one of `keys`, for reading a room's `extra` */
export function hasKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== 'object' || value == null) {
    return false;
  }
  for (const key of keys) {
    if (!(key in value)) {
      return false;
    }
  }
  return true;
}

/** The four states a walker's step reaches, for a theme that searches by steps */
export function expandSteps(
  state: number,
  next: (state: number, direction: Direction) => number,
): number[] {
  return [next(state, 0), next(state, 1), next(state, 2), next(state, 3)];
}

/**
 * A breadth-first search over a room's numbered states. Answers null
 * when the states pass the cap, which a theme treats as a layout to
 * throw away.
 */
export function searchGrid(rules: GridSearchRules): GridSearch | null {
  const cap = rules.cap ?? SEARCH_CAP;
  const whole = rules.whole === true;
  const index = new Map<number, number>([[rules.start, 0]]);
  const states: number[] = [rules.start];
  const depth: number[] = [0];
  // How each state was first reached: the state before it and the move's place in its answer
  const parent: number[] = [-1];
  const via: number[] = [0];
  // Each state's successors by index, and how many it has, kept only when the whole space is walked
  const after: number[] = [];
  const counts: number[] = [];
  let length: number | null = null;

  for (let at = 0; at < states.length; at++) {
    const state = states[at];

    // The first goal taken off the queue is a shortest one
    if (length == null && rules.isGoal(state)) {
      length = depth[at];
      if (!whole) {
        const path: number[] = [];

        for (let back = at; parent[back] >= 0; back = parent[back]) {
          path.push(via[back]);
        }
        return { length, path: path.reverse(), states: states.length, open: true };
      }
    }
    let moves = 0;

    for (const next of rules.expand(state)) {
      let found = index.get(next);

      if (found == null) {
        found = states.length;
        if (found >= cap) {
          return null;
        }
        index.set(next, found);
        states.push(next);
        depth.push(depth[at] + 1);
        parent.push(at);
        via.push(moves);
      }
      if (whole) {
        after.push(found);
      }
      moves++;
    }
    if (whole) {
      counts.push(moves);
    }
  }
  if (!whole) {
    return { length, path: [], states: states.length, open: true };
  }

  // Walk the moves backwards from every way out: a state never reached that way is a trap
  const before: number[][] = [];

  for (let at = 0; at < states.length; at++) {
    before.push([]);
  }
  let edge = 0;

  for (let at = 0; at < states.length; at++) {
    for (let move = 0; move < counts[at]; move++) {
      before[after[edge]].push(at);
      edge++;
    }
  }

  const freed = new Uint8Array(states.length);
  const queue: number[] = [];

  for (const [at, state] of states.entries()) {
    if (rules.isGoal(state) || rules.isOut?.(state) === true) {
      freed[at] = 1;
      queue.push(at);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    for (const from of before[queue[head]]) {
      if (freed[from] === 0) {
        freed[from] = 1;
        queue.push(from);
      }
    }
  }
  return { length, path: [], states: states.length, open: queue.length === states.length };
}

/**
 * The same room entered by its exit doorway, as the walk does when the
 * walker comes back from the far side: the room is built afresh, with
 * the walker on the exit
 */
export function enterByExit(built: BuiltRoom): BuiltRoom {
  return { ...built, start: { player: built.room.exit, extra: built.start.extra } };
}

/** A room cell's index counted inside the room, row by row, or -1 for a cell outside it */
export function getRoomIndex(room: PuzzleRoom, width: number, cell: number): number {
  const x = (cell % width) - room.x;
  const y = Math.floor(cell / width) - room.y;

  if (x < 0 || y < 0 || x >= room.w || y >= room.h) {
    return -1;
  }
  return y * room.w + x;
}

/** The floor cell of a room index */
export function getRoomCell(room: PuzzleRoom, width: number, index: number): number {
  return (room.y + Math.floor(index / room.w)) * width + room.x + (index % room.w);
}

const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];

/** The cell one step from `cell` inside the room, or -1 past its rim */
export function stepInRoom(
  room: PuzzleRoom,
  width: number,
  cell: number,
  direction: Direction,
): number {
  const x = (cell % width) + STEP_X[direction];
  const y = Math.floor(cell / width) + STEP_Y[direction];

  if (x < room.x || y < room.y || x >= room.x + room.w || y >= room.y + room.h) {
    return -1;
  }
  return y * width + x;
}

/** Whether a room cell is open ground for the walker: inside the room and not rock */
export function isRoomFloor(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  cell: number,
): boolean {
  return getRoomIndex(room, width, cell) >= 0 && !isTile(tiles, cell, FloorTile.Wall);
}

/** Lay the room's rectangle as open floor, which every theme starts from */
export function clearRoom(room: PuzzleRoom, tiles: Uint8Array, width: number): void {
  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
}

/**
 * The room's rim cells beside a doorway, and the doorways themselves:
 * nothing a theme places may stand there, so the way in is never shut
 */
export function findDoorwayGuard(room: PuzzleRoom, width: number): Set<number> {
  const kept = new Set<number>();

  for (const door of [room.entry, room.exit]) {
    const x = door % width;
    const y = Math.floor(door / width);

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cell = (y + dy) * width + x + dx;

        if (getRoomIndex(room, width, cell) >= 0) {
          kept.add(cell);
        }
      }
    }
  }
  return kept;
}

/**
 * Lay a 2x2 block of rock with its top left at a room position, when
 * all four cells are open floor inside the room and none is kept.
 * Answers whether it was laid. Rock in 2x2 blocks keeps the floor's
 * paired-wall rule
 */
export function placeRockBlock(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  x: number,
  y: number,
  kept: ReadonlySet<number>,
): boolean {
  if (x < room.x || y < room.y || x + 1 >= room.x + room.w || y + 1 >= room.y + room.h) {
    return false;
  }

  const cells = [y * width + x, y * width + x + 1, (y + 1) * width + x, (y + 1) * width + x + 1];

  for (const cell of cells) {
    if (kept.has(cell) || !isTile(tiles, cell, FloorTile.Floor)) {
      return false;
    }
  }
  for (const cell of cells) {
    tiles[cell] = FloorTile.Wall;
  }
  return true;
}

/** Scatter up to `count` blocks of rock at random places in the room */
export function scatterRock(
  rng: AleaRNG,
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  count: number,
  kept: ReadonlySet<number>,
): void {
  let laid = 0;

  for (let tries = 0; tries < count * 6 && laid < count; tries++) {
    const x = room.x + Math.floor(rng.random() * (room.w - 1));
    const y = room.y + Math.floor(rng.random() * (room.h - 1));

    if (placeRockBlock(room, tiles, width, x, y, kept)) {
      laid++;
    }
  }
}

/** Copy a room's rectangle of tiles, to try a layout and put it back */
export function saveRoom(room: PuzzleRoom, tiles: Uint8Array, width: number): Uint8Array {
  const saved = new Uint8Array(room.w * room.h);

  for (let y = 0; y < room.h; y++) {
    const from = (room.y + y) * width + room.x;

    saved.set(tiles.subarray(from, from + room.w), y * room.w);
  }
  return saved;
}

/** Lay a copy taken by `saveRoom` back into the floor */
export function restoreRoom(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  saved: Uint8Array,
): void {
  for (let y = 0; y < room.h; y++) {
    tiles.set(saved.subarray(y * room.w, (y + 1) * room.w), (room.y + y) * width + room.x);
  }
}

/** A whole number from 0 up to `count`, not including it */
export function rollBelow(rng: AleaRNG, count: number): number {
  return Math.floor(rng.random() * count);
}

/** The room's open cells beside `cell`, in the four directions, with the way to each */
export function findRoomNeighbours(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  cell: number,
): [cell: number, direction: Direction][] {
  const found: [number, Direction][] = [];

  for (const direction of DIRECTIONS) {
    const next = stepInRoom(room, width, cell, direction);

    if (next >= 0 && !isTile(tiles, next, FloorTile.Wall)) {
      found.push([next, direction]);
    }
  }
  return found;
}

/** Where a step that moved the walker more than one cell left them, for the walk's facing and a follower */
export interface Arrival {
  facing: Direction;
  /** The cell a following partner steps to */
  behind: number;
}

/** The arrival a theme keeps on a state's `extra` after a teleport or a carry, or null */
export function readArrival(extra: unknown): Arrival | null {
  if (!hasKeys(extra, ['arrival'])) {
    return null;
  }

  const { arrival } = extra;

  if (hasKeys(arrival, ['facing', 'behind']) && typeof arrival.behind === 'number') {
    return { facing: turnDirection(Number(arrival.facing), 0), behind: arrival.behind };
  }
  return null;
}

export interface RegretSearch {
  /** The shortest way to a goal from the start, or null when none is reached */
  length: number | null;
  /**
   * The most steps one move adds to the way still to go, over every state
   * that can still reach a goal: the cost of the worst wrong choice. A
   * plain step changes the way to go by 1 at most, so a pad that leads
   * back or a lane that carries away shows as more
   */
  regret: number;
  states: number;
}

/**
 * Every state the start reaches, walked breadth first to a cap, then the
 * way still to go from each one. Answers null past the cap
 */
export function searchRegret(
  rules: Pick<GridSearchRules, 'start' | 'expand' | 'isGoal' | 'cap'>,
): RegretSearch | null {
  const cap = rules.cap ?? SEARCH_CAP;
  const index = new Map<number, number>([[rules.start, 0]]);
  const states: number[] = [rules.start];
  const edges: [from: number, to: number][] = [];

  for (let at = 0; at < states.length; at++) {
    for (const next of rules.expand(states[at])) {
      let found = index.get(next);

      if (found == null) {
        found = states.length;
        if (found >= cap) {
          return null;
        }
        index.set(next, found);
        states.push(next);
      }
      edges.push([at, found]);
    }
  }

  // The way to go from each state, by walking the moves backwards from every goal
  const before: number[][] = [];
  const togo = new Int32Array(states.length).fill(-1);
  const queue: number[] = [];

  for (const [at, state] of states.entries()) {
    before.push([]);
    if (rules.isGoal(state)) {
      togo[at] = 0;
      queue.push(at);
    }
  }
  for (const [from, to] of edges) {
    before[to].push(from);
  }
  for (let head = 0; head < queue.length; head++) {
    for (const from of before[queue[head]]) {
      if (togo[from] < 0) {
        togo[from] = togo[queue[head]] + 1;
        queue.push(from);
      }
    }
  }

  let regret = 0;

  for (const [from, to] of edges) {
    if (togo[from] >= 0 && togo[to] >= 0) {
      regret = Math.max(regret, togo[to] - togo[from]);
    }
  }
  return { length: togo[0] >= 0 ? togo[0] : null, regret, states: states.length };
}

/**
 * Lay a wall of 2x2 rock cut across part of the room: a band 2 cells
 * thick and `length` long, anchored on a rim of the room so it can
 * close off a corner or a side. Answers whether it was laid (every cell
 * open floor and none kept)
 */
export function layWallBand(
  rng: AleaRNG,
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  kept: ReadonlySet<number>,
): boolean {
  const across = rng.random() < 0.5;
  // The band's size: thickness 2, and a length that runs most of the way across
  const long = across ? room.w : room.h;
  const length = 3 + rollBelow(rng, long - 2);
  const w = across ? length : 2;
  const h = across ? 2 : length;
  const reach = (span: number, size: number): number => rollBelow(rng, span - size + 1);
  // Anchored on the near or far rim along its length, free across it
  let x = room.x + reach(room.w, w);
  let y = room.y + reach(room.h, h);

  if (across) {
    x = rng.random() < 0.5 ? room.x : room.x + room.w - w;
  } else {
    y = rng.random() < 0.5 ? room.y : room.y + room.h - h;
  }

  const cells: number[] = [];

  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const cell = row * width + col;

      if (kept.has(cell) || !isTile(tiles, cell, FloorTile.Floor)) {
        return false;
      }
      cells.push(cell);
    }
  }
  for (const cell of cells) {
    tiles[cell] = FloorTile.Wall;
  }
  return true;
}

/** Whether open cells of the room join one cell to another, walking the four directions */
export function isRoomJoined(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  from: number,
  to: number,
): boolean {
  const seen = new Set<number>([from]);
  const queue = [from];

  for (let head = 0; head < queue.length; head++) {
    if (queue[head] === to) {
      return true;
    }
    for (const [next] of findRoomNeighbours(room, tiles, width, queue[head])) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}
