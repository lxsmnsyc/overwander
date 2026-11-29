import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import {
  clearRoom,
  enterByExit,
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
 * Barrier switches, after the Sunyshore Gym. The room holds two sets of
 * barriers, A and B, and one set stands open at a time: the open set can
 * be walked through and the other is solid. Stepping onto a switch opens
 * the set that was shut and shuts the one that was open. The walker
 * starts with A open.
 *
 * Searched over the walker's cell and which set is open. A layout is
 * kept when its shortest way flips a switch, when the way in is not the
 * way out (some single step costs the walker a good deal more than it
 * gains: a switch flipped at the wrong time), when the shortest way is
 * in the depth's band, and when from either doorway every state still
 * reaches a doorway.
 */

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 500;

/** The most steps one move must be able to add to the way still to go, for a layout to keep */
export const BARRIERS_REGRET = 3;

/** The walker's own state in a barrier room, kept on `PuzzleState.extra` */
export interface BarrierState {
  /** The set standing open: 0 for the A barriers, 1 for the B ones */
  open: 0 | 1;
}

export default function createBarriersPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Barriers,
    build: buildBarrierRoom,
    solve: solveBarrierRoom,
    band: getBarrierBand,
    step: stepBarrierRoom,
    tiles: [FloorTile.BarrierA, FloorTile.BarrierB, FloorTile.Toggle],
  };
}

/** The shortest solution a room may have at a depth: more barriers and switches lengthen the way */
function getBarrierBand(depth: number): [number, number] {
  return [9 + (depth >> 1), 24 + 3 * depth];
}

/** What a walker's state holds: the set open; a state not yet stepped has A open */
export function readBarrierState(state: PuzzleState | null): BarrierState {
  if (state != null && hasKeys(state.extra, ['open'])) {
    return { open: state.extra.open === 1 ? 1 : 0 };
  }
  return { open: 0 };
}

/** Whether a floor cell is a barrier that is shut with `open` standing open */
export function isBarrierShut(tiles: Uint8Array, cell: number, open: 0 | 1): boolean {
  return isTile(tiles, cell, open === 0 ? FloorTile.BarrierB : FloorTile.BarrierA);
}

/** The walker's state when it stands on a barrier that has just shut: back on a doorway, never stuck */
export function settleBarrierState(built: BuiltRoom, state: PuzzleState): PuzzleState {
  const { open } = readBarrierState(state);

  if (!isBarrierShut(built.tiles, state.player, open)) {
    return state;
  }
  return { player: built.room.entry, extra: { open } satisfies BarrierState };
}

/** Every barrier cell of the room, for the look a flip changes */
function findBarrierCells(built: BuiltRoom): number[] {
  const { room, tiles, width } = built;
  const cells: number[] = [];

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.BarrierA) || isTile(tiles, cell, FloorTile.BarrierB)) {
      cells.push(cell);
    }
  }
  return cells;
}

/**
 * Where a move from (cell, open set) ends: the same state against rock,
 * the rim or a shut barrier, the next cell on open ground, and the
 * flipped set on a switch
 */
function moveOnBarriers(
  built: BuiltRoom,
  from: number,
  open: 0 | 1,
  direction: Direction,
): { cell: number; open: 0 | 1 } {
  const { room, tiles, width } = built;
  const to = stepInRoom(room, width, from, direction);

  if (to < 0 || isTile(tiles, to, FloorTile.Wall) || isBarrierShut(tiles, to, open)) {
    return { cell: from, open };
  }
  if (isTile(tiles, to, FloorTile.Toggle)) {
    return { cell: to, open: open === 0 ? 1 : 0 };
  }
  return { cell: to, open };
}

function stepBarrierRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const held = readBarrierState(state);
  const next = moveOnBarriers(built, state.player, held.open, direction);

  if (next.cell === state.player) {
    return { state, changed: [] };
  }

  const flipped = next.open !== held.open;
  const moved: PuzzleState = {
    player: next.cell,
    extra: { open: next.open } satisfies BarrierState,
  };

  return {
    state: settleBarrierState(built, moved),
    changed: flipped ? [...findBarrierCells(built), next.cell] : [],
  };
}

/** The room searched over (cell, open set), numbered as the room index times two, plus the set */
function expandBarriers(built: BuiltRoom): (state: number) => number[] {
  const { room, width } = built;

  return (state) => {
    const states: number[] = [];

    for (const direction of [0, 1, 2, 3] as const) {
      const next = moveOnBarriers(
        built,
        getRoomCell(room, width, state >> 1),
        (state & 1) === 1 ? 1 : 0,
        direction,
      );

      states.push(getRoomIndex(room, width, next.cell) * 2 + next.open);
    }
    return states;
  };
}

function searchBarrierRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player) * 2 + readBarrierState(built.start).open,
    expand: expandBarriers(built),
    isGoal: (state) => state >> 1 === getRoomIndex(room, width, room.exit),
    isOut: (state) => state >> 1 === getRoomIndex(room, width, room.entry),
    whole,
  });

  if (found == null) {
    return null;
  }
  return { path: found.length == null ? null : readDirections(found.path), open: found.open };
}

function solveBarrierRoom(built: BuiltRoom): Direction[] | null {
  return searchBarrierRoom(built, false)?.path ?? null;
}

/** The worst wrong choice a built room holds, in steps one move adds, or -1 when the exit is not reached */
export function findBarrierRegret(built: BuiltRoom): number {
  const { room, width } = built;
  const found = searchRegret({
    start: getRoomIndex(room, width, built.start.player) * 2 + readBarrierState(built.start).open,
    expand: expandBarriers(built),
    isGoal: (state) => state >> 1 === getRoomIndex(room, width, room.exit),
  });

  return found?.length == null ? -1 : found.regret;
}

/** Whether the shortest way steps on a switch, which a room with an open way to the exit never asks */
export function isSwitchFlipped(built: BuiltRoom): boolean {
  let state = built.start;

  for (const move of solveBarrierRoom(built) ?? []) {
    const step = stepBarrierRoom(built, state, move);

    if (step.changed.length > 0) {
      return true;
    }
    state = step.state;
  }
  return false;
}

function buildBarrierRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getBarrierBand(depth);
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    const built = drawBarrierLayout(rng, room, depth, tiles, width);

    // Entered by either doorway, every state leads to a way out
    const found = searchBarrierRoom(built, true);
    const back = searchBarrierRoom(enterByExit(built), true);
    const length = found?.open === true ? solveBarrierRoom(built)?.length : null;

    if (
      back?.open !== true ||
      length == null ||
      !isSwitchFlipped(built) ||
      findBarrierRegret(built) < BARRIERS_REGRET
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
    return drawBarrierLayout(rng, room, 0, tiles, width, 0);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/**
 * One layout: rock off the doorways, then lines of barriers (each line
 * one set), then switches on open floor
 */
function drawBarrierLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
  lines = 3 + (depth >> 1) + rollBelow(rng, 2),
): BuiltRoom {
  clearRoom(room, tiles, width);

  const guard = findDoorwayGuard(room, width);
  const rocks = lines === 0 ? 0 : 1 + rollBelow(rng, 2 + (depth >> 2));

  scatterRock(rng, room, tiles, width, rocks, guard);

  // A line of barriers runs straight, one cell thick, across part of the room
  for (let line = 0; line < lines; line++) {
    const across = rng.random() < 0.5;
    const tile = line === 0 || rng.random() < 0.5 ? FloorTile.BarrierB : FloorTile.BarrierA;
    const length = 3 + rollBelow(rng, (across ? room.w : room.h) - 2);
    let at = getRoomCell(room, width, rollBelow(rng, room.w * room.h));

    for (let cell = 0; cell < length; cell++) {
      if (at < 0 || guard.has(at) || !isTile(tiles, at, FloorTile.Floor)) {
        break;
      }
      tiles[at] = tile;
      at = stepInRoom(room, width, at, across ? 1 : 2);
    }
  }

  // Switches stand on open floor, a few of them
  const open: number[] = [];

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.Floor) && !guard.has(cell)) {
      open.push(cell);
    }
  }
  for (let count = lines === 0 ? 0 : 2 + rollBelow(rng, 2); count > 0 && open.length > 0; count--) {
    tiles[open[rollBelow(rng, open.length)]] = FloorTile.Toggle;
  }
  return {
    theme: PuzzleTheme.Barriers,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: { open: 0 } satisfies BarrierState },
    doors: [],
    extra: null,
  };
}
