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
  enterByExit,
  expandSteps,
  findDoorwayGuard,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  isRoomJoined,
  layWallBand,
  readDirections,
  restoreRoom,
  rollBelow,
  saveRoom,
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
 * Warp pads, after Silph Co. and the Mossdeep Gym. Rock cuts the room
 * into islands, and the doorways stand on different ones. A pad carries
 * the walker to another pad the moment they step onto it, and landing
 * does not set the pad off: the walker steps off and on again to use
 * the one they landed on. Each pad leads to one pad, a few of them back
 * to where the walker came from, so the pad network is the puzzle.
 *
 * A layout is kept when its shortest way is in the depth's band, when
 * some single pad costs the walker a good deal more than it gains (a
 * wrong choice), and when from either doorway every cell the walker can
 * stand on still reaches a doorway: a pad that leads back always lets
 * the walker out again, so the only trap is lost steps.
 */

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 400;

/** The most steps one pad must be able to add to the way still to go, for a layout to keep */
export const PADS_REGRET = 4;

/** Most bands of rock laid trying to cut the doorways apart */
const CUTS_MAX = 8;

export default function createPadsPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Pads,
    build: buildPadRoom,
    solve: solvePadRoom,
    band: getPadBand,
    step: stepPadRoom,
    tiles: [FloorTile.Pad],
  };
}

/** The shortest solution a room may have at a depth: more pads and islands lengthen the way */
function getPadBand(depth: number): [number, number] {
  return [6 + (depth >> 2), 20 + 3 * depth];
}

/** Where each pad leads, as floor cells: pad, then its destination, for every pad */
export interface PadLinks {
  links: number[];
}

/** The pad table of a built room, as pairs of floor cells read from its `extra` */
export function readPadLinks(built: BuiltRoom): Map<number, number> {
  const table = new Map<number, number>();
  const { extra } = built;

  if (hasKeys(extra, ['links']) && Array.isArray(extra.links)) {
    for (let at = 0; at + 1 < extra.links.length; at += 2) {
      table.set(Number(extra.links[at]), Number(extra.links[at + 1]));
    }
  }
  return table;
}

const TABLES = new WeakMap<BuiltRoom, Map<number, number>>();

function getPadTable(built: BuiltRoom): Map<number, number> {
  let table = TABLES.get(built);

  if (table == null) {
    table = readPadLinks(built);
    TABLES.set(built, table);
  }
  return table;
}

/**
 * Where a move from a floor cell ends: the cell itself against rock or
 * the rim, the next cell on plain floor, and the far pad when the next
 * cell is a pad
 */
function moveOnPads(built: BuiltRoom, from: number, direction: Direction): number {
  const { room, tiles, width } = built;
  const to = stepInRoom(room, width, from, direction);

  if (to < 0 || isTile(tiles, to, FloorTile.Wall)) {
    return from;
  }
  return isTile(tiles, to, FloorTile.Pad) ? (getPadTable(built).get(to) ?? to) : to;
}

/** The cell a follower stands on after a landing: a plain open neighbour, the back one first */
function findLandingBehind(built: BuiltRoom, landed: number, direction: Direction): number {
  const { room, tiles, width } = built;
  const around: Direction[] = [turnBack(direction), 0, 1, 2, 3];

  for (const side of around) {
    const next = stepInRoom(room, width, landed, side);

    if (next >= 0 && isTile(tiles, next, FloorTile.Floor)) {
      return next;
    }
  }
  return landed;
}

function stepPadRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const to = moveOnPads(built, state.player, direction);

  if (to === state.player) {
    return { state, changed: [] };
  }

  // A landing is a jump: the walk's facing and a follower's cell come from the landing
  const next = stepInRoom(built.room, built.width, state.player, direction);

  if (to === next) {
    return { state: { player: to, extra: null }, changed: [] };
  }

  const arrival: Arrival = { facing: direction, behind: findLandingBehind(built, to, direction) };

  return { state: { player: to, extra: { arrival } }, changed: [] };
}

/** The room searched cell by cell: the shortest way through and whether no cell is a dead end */
function searchPadRoom(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player),
    expand: (index) =>
      expandSteps(index, (from, direction) =>
        getRoomIndex(room, width, moveOnPads(built, getRoomCell(room, width, from), direction)),
      ),
    isGoal: (index) => index === exit,
    isOut: (index) => index === entry,
    whole,
  });

  if (found == null) {
    return null;
  }
  return { path: found.length == null ? null : readDirections(found.path), open: found.open };
}

function solvePadRoom(built: BuiltRoom): Direction[] | null {
  return searchPadRoom(built, false)?.path ?? null;
}

/** The worst wrong choice a built room holds, in steps one pad adds, or -1 when the search runs away */
export function findPadRegret(built: BuiltRoom): number {
  const { room, width } = built;
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchRegret({
    start: getRoomIndex(room, width, built.start.player),
    expand: (index) =>
      expandSteps(index, (from, direction) =>
        getRoomIndex(room, width, moveOnPads(built, getRoomCell(room, width, from), direction)),
      ),
    isGoal: (index) => index === exit,
  });

  return found?.length == null ? -1 : found.regret;
}

function buildPadRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getPadBand(depth);
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    const built = drawPadLayout(rng, room, depth, tiles, width);

    if (built == null) {
      continue;
    }

    // Entered by either doorway, every cell leads to a way out
    const found = searchPadRoom(built, true);
    const back = searchPadRoom(enterByExit(built), true);
    const length = found?.open === true ? solvePadRoom(built)?.length : null;

    if (back?.open !== true || length == null || findPadRegret(built) < PADS_REGRET) {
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
    return drawPlainPads(room, tiles, width);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/** A room with no pad and no rock, kept for when no layout was ever solvable */
function drawPlainPads(room: PuzzleRoom, tiles: Uint8Array, width: number): BuiltRoom {
  clearRoom(room, tiles, width);
  return makePadRoom(room, tiles, width, []);
}

function makePadRoom(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  links: number[],
): BuiltRoom {
  return {
    theme: PuzzleTheme.Pads,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: { links } satisfies PadLinks,
  };
}

/**
 * One layout: bands of rock laid until the doorways stand on different
 * islands, pads put on the open cells, and each pad linked to another
 */
function drawPadLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom | null {
  clearRoom(room, tiles, width);

  const guard = findDoorwayGuard(room, width);
  let cut = false;

  for (let bands = 0; bands < CUTS_MAX && !cut; bands++) {
    layWallBand(rng, room, tiles, width, guard);
    cut = !isRoomJoined(room, tiles, width, room.entry, room.exit);
  }
  if (!cut) {
    return null;
  }

  // The open cells a pad may stand on, kept apart from one another and from the doorways
  const open: number[] = [];

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.Floor) && !guard.has(cell)) {
      open.push(cell);
    }
  }

  const pads: number[] = [];
  const count = 4 + (depth >> 1) + rollBelow(rng, 3);

  for (let tries = 0; tries < count * 8 && pads.length < count && open.length > 0; tries++) {
    const cell = open[rollBelow(rng, open.length)];
    let apart = !pads.includes(cell);

    for (const pad of pads) {
      apart &&=
        Math.abs((pad % width) - (cell % width)) +
          Math.abs(Math.floor(pad / width) - Math.floor(cell / width)) >
        1;
    }
    if (apart) {
      pads.push(cell);
    }
  }
  if (pads.length < 3) {
    return null;
  }

  // Each pad leads to another, drawn at random
  const links: number[] = [];

  for (const pad of pads) {
    let to = pad;

    while (to === pad) {
      to = pads[rollBelow(rng, pads.length)];
    }
    links.push(pad, to);
  }
  for (const pad of pads) {
    tiles[pad] = FloorTile.Pad;
  }
  return makePadRoom(room, tiles, width, links);
}
