import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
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
  searchGrid,
  stepInRoom,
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
 * Rotating gates, after Fortree Gym. A wall of rock crosses the room
 * between its doorways, and each gap in it holds a turnstile: a post
 * with one to three arms. Walking into the side of an arm pushes it a
 * quarter turn round its post, and the walker steps into the cell the
 * arm left. A turn is refused when any arm would land on or sweep
 * through rock, a doorway or another gate, or land on the cell the walker
 * steps into (the one way an arm can sweep through the walker).
 *
 * Gates are placed at random and kept when a search over the walker's
 * cell and every gate's turn finds a way through that needs a push, and
 * no state the walker can reach is cut off from both doorways.
 */

export interface RotatingGate {
  /** The post's floor cell */
  pivot: number;
  /** The arms before any turn, as directions from the post */
  arms: Direction[];
}

/** What the room is built with, kept on `BuiltRoom.extra` */
export interface GateRoom {
  gates: RotatingGate[];
}

/** The walker's own state in a gate room, kept on `PuzzleState.extra` */
export interface GateState {
  /** Each gate's quarter turns clockwise from how it was placed, 0 to 3 */
  turns: number[];
}

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 24;

/** The most gates a room holds: 4 turns each, so 256 turn states at most */
const GATES_MAX = 4;

/** Room indices pack into 7 bits in a state's number, then 2 bits per gate */
const PACK = 128;

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

export default function createGatePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Gates,
    build: buildGateRoom,
    solve: solveGateRoom,
    band: getGateBand,
    step: stepGateRoom,
    tiles: [FloorTile.Gate],
  };
}

function getGateBand(depth: number): [number, number] {
  return [6 + (depth >> 1), 80 + 10 * depth];
}

/** The turns a room shows: the walker's state inside it, the start outside */
export function readGateState(built: BuiltRoom, state: PuzzleState | null): GateState {
  return readOwnState(state ?? built.start);
}

function isGateState(value: unknown): value is GateState {
  return hasKeys(value, ['turns']);
}

function isGateRoom(value: unknown): value is GateRoom {
  return hasKeys(value, ['gates']);
}

/** A walker's state in a gate room */
function readOwnState(state: PuzzleState): GateState {
  if (!isGateState(state.extra)) {
    throw new Error('not a gate room state');
  }
  return state.extra;
}

/** What a gate room was built with */
export function readGateRoom(built: BuiltRoom): GateRoom {
  if (!isGateRoom(built.extra)) {
    throw new Error('not a gate room');
  }
  return built.extra;
}

/** The floor cells a gate's arms cover at a turn */
export function findArmCells(
  built: BuiltRoom,
  gate: RotatingGate,
  turn: number,
): [cell: number, direction: Direction][] {
  const cells: [number, Direction][] = [];

  for (const arm of gate.arms) {
    const direction = turnDirection(arm, turn);

    cells.push([stepInRoom(built.room, built.width, gate.pivot, direction), direction]);
  }
  return cells;
}

/** A gate room read once into room-index arrays */
interface GateGrid {
  built: BuiltRoom;
  w: number;
  h: number;
  rock: Uint8Array;
  door: Uint8Array;
  pivots: number[];
  arms: Direction[][];
}

const GRIDS = new WeakMap<BuiltRoom, GateGrid>();

function getGateGrid(built: BuiltRoom): GateGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const size = room.w * room.h;
  const grid: GateGrid = {
    built,
    w: room.w,
    h: room.h,
    rock: new Uint8Array(size),
    door: new Uint8Array(size),
    pivots: [],
    arms: [],
  };

  for (let index = 0; index < size; index++) {
    grid.rock[index] = isTile(tiles, getRoomCell(room, width, index), FloorTile.Wall) ? 1 : 0;
  }
  for (const gate of readGateRoom(built).gates) {
    grid.pivots.push(getRoomIndex(room, width, gate.pivot));
    grid.arms.push(gate.arms);
  }
  grid.door[getRoomIndex(room, width, room.entry)] = 1;
  grid.door[getRoomIndex(room, width, room.exit)] = 1;
  GRIDS.set(built, grid);
  return grid;
}

/** The room index one step on, or -1 past the rim */
function stepGrid(grid: GateGrid, index: number, direction: Direction): number {
  if (index < 0) {
    return -1;
  }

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

/** A gate's turn out of a packed state */
function readTurn(packed: number, gate: number): number {
  return Math.floor(packed / (PACK * 4 ** gate)) % 4;
}

/** Whether a room index is a post or an arm of any gate but `skip`, at the packed turns */
function isGateCell(grid: GateGrid, packed: number, index: number, skip: number): boolean {
  for (const [gate, pivot] of grid.pivots.entries()) {
    if (pivot === index) {
      return true;
    }
    if (gate === skip) {
      continue;
    }

    const turn = readTurn(packed, gate);

    for (const arm of grid.arms[gate]) {
      if (stepGrid(grid, pivot, turnDirection(arm, turn)) === index) {
        return true;
      }
    }
  }
  return false;
}

/**
 * One step of the walker on a packed state, the rule every search and
 * `step` share. A move into a post or along an arm is refused. A move
 * into the side of an arm turns its gate a quarter turn the way it was
 * pushed, when every arm lands on and sweeps through open floor that no
 * doorway or other gate holds, and no arm lands on the cell the walker
 * steps into; the walker then steps into the cell the arm left. A move that goes nowhere answers the same number
 */
function moveGates(grid: GateGrid, packed: number, direction: Direction): number {
  const player = packed % PACK;
  const to = stepGrid(grid, player, direction);

  if (to < 0 || grid.rock[to] === 1) {
    return packed;
  }

  // An arm in the way, if any
  let pushed = -1;
  let armAt: Direction = 0;

  for (const [gate, pivot] of grid.pivots.entries()) {
    if (pivot === to) {
      return packed;
    }

    const turn = readTurn(packed, gate);

    for (const arm of grid.arms[gate]) {
      const at = turnDirection(arm, turn);

      if (stepGrid(grid, pivot, at) === to) {
        pushed = gate;
        armAt = at;
      }
    }
  }
  if (pushed < 0) {
    return packed - player + to;
  }

  // Along the arm is refused; across it turns the gate clockwise or back
  if (direction === armAt || direction === ((armAt + 2) & 3)) {
    return packed;
  }

  const spin = direction === ((armAt + 1) & 3) ? 1 : 3;
  const pivot = grid.pivots[pushed];
  const turn = readTurn(packed, pushed);

  for (const arm of grid.arms[pushed]) {
    const from = turnDirection(arm, turn);
    const onto = turnDirection(from, spin);
    const land = stepGrid(grid, pivot, onto);
    const sweep = stepGrid(grid, stepGrid(grid, pivot, from), onto);

    if (
      land < 0 ||
      land === to ||
      grid.rock[land] === 1 ||
      grid.door[land] === 1 ||
      isGateCell(grid, packed, land, pushed) ||
      sweep < 0 ||
      grid.rock[sweep] === 1 ||
      grid.door[sweep] === 1 ||
      isGateCell(grid, packed, sweep, pushed)
    ) {
      return packed;
    }
  }

  const step = PACK * 4 ** pushed;

  return packed - player + to + (((turn + spin) & 3) - turn) * step;
}

function packGateState(grid: GateGrid, state: PuzzleState): number {
  const { room, width } = grid.built;
  let packed = 0;
  const { turns } = readOwnState(state);

  for (let gate = grid.pivots.length - 1; gate >= 0; gate--) {
    packed = packed * 4 + (turns[gate] ?? 0);
  }
  return packed * PACK + getRoomIndex(room, width, state.player);
}

function unpackGateState(grid: GateGrid, packed: number): PuzzleState {
  const { room, width } = grid.built;
  const turns: number[] = [];

  for (let gate = 0; gate < grid.pivots.length; gate++) {
    turns.push(readTurn(packed, gate));
  }
  return { player: getRoomCell(room, width, packed % PACK), extra: { turns } satisfies GateState };
}

function stepGateRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const grid = getGateGrid(built);
  const packed = packGateState(grid, state);
  const next = moveGates(grid, packed, direction);

  if (next === packed) {
    return { state, changed: [] };
  }

  const moved = unpackGateState(grid, next);

  // A plain step keeps the room as it was
  if (Math.floor(next / PACK) === Math.floor(packed / PACK)) {
    return { state: { player: moved.player, extra: state.extra }, changed: [] };
  }

  // A turn changes the gate's post and every cell its arms left or took
  const { gates } = readGateRoom(built);
  const changed: number[] = [];
  const before = readOwnState(state).turns;
  const after = readOwnState(moved).turns;

  for (const [index, gate] of gates.entries()) {
    if (before[index] === after[index]) {
      continue;
    }
    changed.push(gate.pivot);
    for (const [cell] of findArmCells(built, gate, before[index])) {
      changed.push(cell);
    }
    for (const [cell] of findArmCells(built, gate, after[index])) {
      changed.push(cell);
    }
  }
  return { state: moved, changed };
}

/**
 * The room searched over the walker's cell and every gate's turn: the
 * shortest way through, whether it is still there with every gate held
 * still, and whether every state can reach a doorway. Null past the cap
 */
function searchGateRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; length: number | null; states: number; open: boolean } | null {
  const grid = getGateGrid(built);
  const entry = getRoomIndex(built.room, built.width, built.room.entry);
  const exit = getRoomIndex(built.room, built.width, built.room.exit);
  const found = searchGrid({
    start: packGateState(grid, built.start),
    expand: (packed) => expandSteps(packed, (from, direction) => moveGates(grid, from, direction)),
    isGoal: (packed) => packed % PACK === exit,
    isOut: (packed) => packed % PACK === entry,
    whole,
  });

  if (found == null) {
    return null;
  }
  return {
    path: found.length == null ? null : readDirections(found.path),
    length: found.length,
    states: found.states,
    open: found.open,
  };
}

/** Whether the exit is reached with every gate held still, which would make the gates pointless */
function isWalkedRound(built: BuiltRoom): boolean {
  const grid = getGateGrid(built);
  const exit = getRoomIndex(built.room, built.width, built.room.exit);
  const start = packGateState(grid, built.start);
  const turns = Math.floor(start / PACK);
  const found = searchGrid({
    start,
    expand: (packed) => {
      const steps: number[] = [];

      for (const direction of DIRECTIONS) {
        const next = moveGates(grid, packed, direction);

        if (Math.floor(next / PACK) === turns) {
          steps.push(next);
        }
      }
      return steps;
    },
    isGoal: (packed) => packed % PACK === exit,
  });

  return found?.length != null;
}

/**
 * How many states a gate room has and whether a doorway can be reached
 * from every one, for tests: null past the search cap
 */
export function checkGateRoom(
  built: BuiltRoom,
): { length: number | null; states: number; open: boolean } | null {
  return searchGateRoom(built, true);
}

function solveGateRoom(built: BuiltRoom): Direction[] | null {
  return searchGateRoom(built, false)?.path ?? null;
}

function buildEmptyRoom(room: PuzzleRoom, tiles: Uint8Array, width: number): BuiltRoom {
  clearRoom(room, tiles, width);
  return {
    theme: PuzzleTheme.Gates,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: { turns: [] } satisfies GateState },
    doors: [],
    extra: { gates: [] } satisfies GateRoom,
  };
}

function buildGateRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getGateBand(depth);

  // A state packs the walker's room index into 7 bits
  if (room.w * room.h >= PACK) {
    throw new Error(`A ${room.w}x${room.h} puzzle room is too large to pack`);
  }

  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    // Each layout is drawn from an empty room and measured by the whole search
    clearRoom(room, tiles, width);

    const built = drawGateLayout(rng, room, depth, tiles, width);

    if (built == null || isWalkedRound(built)) {
      continue;
    }

    // Entered by either doorway, no turn may shut the walker in
    const found = searchGateRoom(built, true);
    const back = searchGateRoom(enterByExit(built), true);

    if (found?.open !== true || back?.open !== true || found.length == null) {
      continue;
    }

    const { length } = found;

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
    return buildEmptyRoom(room, tiles, width);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/**
 * The rows (or columns) a wall two cells thick may cross the room at,
 * with open ground on both sides and the doorways on opposite sides.
 * `along` is the doorways' place on the axis the wall crosses
 */
function findWallPlaces(span: number, entry: number, exit: number): number[] {
  const places: number[] = [];
  const low = Math.min(entry, exit);
  const high = Math.max(entry, exit);

  for (let at = 1; at + 2 < span; at++) {
    if (low <= at - 1 && high >= at + 2) {
      places.push(at);
    }
  }
  return places;
}

/**
 * Where the gaps in a wall go along its length, each three cells wide,
 * leaving rock between and beside them two cells wide or none, so the
 * rock keeps the paired-wall rule. Answers each gap's first cell
 */
function placeGaps(rng: AleaRNG, length: number, count: number): number[] | null {
  for (let tries = 0; tries < 20; tries++) {
    const gaps: number[] = [];
    let at = 0;

    for (let gap = 0; gap < count; gap++) {
      // Rock before the gap: none at the rim, else two cells or more
      const room = length - at - 3 * (count - gap) - 2 * (count - gap - 1);

      if (room < 0) {
        break;
      }

      let rock = rollBelow(rng, room + 1);

      if (rock === 1 || (gap > 0 && rock < 2)) {
        rock = gap > 0 ? 2 : 0;
      }
      gaps.push(at + rock);
      at += rock + 3;
    }

    const tail = length - at;

    if (gaps.length === count && (tail === 0 || tail >= 2)) {
      return gaps;
    }
  }
  return null;
}

/** A layout of walls and turnstiles, or null when this draw cannot hold one */
function drawGateLayout(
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

  // The wall runs across the room between the doorways, as rows or as columns
  const rows = findWallPlaces(room.h, entryY, exitY);
  const columns = findWallPlaces(room.w, entryX, exitX);
  const across = rows.length > 0 && (columns.length === 0 || rng.random() < 0.5);
  const places = across ? rows : columns;

  if (places.length === 0) {
    return null;
  }

  // Two walls deeper down, where the room holds two with open ground between
  const walls = [places[rollBelow(rng, places.length)]];

  if (depth >= 3) {
    const second: number[] = [];

    for (const place of places) {
      if (Math.abs(place - walls[0]) >= 4) {
        second.push(place);
      }
    }
    if (second.length > 0) {
      walls.push(second[rollBelow(rng, second.length)]);
    }
  }

  // Each wall is rock with gaps, and a turnstile in each gap
  const length = across ? room.w : room.h;
  const kept = findDoorwayGuard(room, width);
  const gates: RotatingGate[] = [];
  const cellAt = (along: number, at: number): number =>
    across ? (room.y + at) * width + room.x + along : (room.y + along) * width + room.x + at;

  for (const wall of walls) {
    const count = Math.min(
      GATES_MAX - gates.length,
      1 + (depth >= 2 && rng.random() < 0.5 ? 1 : 0),
    );
    const gaps = placeGaps(rng, length, count);

    if (gaps == null) {
      return null;
    }
    for (let along = 0; along < length; along++) {
      let open = false;

      for (const gap of gaps) {
        open ||= along >= gap && along < gap + 3;
      }
      if (!open) {
        tiles[cellAt(along, wall)] = FloorTile.Wall;
        tiles[cellAt(along, wall + 1)] = FloorTile.Wall;
      }
    }
    for (const gap of gaps) {
      const pivot = cellAt(gap + 1, wall + rollBelow(rng, 2));

      if (kept.has(pivot)) {
        return null;
      }
      gates.push({ pivot, arms: drawArms(rng, across ? 1 : 2) });
    }
  }

  // Arms never start on rock, a doorway or another gate's cells
  const taken = new Set<number>();

  for (const gate of gates) {
    taken.add(gate.pivot);
  }
  for (const gate of gates) {
    for (const arm of gate.arms) {
      const cell = stepInRoom(room, width, gate.pivot, arm);

      if (
        cell < 0 ||
        taken.has(cell) ||
        cell === entry ||
        cell === exit ||
        isTile(tiles, cell, FloorTile.Wall)
      ) {
        return null;
      }
      taken.add(cell);
    }
  }
  for (const gate of gates) {
    tiles[gate.pivot] = FloorTile.Gate;
  }

  const turns: number[] = [];

  for (let gate = 0; gate < gates.length; gate++) {
    turns.push(0);
  }
  return {
    theme: PuzzleTheme.Gates,
    room,
    tiles,
    width,
    start: { player: entry, extra: { turns } satisfies GateState },
    doors: [],
    extra: { gates } satisfies GateRoom,
  };
}

/**
 * A turnstile's arms: two along the wall, which close its gap, and a
 * third across it half the time. `along` is the wall's direction
 */
function drawArms(rng: AleaRNG, along: Direction): Direction[] {
  const arms: Direction[] = [along, turnBack(along)];

  if (rng.random() < 0.5) {
    arms.push(turnDirection(along, 1 + 2 * rollBelow(rng, 2)));
  }
  return arms;
}
