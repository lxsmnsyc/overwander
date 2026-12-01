import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
import {
  type Arrival,
  clearRoom,
  expandSteps,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  readDirections,
  rollBelow,
  searchGrid,
  searchRegret,
  turnDirection,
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
 * Conveyors and stops, after the Rocket Hideout's spin tiles. The room is
 * a field of arrows, as an ice room is a field of ice. A step onto an
 * arrow throws the walker: they are carried cell by cell the way each
 * arrow points (the next arrow takes hold and sends them its own way)
 * until the next cell is rock or the rim, or they enter a stop tile or a
 * doorway, which end the ride. The walker cannot steer during a ride.
 * Only stops and doorways are footing: a step onto one is one cell, so a
 * walker can only step between stops that touch.
 *
 * Some rooms also hold spinners. A spinner turns a quarter turn
 * clockwise each time the walker lands on it, then sends them on in its
 * new direction as an arrow does, so the same spinner leads somewhere
 * else on the next visit. The turns are the room's state, kept on
 * `PuzzleState.extra.turns` as two bits for each spinner.
 *
 * The room is drawn as ice is: the solution first, as a list of rides
 * from the entry to the exit. Each ride is a throw from a stop onto an
 * arrow, 1 to 3 legs of arrows along its way (a bend is an arrow with
 * the new direction), and a stop where it lands. Cells of one ride are
 * never another's. Every other cell is then a stop or an arrow with a
 * random way, each loop of arrows with no stop is broken by a stop, and
 * the search over the walker's cell and every spinner's turn confirms the
 * list is the one shortest way. A shortcut or a second way is closed by
 * changing a loose cell (an arrow's way, an arrow into a stop, a stop
 * into an arrow); a stop from which no doorway can be reached again, from
 * either doorway, is mended the same way, and a room that cannot be
 * mended is drawn again.
 */

/** How many lists are drawn before the room is left plain */
const LIST_TRIES = 900;

/** The most steps one throw must be able to add to the way still to go, for a layout to keep */
export const CONVEYORS_REGRET = 3;

/** How many times a ride is drawn again when it does not fit */
const RIDE_TRIES = 10;

/** How many rounds, and loose cells a round, close the shortcuts and mend the traps of a list */
const EDIT_ROUNDS = 14;
const EDIT_TRIES = 40;

/**
 * The most cells of footing one island may hold: stops a walker reaches by single steps alone.
 * The field's scattered stops keep islands small by themselves; the check is the guard that no
 * walk of single steps replaces the rides
 */
export const ISLAND_MAX = 12;

/** The share of the loose cells that start as a stop tile */
const STOP_SHARE = 0.07;

/** The longest leg of a ride, in cells past its arrow */
const LEG_MAX = 10;

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

/**
 * What a theme of this carry is made of. Conveyors and currents are the
 * same puzzle in two skins: the grid, the ride, the searches and the
 * drawing are shared, and a style says which tiles and which `extra` key
 * hold the lanes, how many legs a ride bends through and how many stops
 * the field holds
 */
export interface ConveyorStyle {
  theme: PuzzleTheme;
  /** The tile of a lane cell, whose way is kept on `extra[key]` */
  lane: FloorTile;
  stop: FloorTile;
  key: string;
  /** How many legs the next ride bends through */
  rollLegs: (rng: AleaRNG, depth: number) => number;
  /** The longest leg of a ride, in cells past its first lane cell */
  legMax: number;
  /** The share of the loose cells that start as a stop tile */
  stopShare: number;
  /** Whether rooms may hold spinners */
  spins: boolean;
  /** The most a random walk of twice the list's moves may reach the exit, as a share of walks; 1 asks nothing */
  wanderMax: number;
}

export const CONVEYORS_STYLE: ConveyorStyle = {
  get theme() {
    return PuzzleTheme.Conveyors;
  },
  lane: FloorTile.Arrow,
  stop: FloorTile.Stop,
  key: 'arrows',
  rollLegs: (rng, depth) => (depth >= 2 ? 2 : 1) + rollBelow(rng, 2),
  legMax: LEG_MAX,
  stopShare: STOP_SHARE,
  spins: true,
  wanderMax: 1,
};

/** Currents: streams of water that wind through 2 to 4 legs, with sandbars between them */
export const CURRENTS_STYLE: ConveyorStyle = {
  get theme() {
    return PuzzleTheme.Currents;
  },
  lane: FloorTile.Current,
  stop: FloorTile.Sandbar,
  key: 'currents',
  rollLegs: (rng) => 2 + rollBelow(rng, 3),
  legMax: 12,
  stopShare: 0.06,
  spins: false,
  wanderMax: 0.2,
};

/** The style a theme of this carry is drawn in */
export function getConveyorStyle(theme: PuzzleTheme): ConveyorStyle {
  return theme === PuzzleTheme.Currents ? CURRENTS_STYLE : CONVEYORS_STYLE;
}

/** What a cell of a conveyor grid is */
export const ROCK = 0;
export const OPEN = 1;
export const STOP = 2;
export const ARROW = 3;
export const SPIN = 4;

export default function createConveyorsPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Conveyors,
    build: (rng, room, depth, tiles, width) => buildConveyorRoom(rng, room, depth, tiles, width),
    solve: solveConveyorRoom,
    band: getConveyorBand,
    step: stepConveyorRoom,
    tiles: [FloorTile.Arrow, FloorTile.Spinner, FloorTile.Stop],
    size: [15, 20, 15, 20],
  };
}

/** How many rides the drawn list holds at a depth: a deeper room asks for more */
export function getConveyorRides(depth: number, extra: number): number {
  return 3 + (depth >> 1) + extra;
}

/** The shortest solution a room may have at a depth, in moves: the rides, up to two fewer for a room that was hard to draw */
export function getConveyorBand(depth: number): [number, number] {
  return [Math.max(3, getConveyorRides(depth, 0) - 2), getConveyorRides(depth, 1)];
}

/** A room read once into room-index arrays */
export interface ConveyorGrid {
  w: number;
  h: number;
  /** Room index of the entry and exit doorways */
  entry: number;
  exit: number;
  /** What each cell is: rock, open floor, a stop, an arrow or a spinner */
  kind: Uint8Array;
  /** The way an arrow points, or the way a spinner points before it is stepped on */
  way: Uint8Array;
  /** Each spinner's place in the turn code, -1 for a cell that is not one */
  slot: Int8Array;
  /** Room indexes of the spinners, in slot order */
  spinners: number[];
  /** 4 to the power of the spinner count: the turn codes a room can hold */
  codes: number;
}

export function createConveyorGrid(
  w: number,
  h: number,
  entry: number,
  exit: number,
): ConveyorGrid {
  return {
    w,
    h,
    entry,
    exit,
    kind: new Uint8Array(w * h).fill(OPEN),
    way: new Uint8Array(w * h),
    slot: new Int8Array(w * h).fill(-1),
    spinners: [],
    codes: 1,
  };
}

function addSpinner(grid: ConveyorGrid, index: number, facing: Direction): void {
  grid.kind[index] = SPIN;
  grid.way[index] = facing;
  grid.slot[index] = grid.spinners.length;
  grid.spinners.push(index);
  grid.codes *= 4;
}

const GRIDS = new WeakMap<BuiltRoom, ConveyorGrid>();

/** The built room read into a grid, cached per room */
export function readConveyorGrid(built: BuiltRoom): ConveyorGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const grid = createConveyorGrid(
    room.w,
    room.h,
    getRoomIndex(room, width, room.entry),
    getRoomIndex(room, width, room.exit),
  );

  // Lanes and spinners carry their way on the room's extra
  const style = getConveyorStyle(built.theme);
  const ways = new Map<number, number>();
  const facings = new Map<number, number>();
  const order: number[] = [];

  const lanes = hasKeys(built.extra, [style.key]) ? built.extra[style.key] : null;

  if (Array.isArray(lanes)) {
    for (let at = 0; at + 1 < lanes.length; at += 2) {
      ways.set(Number(lanes[at]), Number(lanes[at + 1]));
    }
  }
  if (hasKeys(built.extra, ['spinners']) && Array.isArray(built.extra.spinners)) {
    for (let at = 0; at + 1 < built.extra.spinners.length; at += 2) {
      facings.set(Number(built.extra.spinners[at]), Number(built.extra.spinners[at + 1]));
      order.push(Number(built.extra.spinners[at]));
    }
  }
  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.Wall)) {
      grid.kind[index] = ROCK;
    } else if (isTile(tiles, cell, style.stop)) {
      grid.kind[index] = STOP;
    } else if (isTile(tiles, cell, style.lane)) {
      grid.kind[index] = ARROW;
      grid.way[index] = turnDirection(ways.get(cell) ?? 0, 0);
    }
  }
  for (const cell of order) {
    addSpinner(grid, getRoomIndex(room, width, cell), turnDirection(facings.get(cell) ?? 0, 0));
  }
  GRIDS.set(built, grid);
  return grid;
}

/** The way the arrow on a floor cell points, or null for a cell that is not an arrow */
export function readLaneDirection(built: BuiltRoom, cell: number): Direction | null {
  const grid = readConveyorGrid(built);
  const index = getRoomIndex(built.room, built.width, cell);

  return index >= 0 && grid.kind[index] === ARROW ? turnDirection(grid.way[index], 0) : null;
}

/** Whether a room holds any spinner */
export function hasSpinners(built: BuiltRoom): boolean {
  return readConveyorGrid(built).spinners.length > 0;
}

/** The turn code a walker's state holds: two bits for each spinner, 0 when none is turned */
export function readSpinnerTurns(state: PuzzleState | null): number {
  if (state != null && hasKeys(state.extra, ['turns']) && typeof state.extra.turns === 'number') {
    return state.extra.turns;
  }
  return 0;
}

/** The way the spinner on a floor cell points with `turns` held, or null for a cell that is not a spinner */
export function readSpinnerFacing(built: BuiltRoom, cell: number, turns: number): Direction | null {
  const grid = readConveyorGrid(built);
  const index = getRoomIndex(built.room, built.width, cell);

  if (index < 0 || grid.slot[index] < 0) {
    return null;
  }
  return turnDirection(grid.way[index], (turns >> (2 * grid.slot[index])) & 3);
}

/** The room index one step on, or -1 past the rim */
function moveGrid(w: number, h: number, index: number, direction: Direction): number {
  const x = index % w;

  if (direction === 0) {
    return index >= w ? index - w : -1;
  }
  if (direction === 2) {
    return index + w < w * h ? index + w : -1;
  }
  if (direction === 1) {
    return x + 1 < w ? index + 1 : -1;
  }
  return x > 0 ? index - 1 : -1;
}

/** What one move does: where it ends, the cell before that when it was a ride, and the turns after it */
interface Ride {
  end: number;
  /** The cell before `end`, or -1 when the move was one cell or did not move */
  behind: number;
  turns: number;
  /** Whether the ride never ended and was cut off */
  looped: boolean;
}

/**
 * Where a move ends, the rule every search and `step` share. Against
 * rock or the rim the walker stays. A step onto plain floor or a stop is
 * one cell. A step onto an arrow or spinner is a ride: carried the way
 * the cell points over floor, taken up by each arrow on the way (a
 * spinner turns first), until the next cell is rock or the rim, or a
 * stop or doorway is entered. A ride that never ends, which the rooms
 * drawn never hold, stops where it has run `w * h * 2` cells
 */
function rideGrid(
  grid: ConveyorGrid,
  from: number,
  direction: Direction,
  turns: number,
  trail: number[] | null = null,
): Ride {
  const first = moveGrid(grid.w, grid.h, from, direction);

  if (first < 0 || grid.kind[first] === ROCK) {
    return { end: from, behind: -1, turns, looped: false };
  }

  let at = first;
  let way: Direction = direction;

  trail?.push(first);
  let held = turns;
  let behind = -1;
  let looped = true;

  for (let cells = 0; cells < grid.w * grid.h * 2; cells++) {
    const kind = grid.kind[at];

    if (kind === SPIN) {
      const slot = grid.slot[at];
      const quarter = (held >> (2 * slot)) & 3;

      held = (held & ~(3 << (2 * slot))) | (((quarter + 1) & 3) << (2 * slot));
      way = turnDirection(grid.way[at], quarter + 1);
    } else if (kind === ARROW) {
      way = turnDirection(grid.way[at], 0);
    } else if (cells > 0 && kind === OPEN && at !== grid.entry && at !== grid.exit) {
      // Bare floor is passed over by a ride
    } else {
      looped = false;
      break;
    }

    const next = moveGrid(grid.w, grid.h, at, way);

    if (next < 0 || grid.kind[next] === ROCK) {
      looped = false;
      break;
    }
    behind = at;
    at = next;
    trail?.push(at);
    if (grid.kind[at] === STOP || at === grid.entry || at === grid.exit) {
      looped = false;
      break;
    }
  }
  return { end: at, behind, turns: held, looped };
}

/** The floor cells a move from a floor cell passes through, the cell it starts on first; just that cell when the move goes nowhere */
export function readRidePath(
  built: BuiltRoom,
  from: number,
  direction: Direction,
  turns: number,
): number[] {
  const { room, width } = built;
  const trail: number[] = [];

  rideGrid(readConveyorGrid(built), getRoomIndex(room, width, from), direction, turns, trail);

  const cells = [from];

  for (const index of trail) {
    cells.push(getRoomCell(room, width, index));
  }
  return cells;
}

export function stepConveyorRoom(
  built: BuiltRoom,
  state: PuzzleState,
  direction: Direction,
): PuzzleStep {
  const { room, width } = built;
  const grid = readConveyorGrid(built);
  const before = readSpinnerTurns(state);
  const from = getRoomIndex(room, width, state.player);
  const ride = rideGrid(grid, from, direction, before);

  if (ride.end === from && ride.turns === before) {
    return { state, changed: [] };
  }

  const to = getRoomCell(room, width, ride.end);
  const held = grid.spinners.length > 0 ? { turns: ride.turns } : null;
  const changed: number[] = [];

  // The spinners this move turned look different
  for (const [slot, index] of grid.spinners.entries()) {
    if (((ride.turns ^ before) >> (2 * slot)) & 3) {
      changed.push(getRoomCell(room, width, index));
    }
  }
  if (ride.behind < 0) {
    return { state: { player: to, extra: held }, changed };
  }

  // A ride: the walker faces the way of the last cell's push and a follower takes the cell before
  const behind = getRoomCell(room, width, ride.behind);
  const dx = (to % width) - (behind % width);
  const dy = Math.floor(to / width) - Math.floor(behind / width);
  let facing: Direction = 3;

  if (dy < 0) {
    facing = 0;
  } else if (dx > 0) {
    facing = 1;
  } else if (dy > 0) {
    facing = 2;
  }
  const arrival: Arrival = { facing, behind };

  return { state: { player: to, extra: { ...held, arrival } }, changed };
}

/** The room searched by cell and turn code, numbered as the room index times the codes, plus the code */
function expandRides(grid: ConveyorGrid): (state: number) => number[] {
  return (state) =>
    expandSteps(state, (from, direction) => {
      const index = Math.floor(from / grid.codes);
      const ride = rideGrid(grid, index, direction, from - index * grid.codes);

      return ride.end * grid.codes + ride.turns;
    });
}

function readStart(built: BuiltRoom): number {
  return (
    getRoomIndex(built.room, built.width, built.start.player) * readConveyorGrid(built).codes +
    readSpinnerTurns(built.start)
  );
}

export function solveConveyorRoom(built: BuiltRoom): Direction[] | null {
  const grid = readConveyorGrid(built);
  const found = searchGrid({
    start: readStart(built),
    expand: expandRides(grid),
    isGoal: (state) => Math.floor(state / grid.codes) === grid.exit,
  });

  return found?.length == null ? null : readDirections(found.path);
}

/** The worst wrong choice a grid holds, in steps one move adds, or -1 when the exit is not reached */
function readRegret(grid: ConveyorGrid): number {
  const found = searchRegret({
    start: grid.entry * grid.codes,
    expand: expandRides(grid),
    isGoal: (state) => Math.floor(state / grid.codes) === grid.exit,
  });

  return found?.length == null ? -1 : found.regret;
}

/** The worst wrong choice a built room holds, in steps one move adds, or -1 when the exit is not reached */
export function findConveyorRegret(built: BuiltRoom): number {
  return readRegret(readConveyorGrid(built));
}

/** What a search of a grid reads: the shortest way to the goal, how many ways of that length there are (2 means two or more), and the states cut off */
export interface ConveyorReading {
  length: number;
  ways: number;
  states: number;
  /** States from which neither doorway can be reached again, 0 when not asked for */
  traps: number;
  /** Moves from a reached state that ride on without end, cut off by the cap */
  loops: number;
}

/**
 * Every state the walker reaches from `start`, breadth first, counting
 * the shortest ways to `goal` (the walker leaves there, so it is not
 * expanded unless it is the start). With `traps`, also the states from
 * which no doorway can be reached again
 */
export function readGrid(
  grid: ConveyorGrid,
  start: number,
  goal: number,
  traps: boolean,
  trapped: number[] | null = null,
): ConveyorReading {
  const { codes } = grid;
  const total = grid.w * grid.h * codes;
  const first = start * codes;
  const dist = new Int32Array(total).fill(-1);
  const ways = new Uint8Array(total);
  const queue = new Int32Array(total);
  const next = traps ? new Int32Array(total * 4).fill(-1) : null;
  let tail = 1;
  let loops = 0;

  dist[first] = 0;
  ways[first] = 1;
  queue[0] = first;

  // The search over states
  for (let head = 0; head < tail; head++) {
    const state = queue[head];
    const cell = Math.floor(state / codes);

    if (cell === goal && state !== first) {
      continue;
    }

    const seen: number[] = [];

    for (const direction of DIRECTIONS) {
      const ride = rideGrid(grid, cell, direction, state - cell * codes);
      const to = ride.end * codes + ride.turns;

      loops += ride.looped ? 1 : 0;
      if (to === state || seen.includes(to)) {
        continue;
      }
      seen.push(to);
      if (next != null) {
        next[state * 4 + direction] = to;
      }
      if (dist[to] < 0) {
        dist[to] = dist[state] + 1;
        ways[to] = ways[state];
        queue[tail++] = to;
      } else if (dist[to] === dist[state] + 1) {
        ways[to] = Math.min(2, ways[to] + ways[state]);
      }
    }
  }

  // The goal's nearest states, and how many ways reach them
  let length = -1;
  let count = 0;

  for (let at = 0; at < tail; at++) {
    if (Math.floor(queue[at] / codes) !== goal) {
      continue;
    }
    if (length < 0 || dist[queue[at]] === length) {
      length = dist[queue[at]];
      count = Math.min(2, count + ways[queue[at]]);
    }
  }

  let cut = 0;

  if (next != null) {
    cut = countTraps(grid, queue, tail, next, trapped);
  }
  return { length, ways: count, states: tail, traps: cut, loops };
}

/** How many of the `tail` states in `queue` have no way back to a doorway, by walking the moves backwards */
function countTraps(
  grid: ConveyorGrid,
  queue: Int32Array,
  tail: number,
  next: Int32Array,
  trapped: number[] | null,
): number {
  const { codes } = grid;
  const total = grid.w * grid.h * codes;
  const offset = new Int32Array(total + 1);

  // The moves into each state, packed
  for (let at = 0; at < tail; at++) {
    for (const direction of DIRECTIONS) {
      const to = next[queue[at] * 4 + direction];

      if (to >= 0) {
        offset[to + 1]++;
      }
    }
  }
  for (let state = 0; state < total; state++) {
    offset[state + 1] += offset[state];
  }

  const fill = offset.slice(0, total);
  const before = new Int32Array(offset[total]);

  for (let at = 0; at < tail; at++) {
    for (const direction of DIRECTIONS) {
      const to = next[queue[at] * 4 + direction];

      if (to >= 0) {
        before[fill[to]++] = queue[at];
      }
    }
  }

  // Every state on a doorway is free, and so is any state with a move into one
  const free = new Uint8Array(total);
  const pending: number[] = [];

  for (let at = 0; at < tail; at++) {
    const cell = Math.floor(queue[at] / codes);

    if (cell === grid.entry || cell === grid.exit) {
      free[queue[at]] = 1;
      pending.push(queue[at]);
    }
  }
  for (let head = 0; head < pending.length; head++) {
    for (let from = offset[pending[head]]; from < offset[pending[head] + 1]; from++) {
      if (free[before[from]] === 0) {
        free[before[from]] = 1;
        pending.push(before[from]);
      }
    }
  }
  if (trapped != null) {
    for (let at = 0; at < tail; at++) {
      if (free[queue[at]] === 0) {
        trapped.push(Math.floor(queue[at] / codes));
      }
    }
  }
  return tail - pending.length;
}

/** The shortest way and its count from the room's start, and the states cut off from both doorways, from either doorway */
export function readConveyorRoom(built: BuiltRoom): ConveyorReading {
  const grid = readConveyorGrid(built);
  const forward = readGrid(grid, grid.entry, grid.exit, true);
  const back = readGrid(grid, grid.exit, grid.entry, true);

  return { ...forward, traps: forward.traps + back.traps, loops: forward.loops + back.loops };
}

/**
 * The share of random walks of `steps` moves that reach the exit from the
 * entry: each move is picked at random among those that go somewhere, and
 * a walk ends on the exit. Worked out exactly, by spreading the walks
 * over the states move by move
 */
export function readWanderRate(grid: ConveyorGrid, steps: number): number {
  const { codes } = grid;
  let mass = new Map<number, number>([[grid.entry * codes, 1]]);
  let won = 0;

  for (let step = 0; step < steps; step++) {
    const spread = new Map<number, number>();

    for (const [state, share] of mass) {
      const cell = Math.floor(state / codes);
      const goes: number[] = [];

      for (const direction of DIRECTIONS) {
        const ride = rideGrid(grid, cell, direction, state - cell * codes);
        const to = ride.end * codes + ride.turns;

        if (to !== state) {
          goes.push(to);
        }
      }
      if (goes.length === 0) {
        spread.set(state, (spread.get(state) ?? 0) + share);
        continue;
      }
      for (const to of goes) {
        const part = share / goes.length;

        if (Math.floor(to / codes) === grid.exit) {
          won += part;
        } else {
          spread.set(to, (spread.get(to) ?? 0) + part);
        }
      }
    }
    mass = spread;
  }
  return won;
}

/** A room under construction: its cells, the cells the route has used, and the moves of the list */
interface Draft {
  grid: ConveyorGrid;
  /** Cells the route, a rock block or a doorway holds, which no other ride may take */
  used: Uint8Array;
  /** Cells round a doorway, where no rock goes */
  guard: Uint8Array;
  moves: Direction[];
  at: number;
  /** The arrows the route starts or bends at, which a spinner may stand in for */
  bends: number[];
  style: ConveyorStyle;
}

function copyDraft(draft: Draft): Draft {
  return {
    ...draft,
    grid: {
      ...draft.grid,
      kind: draft.grid.kind.slice(),
      way: draft.grid.way.slice(),
    },
    used: draft.used.slice(),
    moves: [...draft.moves],
    bends: [...draft.bends],
  };
}

function shuffle(rng: AleaRNG, items: unknown[]): void {
  for (let at = items.length - 1; at > 0; at--) {
    const other = rollBelow(rng, at + 1);
    const held = items[at];

    items[at] = items[other];
    items[other] = held;
  }
}

function isFree(draft: Draft, index: number): boolean {
  return index >= 0 && draft.used[index] === 0;
}

/** Lay a rock block holding `index`, off the route and the doorways; answers whether it fit */
function layRock(rng: AleaRNG, draft: Draft, index: number): boolean {
  const { w, h } = draft.grid;
  const x = index % w;
  const y = Math.floor(index / w);
  const start = rollBelow(rng, 4);

  for (let option = 0; option < 4; option++) {
    const corner = (start + option) & 3;
    const left = x - (corner & 1);
    const top = y - (corner >> 1);

    if (left < 0 || top < 0 || left + 1 >= w || top + 1 >= h) {
      continue;
    }

    const cells = [
      top * w + left,
      top * w + left + 1,
      (top + 1) * w + left,
      (top + 1) * w + left + 1,
    ];
    let fits = true;

    for (const cell of cells) {
      fits &&= draft.used[cell] === 0 && draft.guard[cell] === 0;
    }
    if (!fits) {
      continue;
    }
    for (const cell of cells) {
      draft.grid.kind[cell] = ROCK;
      draft.used[cell] = 1;
    }
    return true;
  }
  return false;
}

/**
 * One ride of the list from the walker's cell: a throw onto an arrow
 * beside it, then legs of bare floor, an arrow at each bend, and an end
 * the walker is held at: the rim, a rock block or a stop tile. The cells
 * are laid into `draft`; answers whether a ride fit
 */
function drawChain(
  rng: AleaRNG,
  draft: Draft,
  throwTo: Direction,
  way: Direction,
  legs: number,
): boolean {
  const { w, h } = draft.grid;
  const arrow = moveGrid(w, h, draft.at, throwTo);
  let from = arrow;
  let leg: Direction = way;

  if (!isFree(draft, arrow)) {
    return false;
  }
  draft.used[arrow] = 1;
  draft.grid.kind[arrow] = ARROW;
  draft.grid.way[arrow] = way;
  draft.bends.push(arrow);

  for (let at = 0; at < legs; at++) {
    // The free run ahead of the leg's first cell
    let run = 0;

    for (
      let cell = moveGrid(w, h, from, leg);
      isFree(draft, cell);
      cell = moveGrid(w, h, cell, leg)
    ) {
      run++;
    }
    if (run < 2) {
      return false;
    }

    const length = run < 3 ? run : 3 + rollBelow(rng, Math.min(run, draft.style.legMax) - 2);
    let end = from;

    for (let cell = 0; cell < length; cell++) {
      end = moveGrid(w, h, end, leg);
      draft.used[end] = 1;

      // The leg is a belt: every cell before its end is an arrow, so no cell of it is footing
      if (cell < length - 1) {
        draft.grid.kind[end] = ARROW;
        draft.grid.way[end] = leg;
      }
    }
    if (at < legs - 1) {
      // A bend: an arrow that sends the walker a quarter round
      leg = turnDirection(leg, rollBelow(rng, 2) === 0 ? 1 : 3);
      draft.grid.kind[end] = ARROW;
      draft.grid.way[end] = leg;
      draft.bends.push(end);
      from = end;
      continue;
    }

    // The last leg's end is a stop, with a block of rock past it now and then
    const past = moveGrid(w, h, end, leg);

    draft.grid.kind[end] = STOP;
    draft.at = end;
    if (past >= 0 && rollBelow(rng, 10) < 3) {
      layRock(rng, draft, past);
    }
    return true;
  }
  return false;
}

/** One ordinary ride from the walker's cell: a throw onto an arrow beside it, then the belt; null when none fits */
function drawRide(rng: AleaRNG, draft: Draft, depth: number): Draft | null {
  const throws = [...DIRECTIONS];
  const ways = [...DIRECTIONS];
  const legs = draft.style.rollLegs(rng, depth);

  shuffle(rng, throws);
  shuffle(rng, ways);
  for (const throwTo of throws) {
    for (const way of ways) {
      const tried = copyDraft(draft);

      if (drawChain(rng, tried, throwTo, way, legs)) {
        tried.moves.push(throwTo);
        return tried;
      }
    }
  }
  return null;
}

/** The way a ride into the exit travels: east for an exit on the east rim, and so on */
function findArrival(grid: ConveyorGrid): Direction {
  const x = grid.exit % grid.w;
  const y = Math.floor(grid.exit / grid.w);

  if (x === grid.w - 1) {
    return 1;
  }
  if (x === 0) {
    return 3;
  }
  return y === 0 ? 0 : 2;
}

/** Whether the cells from `from` to the exit, along `way`, are all free and the last is the exit */
function isRayFree(draft: Draft, from: number, way: Direction): boolean {
  const { w, h, exit } = draft.grid;

  for (let cell = moveGrid(w, h, from, way); cell >= 0; cell = moveGrid(w, h, cell, way)) {
    if (cell === exit) {
      return true;
    }
    if (draft.used[cell] === 1) {
      return false;
    }
  }
  return false;
}

/** Lay the cells from `from` to the exit along `way` as belt, and mark them the route's */
function layRay(draft: Draft, from: number, way: Direction): void {
  const { w, h, exit } = draft.grid;

  for (let cell = moveGrid(w, h, from, way); cell !== exit; cell = moveGrid(w, h, cell, way)) {
    draft.used[cell] = 1;
    draft.grid.kind[cell] = ARROW;
    draft.grid.way[cell] = way;
  }
}

/**
 * The last ride: a throw onto an arrow that carries the walker to the
 * exit, straight along the exit's line, or across to it and turned onto
 * it by an arrow where they meet. Answers the draft with the ride laid,
 * or null when none fits from where the walker stands
 */
function drawFinish(rng: AleaRNG, draft: Draft): Draft | null {
  const { w, h } = draft.grid;
  const into = findArrival(draft.grid);
  const found: { throwTo: Direction; way: Direction; arrow: number; bend: number; from: Draft }[] =
    [];

  for (const throwTo of DIRECTIONS) {
    const walked = draft;
    const arrow = moveGrid(w, h, walked.at, throwTo);

    if (!isFree(walked, arrow)) {
      continue;
    }
    for (const way of DIRECTIONS) {
      if (way === into) {
        // Straight along the line to the exit
        if (isRayFree(walked, arrow, into)) {
          found.push({ throwTo, way, arrow, bend: arrow, from: walked });
        }
        continue;
      }
      if (way === turnBack(into)) {
        continue;
      }

      // Across the line: the first cell from which the exit lies straight ahead
      for (
        let cell = moveGrid(w, h, arrow, way);
        cell >= 0 && walked.used[cell] === 0;
        cell = moveGrid(w, h, cell, way)
      ) {
        if (isRayFree(walked, cell, into)) {
          found.push({ throwTo, way, arrow, bend: cell, from: walked });
          break;
        }
      }
    }
  }
  shuffle(rng, found);
  for (const option of found) {
    const tried = copyDraft(option.from);
    let length = 0;

    // The ride's length: across, then along the line to the exit
    for (let cell = option.arrow; cell !== option.bend; cell = moveGrid(w, h, cell, option.way)) {
      length++;
    }
    for (let cell = option.bend; cell !== tried.grid.exit; cell = moveGrid(w, h, cell, into)) {
      length++;
    }
    if (length < 6) {
      continue;
    }
    for (let cell = option.arrow; cell !== option.bend; cell = moveGrid(w, h, cell, option.way)) {
      tried.used[cell] = 1;
      tried.grid.kind[cell] = ARROW;
      tried.grid.way[cell] = option.way;
    }
    tried.used[option.bend] = 1;
    tried.grid.kind[option.arrow] = ARROW;
    tried.grid.way[option.arrow] = option.way;
    tried.bends.push(option.arrow);
    if (option.bend !== option.arrow) {
      tried.grid.kind[option.bend] = ARROW;
      tried.grid.way[option.bend] = into;
      tried.bends.push(option.bend);
    }
    layRay(tried, option.bend, into);
    tried.moves.push(option.throwTo);
    tried.at = tried.grid.exit;
    return tried;
  }
  return null;
}

/** A room drawn as a list of rides, with its field of arrows, before it is laid into the floor */
export interface ConveyorLayout {
  grid: ConveyorGrid;
  /** The moves of the list, which is the one shortest way */
  list: Direction[];
  /** How many of them are throws onto an arrow */
  rides: number;
  /** Loose cells changed to close shortcuts and second ways */
  closed: number;
  /** Loose cells changed to give a state a way out */
  mends: number;
  /** Spinners in the room */
  spinners: number;
}

/** Whether arrows lead round a loop with no stop: following each arrow's way, a walk that meets itself */
function hasArrowLoop(grid: ConveyorGrid): boolean {
  const mark = new Uint8Array(grid.w * grid.h);

  for (let start = 0; start < mark.length; start++) {
    let at = start;

    while (at >= 0 && mark[at] === 0 && grid.kind[at] === ARROW) {
      mark[at] = 1;
      at = moveGrid(grid.w, grid.h, at, turnDirection(grid.way[at], 0));
    }
    if (at >= 0 && mark[at] === 1) {
      return true;
    }
    for (let cell = start; cell !== at && cell >= 0 && mark[cell] === 1;) {
      mark[cell] = 2;
      cell = moveGrid(grid.w, grid.h, cell, turnDirection(grid.way[cell], 0));
    }
  }
  return false;
}

/** Whether any ride never ends from either doorway: states walked from the entry and from the exit */
function hasLoops(grid: ConveyorGrid): boolean {
  return (
    readGrid(grid, grid.entry, grid.exit, false).loops +
      readGrid(grid, grid.exit, grid.entry, false).loops >
    0
  );
}

/**
 * How good a room's shortest way is for a list of `length` moves: the
 * list's length, with no second way of it the best; -1 for a way that
 * is shorter than the list, or none, or any ride that never ends
 */
function rateWay(grid: ConveyorGrid, length: number): number {
  const found = readGrid(grid, grid.entry, grid.exit, false);

  if (found.length < 0 || found.length > length || found.loops > 0 || hasArrowLoop(grid)) {
    return -1;
  }
  return found.length * 4 - found.ways;
}

/** What a loose cell may be changed to: an arrow pointing one of four ways, or a stop (4) */
const CHANGES = [0, 1, 2, 3, 4];

/** Whether a change leaves the cell standing for something: a stop, or an arrow whose way is not into rock or off the rim */
function isChangeOpen(grid: ConveyorGrid, index: number, change: number): boolean {
  if (change === 4) {
    return true;
  }

  const next = moveGrid(grid.w, grid.h, index, turnDirection(change, 0));

  return next >= 0 && grid.kind[next] !== ROCK;
}

/** Set a loose cell to a change; arrows point `change`, 4 is a stop */
function setLoose(grid: ConveyorGrid, index: number, change: number): void {
  if (change === 4) {
    grid.kind[index] = STOP;
  } else {
    grid.kind[index] = ARROW;
    grid.way[index] = change;
  }
}

/** The change that would leave a loose cell as it is */
function readChange(grid: ConveyorGrid, index: number): number {
  return grid.kind[index] === STOP ? 4 : grid.way[index];
}

/**
 * Change loose cells, one a round, while `rate` has something to gain:
 * of `EDIT_TRIES` random cells (near `near` when given) and changes, the
 * one that scores best, as long as it keeps `keep` true. Answers how
 * many cells it changed, or -1 when the score never reached `done`
 */
function editLoose(
  rng: AleaRNG,
  grid: ConveyorGrid,
  loose: number[],
  rate: (near: number[]) => { score: number; near: number[] },
  done: number,
  keep: () => boolean,
): number {
  let state = rate([]);
  let changes = 0;

  for (let round = 0; round < EDIT_ROUNDS && state.score < done; round++) {
    let best = -1;
    let bestChange = 0;
    let bestScore = state.score;
    const pool: number[] = [];

    // The cells near the problem when it names some, any loose cell otherwise
    for (const index of loose) {
      let close = state.near.length === 0;

      for (const spot of state.near) {
        close ||=
          Math.abs((index % grid.w) - (spot % grid.w)) +
            Math.abs(Math.floor(index / grid.w) - Math.floor(spot / grid.w)) <=
          4;
      }
      if (close) {
        pool.push(index);
      }
    }
    for (let tries = 0; tries < EDIT_TRIES && pool.length > 0; tries++) {
      const index = pool[rollBelow(rng, pool.length)];
      const was = readChange(grid, index);
      const change = CHANGES[rollBelow(rng, CHANGES.length)];

      if (change === was || !isChangeOpen(grid, index, change)) {
        continue;
      }
      setLoose(grid, index, change);

      const tried = keep() ? rate(state.near) : { score: Number.NEGATIVE_INFINITY, near: [] };

      setLoose(grid, index, was);
      if (tried.score > bestScore) {
        best = index;
        bestChange = change;
        bestScore = tried.score;
      }
    }
    if (best < 0) {
      continue;
    }
    setLoose(grid, best, bestChange);
    changes++;
    state = rate(state.near);
  }
  return state.score >= done ? changes : -1;
}

/** The states cut off from both doorways, from either doorway, and the cells they stand on */
function findCut(grid: ConveyorGrid): { cut: number; cells: number[] } {
  const cells: number[] = [];
  const cut =
    readGrid(grid, grid.entry, grid.exit, true, cells).traps +
    readGrid(grid, grid.exit, grid.entry, true, cells).traps;

  return { cut, cells };
}

/**
 * Give every trap a way out by changing the loose cells near it, one at
 * a time, the change that leaves the fewest traps winning, none allowed
 * to change the list. Answers how many cells it changed, or -1 when
 * traps are left
 */
export function mendConveyorTraps(
  rng: AleaRNG,
  grid: ConveyorGrid,
  loose: number[],
  length: number | null,
): number {
  return editLoose(
    rng,
    grid,
    loose,
    () => {
      const found = findCut(grid);

      return { score: -found.cut, near: found.cells };
    },
    0,
    () =>
      !hasArrowLoop(grid) &&
      (length == null || rateWay(grid, length) === length * 4 - 1) &&
      !hasLoops(grid),
  );
}

/** The islands of a grid: how many cells each holds (stops and doorways joined by single steps), and which islands hold the doorways */
export interface ConveyorIslands {
  sizes: number[];
  entry: number;
  exit: number;
}

/** Whether a walker may stand on the cell and walk off it by single steps: a stop or a doorway, not rock, an arrow or a spinner */
function isFooting(grid: ConveyorGrid, index: number): boolean {
  return (
    grid.kind[index] === STOP ||
    (grid.kind[index] === OPEN && (index === grid.entry || index === grid.exit))
  );
}

/** The islands of a grid: its footing, joined by single steps */
export function findIslands(grid: ConveyorGrid): ConveyorIslands {
  const island = new Int32Array(grid.w * grid.h).fill(-1);
  const sizes: number[] = [];

  for (let start = 0; start < island.length; start++) {
    if (island[start] >= 0 || !isFooting(grid, start)) {
      continue;
    }

    const queue = [start];

    island[start] = sizes.length;
    for (let head = 0; head < queue.length; head++) {
      for (const direction of DIRECTIONS) {
        const next = moveGrid(grid.w, grid.h, queue[head], direction);

        if (next >= 0 && island[next] < 0 && isFooting(grid, next)) {
          island[next] = sizes.length;
          queue.push(next);
        }
      }
    }
    sizes.push(queue.length);
  }
  return { sizes, entry: island[grid.entry], exit: island[grid.exit] };
}

/** Whether every island holds at most `ISLAND_MAX` cells and the entry's is not the exit's */
export function isIslandsSmall(grid: ConveyorGrid): boolean {
  const found = findIslands(grid);

  for (const size of found.sizes) {
    if (size > ISLAND_MAX) {
      return false;
    }
  }
  return found.entry !== found.exit;
}

/**
 * Give every loose cell a stop (a share of them) or an arrow pointing
 * a random way that is not into rock or off the rim, then turn one cell
 * of every loop of arrows that has no stop into a stop
 */
function fillField(rng: AleaRNG, draft: Draft, loose: number[]): void {
  const { grid } = draft;
  const { w, h } = grid;

  for (const index of loose) {
    const ways: Direction[] = [];

    for (const direction of DIRECTIONS) {
      const next = moveGrid(w, h, index, direction);

      if (next >= 0 && grid.kind[next] !== ROCK) {
        ways.push(direction);
      }
    }
    if (rng.random() < draft.style.stopShare || ways.length === 0) {
      grid.kind[index] = STOP;
    } else {
      grid.kind[index] = ARROW;
      grid.way[index] = ways[rollBelow(rng, ways.length)];
    }
  }

  // Follow each arrow's way; a walk that meets itself on the way found a loop, and one of its cells stops
  const mark = new Uint8Array(w * h);

  for (const start of loose) {
    const walked: number[] = [];
    let at = start;

    while (at >= 0 && mark[at] === 0 && grid.kind[at] === ARROW) {
      mark[at] = 1;
      walked.push(at);
      at = moveGrid(w, h, at, turnDirection(grid.way[at], 0));
    }
    if (at >= 0 && mark[at] === 1 && grid.kind[at] === ARROW && walked.includes(at)) {
      // One loose cell of the loop stops it; the route's cells stay as drawn
      for (const cell of walked.slice(walked.indexOf(at))) {
        if (draft.used[cell] === 0) {
          grid.kind[cell] = STOP;
          break;
        }
      }
    }
    for (const cell of walked) {
      mark[cell] = 2;
    }
  }
}

/**
 * Draw one room as a list of rides and its field of arrows; null when
 * this draw leaves no room for the rides, cannot be mended, or has a
 * shorter or a second shortest way that no change closes
 */
export function drawConveyorLayout(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  depth: number,
  eased = 0,
  style: ConveyorStyle = CONVEYORS_STYLE,
): ConveyorLayout | null {
  const rides = Math.max(3, getConveyorRides(depth, rollBelow(rng, 2)) - eased);
  let draft: Draft | null = {
    grid: createConveyorGrid(w, h, entry, exit),
    used: new Uint8Array(w * h),
    guard: new Uint8Array(w * h),
    moves: [],
    at: entry,
    bends: [],
    style,
  };

  draft.used[entry] = 1;
  draft.used[exit] = 1;
  for (const door of [entry, exit]) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = (door % w) + dx;
        const y = Math.floor(door / w) + dy;

        if (x >= 0 && x < w && y >= 0 && y < h) {
          draft.guard[y * w + x] = 1;
        }
      }
    }
  }

  // The list: ordinary rides, then the one that reaches the exit; a ride that does not fit is drawn again
  for (let ride = 0; ride < rides - 1 && draft != null; ride++) {
    const last = ride === rides - 2;
    let kept: Draft | null = null;

    for (let attempt = 0; attempt < RIDE_TRIES && kept == null; attempt++) {
      const tried = drawRide(rng, draft, depth);

      kept = last && tried != null ? drawFinish(rng, tried) : tried;
    }
    draft = kept;
  }
  if (draft == null) {
    return null;
  }

  const { grid } = draft;
  const length = draft.moves.length;

  // Spinners stand in for some of the route's arrows, set to point the right way on the first landing
  const spinners = style.spins && depth > 0 && rollBelow(rng, 2) === 0 ? 1 + rollBelow(rng, 2) : 0;

  shuffle(rng, draft.bends);
  for (const index of draft.bends.slice(0, spinners)) {
    addSpinner(grid, index, turnDirection(grid.way[index], 3));
  }

  // A few blocks of rock, then the field: every other cell a stop or an arrow
  for (let made = 2 + (depth >> 1) + rollBelow(rng, 3); made > 0; made--) {
    layRock(rng, draft, rollBelow(rng, w * h));
  }

  const loose: number[] = [];

  for (let index = 0; index < w * h; index++) {
    if (draft.used[index] === 0) {
      loose.push(index);
    }
  }
  fillField(rng, draft, loose);

  // The list must be the one shortest way: change loose cells until no shortcut or second way is left
  const done = length * 4 - 1;
  const closed = editLoose(
    rng,
    grid,
    loose,
    () => ({ score: rateWay(grid, length), near: [] }),
    done,
    () => true,
  );

  if (closed < 0) {
    return null;
  }

  const mends = mendConveyorTraps(rng, grid, loose, length);

  if (mends < 0 || hasLoops(grid) || !isIslandsSmall(grid) || readRegret(grid) < CONVEYORS_REGRET) {
    return null;
  }

  // A room a wanderer finds the exit of by chance is drawn again
  if (style.wanderMax < 1 && readWanderRate(grid, length * 2) > style.wanderMax) {
    return null;
  }
  return { grid, list: draft.moves, rides, closed, mends, spinners };
}

/** Lists are drawn until one is kept, up to `LIST_TRIES`; the layout is null, and `tries` is the cap, when none was */
export function drawConveyorRoom(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  depth: number,
  style: ConveyorStyle = CONVEYORS_STYLE,
): { layout: ConveyorLayout | null; tries: number } {
  for (let tries = 1; tries <= LIST_TRIES; tries++) {
    const layout = drawConveyorLayout(
      rng,
      w,
      h,
      entry,
      exit,
      depth,
      Math.min(2, Math.floor((tries * 3) / LIST_TRIES)),
      style,
    );

    if (layout != null) {
      return { layout, tries };
    }
  }
  return { layout: null, tries: LIST_TRIES };
}

export function buildConveyorRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
  style: ConveyorStyle = CONVEYORS_STYLE,
): BuiltRoom {
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const { layout } = drawConveyorRoom(rng, room.w, room.h, entry, exit, depth, style);

  // The fallback: a room no draw could keep is left as bare floor. It never traps and solves by
  // walking, which is outside the depth's band, so the tests pin that it is never used
  const grid = layout?.grid ?? createConveyorGrid(room.w, room.h, entry, exit);
  const lanes: number[] = [];
  const spinners: number[] = [];

  clearRoom(room, tiles, width);
  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (grid.kind[index] === ROCK) {
      tiles[cell] = FloorTile.Wall;
    } else if (grid.kind[index] === STOP) {
      tiles[cell] = style.stop;
    } else if (grid.kind[index] === ARROW) {
      tiles[cell] = style.lane;
      lanes.push(cell, grid.way[index]);
    }
  }
  for (const index of grid.spinners) {
    tiles[getRoomCell(room, width, index)] = FloorTile.Spinner;
    spinners.push(getRoomCell(room, width, index), grid.way[index]);
  }
  return {
    theme: style.theme,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: spinners.length === 0 ? null : { turns: 0 } },
    doors: [],
    extra: spinners.length === 0 ? { [style.key]: lanes } : { [style.key]: lanes, spinners },
  };
}
