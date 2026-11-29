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
 * Searched as one-way links between cells. A layout is kept when its
 * shortest way rides a lane, when some lane carries the walker a good
 * deal further from the exit than a step could (a wrong choice), when
 * the shortest way is in the depth's band, and when from either doorway
 * every cell the walker can stand on still reaches a doorway: the
 * only trap is lost steps.
 */

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 300;

/** The most steps one lane must be able to add to the way still to go, for a layout to keep */
export const CONVEYORS_REGRET = 4;

export default function createConveyorsPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Conveyors,
    build: buildConveyorRoom,
    solve: solveConveyorRoom,
    band: getConveyorBand,
    step: stepConveyorRoom,
    tiles: [FloorTile.Arrow],
  };
}

/** The shortest solution a room may have at a depth: more lanes and rock lengthen the way */
function getConveyorBand(depth: number): [number, number] {
  return [7 + (depth >> 2), 18 + 3 * depth];
}

/** The lanes of a built room, on its `extra`: each arrow's floor cell, then its direction */
export interface ConveyorLanes {
  arrows: number[];
}

/** An arrow's direction by floor cell, read from the room's `extra`, cached per room */
const LANES = new WeakMap<BuiltRoom, Map<number, Direction>>();

function getLanes(built: BuiltRoom): Map<number, Direction> {
  let lanes = LANES.get(built);

  if (lanes == null) {
    lanes = new Map();
    if (hasKeys(built.extra, ['arrows']) && Array.isArray(built.extra.arrows)) {
      for (let at = 0; at + 1 < built.extra.arrows.length; at += 2) {
        lanes.set(
          Number(built.extra.arrows[at]),
          turnDirection(Number(built.extra.arrows[at + 1]), 0),
        );
      }
    }
    LANES.set(built, lanes);
  }
  return lanes;
}

/** The way the arrow on a floor cell points, or null for a cell that is not an arrow */
export function readArrowDirection(built: BuiltRoom, cell: number): Direction | null {
  return getLanes(built).get(cell) ?? null;
}

/**
 * The cells a move from `from` passes through, the last one where it
 * ends: empty against rock or the rim, one cell on plain floor, and the
 * whole ride when the cell is an arrow
 */
function walkLane(built: BuiltRoom, from: number, direction: Direction): number[] {
  const { room, tiles, width } = built;
  const lanes = getLanes(built);
  let at = stepInRoom(room, width, from, direction);

  if (at < 0 || isTile(tiles, at, FloorTile.Wall)) {
    return [];
  }

  const path = [at];

  // A belt sends the walker on until it ends; a ring of arrows stops where it closes
  for (let way = lanes.get(at); way != null; way = lanes.get(at)) {
    const next = stepInRoom(room, width, at, way);

    if (next < 0 || isTile(tiles, next, FloorTile.Wall) || path.includes(next)) {
      break;
    }
    at = next;
    path.push(at);
  }
  return path;
}

function stepConveyorRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const path = walkLane(built, state.player, direction);

  if (path.length === 0) {
    return { state, changed: [] };
  }

  const to = path[path.length - 1];

  if (path.length === 1) {
    return { state: { player: to, extra: null }, changed: [] };
  }

  // A ride: the walker faces the way of the last arrow and a follower takes the cell before
  const before = path[path.length - 2];
  const dx = (to % built.width) - (before % built.width);
  const dy = Math.floor(to / built.width) - Math.floor(before / built.width);
  let facing: Direction = 3;

  if (dy < 0) {
    facing = 0;
  } else if (dx > 0) {
    facing = 1;
  } else if (dy > 0) {
    facing = 2;
  }
  const arrival: Arrival = { facing, behind: before };

  return { state: { player: to, extra: { arrival } }, changed: [] };
}

/** The room searched cell by cell, with its rides */
function expandLanes(built: BuiltRoom): (index: number) => number[] {
  const { room, width } = built;

  return (index) =>
    expandSteps(index, (from, direction) => {
      const path = walkLane(built, getRoomCell(room, width, from), direction);

      return path.length === 0 ? from : getRoomIndex(room, width, path[path.length - 1]);
    });
}

function searchConveyorRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player),
    expand: expandLanes(built),
    isGoal: (index) => index === getRoomIndex(room, width, room.exit),
    isOut: (index) => index === getRoomIndex(room, width, room.entry),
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
  const found = searchRegret({
    start: getRoomIndex(room, width, built.start.player),
    expand: expandLanes(built),
    isGoal: (index) => index === getRoomIndex(room, width, room.exit),
  });

  return found?.length == null ? -1 : found.regret;
}

/** Whether the shortest way rides a lane, which a room with a bare walk to the exit never asks */
export function isLaneRidden(built: BuiltRoom): boolean {
  let at = built.start.player;

  for (const move of solveConveyorRoom(built) ?? []) {
    const path = walkLane(built, at, move);

    if (path.length > 1) {
      return true;
    }
    at = path[0] ?? at;
  }
  return false;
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
  return {
    theme: PuzzleTheme.Conveyors,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: { arrows } satisfies ConveyorLanes,
  };
}
