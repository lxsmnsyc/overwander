import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import {
  type Arrival,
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
  searchRegret,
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
 * Conveyors, after the Rocket Hideout. Lanes of arrow tiles run across
 * the room. A step onto an arrow does not stop: the belt carries the
 * walker along the arrows, each cell sending them on its own way, until
 * the next cell is not an arrow (they stand on it) or is rock (they
 * stand on the last arrow). The doorways are bare floor.
 *
 * Some rooms also hold spinners. A spinner turns a quarter turn
 * clockwise each time the walker lands on it, then sends them on in its
 * new direction as a lane does, so the same spinner leads somewhere
 * else on the next visit. The turns are the room's state, kept on
 * `PuzzleState.extra.turns` as two bits for each spinner.
 *
 * Searched over the walker's cell and every spinner's turn. A layout is
 * kept when its shortest way rides a lane, or turns a spinner when the
 * room holds any, when some lane carries the walker a good deal further
 * from the exit than a step could (a wrong choice), when the shortest
 * way is in the depth's band, and when from either doorway every state
 * the walker can reach still reaches a doorway: the only trap is lost
 * steps.
 */

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 300;

/** The most steps one lane must be able to add to the way still to go, for a layout to keep */
export const CONVEYORS_REGRET = 4;

/** The most spinners a room holds */
const MAX_SPINNERS = 3;

export default function createConveyorsPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Conveyors,
    build: buildConveyorRoom,
    solve: solveConveyorRoom,
    band: getConveyorBand,
    step: stepConveyorRoom,
    tiles: [FloorTile.Arrow, FloorTile.Spinner],
  };
}

/** The shortest solution a room may have at a depth: more lanes and rock lengthen the way */
function getConveyorBand(depth: number): [number, number] {
  return [7 + (depth >> 2), 18 + 3 * depth];
}

/**
 * The lanes and spinners of a built room, on its `extra`: each arrow's
 * floor cell, then its direction; each spinner's floor cell, then the
 * direction it points before it is stepped on
 */
export interface ConveyorLanes {
  arrows: number[];
  spinners?: number[];
}

interface Spinner {
  /** Which two bits of the turn code are this spinner's */
  slot: number;
  facing: Direction;
}

interface ConveyorMap {
  lanes: Map<number, Direction>;
  spinners: Map<number, Spinner>;
  /** 4 to the power of the spinner count: the turn codes a room can hold */
  codes: number;
}

/** The lanes and spinners by floor cell, read from the room's `extra`, cached per room */
const MAPS = new WeakMap<BuiltRoom, ConveyorMap>();

function getMap(built: BuiltRoom): ConveyorMap {
  let found = MAPS.get(built);

  if (found == null) {
    found = { lanes: new Map(), spinners: new Map(), codes: 1 };
    if (hasKeys(built.extra, ['arrows']) && Array.isArray(built.extra.arrows)) {
      for (let at = 0; at + 1 < built.extra.arrows.length; at += 2) {
        found.lanes.set(
          Number(built.extra.arrows[at]),
          turnDirection(Number(built.extra.arrows[at + 1]), 0),
        );
      }
    }
    if (hasKeys(built.extra, ['spinners']) && Array.isArray(built.extra.spinners)) {
      for (let at = 0; at + 1 < built.extra.spinners.length; at += 2) {
        found.spinners.set(Number(built.extra.spinners[at]), {
          slot: found.spinners.size,
          facing: turnDirection(Number(built.extra.spinners[at + 1]), 0),
        });
        found.codes *= 4;
      }
    }
    MAPS.set(built, found);
  }
  return found;
}

/** The way the arrow on a floor cell points, or null for a cell that is not an arrow */
export function readArrowDirection(built: BuiltRoom, cell: number): Direction | null {
  return getMap(built).lanes.get(cell) ?? null;
}

/** Whether a room holds any spinner */
export function hasSpinners(built: BuiltRoom): boolean {
  return getMap(built).spinners.size > 0;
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
  const spinner = getMap(built).spinners.get(cell);

  return spinner == null ? null : turnDirection(spinner.facing, (turns >> (2 * spinner.slot)) & 3);
}

/** What one move does: the cells passed through, the last where it ends, and the turns after it */
interface Ride {
  path: number[];
  turns: number;
}

/**
 * The cells a move from `from` passes through, the last one where it
 * ends: empty against rock or the rim, one cell on plain floor, and the
 * whole ride when the cell is an arrow or a spinner. A spinner turns as
 * the walker lands on it, then sends them on the way it now points
 */
function walkLane(built: BuiltRoom, from: number, direction: Direction, turns: number): Ride {
  const { room, tiles, width } = built;
  const { lanes, spinners } = getMap(built);
  let at = stepInRoom(room, width, from, direction);
  let held = turns;

  if (at < 0 || isTile(tiles, at, FloorTile.Wall)) {
    return { path: [], turns };
  }

  const path = [at];

  // A belt sends the walker on until it ends; a ring of arrows stops where it closes
  for (;;) {
    const spinner = spinners.get(at);
    let way = lanes.get(at);

    if (spinner != null) {
      const quarter = (held >> (2 * spinner.slot)) & 3;

      held = (held & ~(3 << (2 * spinner.slot))) | (((quarter + 1) & 3) << (2 * spinner.slot));
      way = turnDirection(spinner.facing, (quarter + 1) & 3);
    }
    if (way == null) {
      break;
    }

    const next = stepInRoom(room, width, at, way);

    if (next < 0 || isTile(tiles, next, FloorTile.Wall) || path.includes(next)) {
      break;
    }
    at = next;
    path.push(at);
  }
  return { path, turns: held };
}

function stepConveyorRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const before = readSpinnerTurns(state);
  const { path, turns } = walkLane(built, state.player, direction, before);

  if (path.length === 0) {
    return { state, changed: [] };
  }

  const to = path[path.length - 1];
  const held = hasSpinners(built) ? { turns } : null;
  const changed: number[] = [];

  // The spinners this move turned look different
  for (const [cell, spinner] of getMap(built).spinners) {
    if (((turns ^ before) >> (2 * spinner.slot)) & 3) {
      changed.push(cell);
    }
  }
  if (path.length === 1) {
    return { state: { player: to, extra: held }, changed };
  }

  // A ride: the walker faces the way of the last cell's push and a follower takes the cell before
  const behind = path[path.length - 2];
  const dx = (to % built.width) - (behind % built.width);
  const dy = Math.floor(to / built.width) - Math.floor(behind / built.width);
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
function expandLanes(built: BuiltRoom): (state: number) => number[] {
  const { room, width } = built;
  const { codes } = getMap(built);

  return (state) =>
    expandSteps(state, (from, direction) => {
      const index = Math.floor(from / codes);
      const ride = walkLane(
        built,
        getRoomCell(room, width, index),
        direction,
        from - index * codes,
      );

      return ride.path.length === 0
        ? from
        : getRoomIndex(room, width, ride.path[ride.path.length - 1]) * codes + ride.turns;
    });
}

function startOf(built: BuiltRoom): number {
  return (
    getRoomIndex(built.room, built.width, built.start.player) * getMap(built).codes +
    readSpinnerTurns(built.start)
  );
}

function searchConveyorRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const { codes } = getMap(built);
  const found = searchGrid({
    start: startOf(built),
    expand: expandLanes(built),
    isGoal: (state) => Math.floor(state / codes) === getRoomIndex(room, width, room.exit),
    isOut: (state) => Math.floor(state / codes) === getRoomIndex(room, width, room.entry),
    whole,
  });

  if (found == null) {
    return null;
  }
  return { path: found.length == null ? null : readDirections(found.path), open: found.open };
}

function solveConveyorRoom(built: BuiltRoom): Direction[] | null {
  return searchConveyorRoom(built, false)?.path ?? null;
}

/** The worst wrong choice a built room holds, in steps one lane adds, or -1 when the exit is not reached */
export function findConveyorRegret(built: BuiltRoom): number {
  const { room, width } = built;
  const { codes } = getMap(built);
  const found = searchRegret({
    start: startOf(built),
    expand: expandLanes(built),
    isGoal: (state) => Math.floor(state / codes) === getRoomIndex(room, width, room.exit),
  });

  return found?.length == null ? -1 : found.regret;
}

/**
 * Whether the shortest way rides a lane, which a room with a bare walk to
 * the exit never asks, and turns a spinner when the room holds any
 */
export function isLaneRidden(built: BuiltRoom): boolean {
  let at = built.start.player;
  let turns = readSpinnerTurns(built.start);
  let ridden = false;

  for (const move of solveConveyorRoom(built) ?? []) {
    const ride = walkLane(built, at, move, turns);

    ridden ||= ride.path.length > 1;
    turns = ride.turns;
    at = ride.path[ride.path.length - 1] ?? at;
  }
  return ridden && (!hasSpinners(built) || turns !== readSpinnerTurns(built.start));
}

function buildConveyorRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getConveyorBand(depth);
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    const built = drawConveyorLayout(rng, room, depth, tiles, width);

    // Entered by either doorway, every cell leads to a way out
    const found = searchConveyorRoom(built, true);
    const back = searchConveyorRoom(enterByExit(built), true);
    const length = found?.open === true ? solveConveyorRoom(built)?.length : null;

    if (
      back?.open !== true ||
      length == null ||
      !isLaneRidden(built) ||
      findConveyorRegret(built) < CONVEYORS_REGRET
    ) {
      continue;
    }
    if (length >= min && length <= max) {
      return built;
    }

    const gap = length < min ? min - length : length - max;

    if (easiest == null || gap < easiest.gap) {
      easiest = { built, saved: saveRoom(room, tiles, width), gap };
    }
  }
  if (easiest == null) {
    return drawConveyorLayout(rng, room, 0, tiles, width, 0);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/** One layout: rock off the doorways, then straight lanes of arrows laid on the open floor */
function drawConveyorLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
  lanes = 4 + (depth >> 1) + rollBelow(rng, 3),
): BuiltRoom {
  clearRoom(room, tiles, width);

  const guard = findDoorwayGuard(room, width);

  scatterRock(
    rng,
    room,
    tiles,
    width,
    lanes === 0 ? 0 : 2 + (depth >> 1) + rollBelow(rng, 3),
    guard,
  );

  const arrows: number[] = [];

  for (let lane = 0; lane < lanes; lane++) {
    const direction = turnDirection(rollBelow(rng, 4), 0);
    const length = 2 + rollBelow(rng, 5);
    let at = getRoomCell(room, width, rollBelow(rng, room.w * room.h));
    const laid: number[] = [];

    // A lane runs straight from its start until the floor is not free
    for (let cell = 0; cell < length; cell++) {
      if (at < 0 || guard.has(at) || !isTile(tiles, at, FloorTile.Floor)) {
        break;
      }
      laid.push(at);
      at = stepInRoom(room, width, at, direction);
    }
    if (laid.length < 2) {
      continue;
    }
    for (const cell of laid) {
      tiles[cell] = FloorTile.Arrow;
      arrows.push(cell, direction);
    }
  }

  // Spinners stand on free floor off the lanes, on about half the layouts that have lanes
  const spinners: number[] = [];

  for (
    let count = lanes > 0 && rollBelow(rng, 2) === 0 ? 1 + rollBelow(rng, MAX_SPINNERS) : 0;
    count > 0;
    count--
  ) {
    const cell = getRoomCell(room, width, rollBelow(rng, room.w * room.h));
    const facing = rollBelow(rng, 4);

    if (cell >= 0 && !guard.has(cell) && isTile(tiles, cell, FloorTile.Floor)) {
      tiles[cell] = FloorTile.Spinner;
      spinners.push(cell, facing);
    }
  }
  return {
    theme: PuzzleTheme.Conveyors,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: spinners.length === 0 ? null : { turns: 0 } },
    doors: [],
    extra: (spinners.length === 0 ? { arrows } : { arrows, spinners }) satisfies ConveyorLanes,
  };
}
