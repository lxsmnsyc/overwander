import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  moveCell,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
import type { Rect } from '../floor';
import { type Arrival, hasKeys, stepInRoom } from '../grid-search';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  PuzzleTheme,
  type PuzzleWing,
  type WingRoom,
  searchRoom,
} from './index';

/**
 * Clue rooms, after the Lost Cave. The floor is a chain of sealed rooms
 * with no corridors. Each room has four exits, a pad at the middle of
 * each side, and every exit warps the walker. The rocks standing in a
 * room read as a clock face and name the right exit: 3 rocks east, 6
 * south, 9 west, 12 north. The right exit leads on to the next room of
 * the chain, and the last one to the stairs room. The exit opposite it
 * leads to a dead end of the room's own (a stash or a foe), which leads
 * back. The two side exits return the walker to the first room.
 *
 * The entry room is a lobby with one pad into the first room of the
 * chain. It is too small for twelve rocks, and a walker sent back lands
 * in the first clue room, so the lobby is never revisited.
 *
 * A walker lands just inside the side opposite the exit they took, as if
 * walking out of a passage. A wrong exit lands on the cell the lobby's pad
 * lands on, the start of the chain. A dead end's pad lands beside the exit
 * the walker left by.
 *
 * No room has a corridor, a door or a gap in its walls, so the only way
 * on is the right exit of each room in turn.
 */

/** The rocks that name each way, indexed by direction: north 12, east 3, south 6, west 9 */
const CLOCK: readonly number[] = [12, 3, 6, 9];

/** How many rocks a room holds for its right exit */
export function getClueRocks(direction: Direction): number {
  return CLOCK[direction];
}

/** Rooms in the chain at a depth: 3 at depth 0 up to 7 at depth 7 */
function getChainRooms(depth: number): number {
  return 3 + Math.ceil(Math.max(depth, 0) / 2);
}

/** The shortest way a wing may have: a few steps in every room of the chain, the lobby and the stairs room */
function getClueBand(depth: number): [number, number] {
  const rooms = getChainRooms(depth) + 1;

  return [3 * rooms, 24 * rooms];
}

/** Placements of the rocks tried in a room, for each spacing, before the rocks may stand closer */
const ROCK_TRIES = 60;

/** Every side of a room, which each carries an exit */
const SIDES: readonly Direction[] = [0, 1, 2, 3];

/** One room of the chain as it was built */
export interface ClueRoom {
  /** The room's id in the wing */
  room: number;
  /** The way the rocks name */
  right: Direction;
  /** The id of the dead end behind the exit opposite the right one */
  end: number;
  /** The cells of the room's rocks */
  rocks: number[];
}

/** What a wing was built with: the chain in order, and every pad with where it lands */
export interface ClueChain {
  rooms: ClueRoom[];
  links: number[];
}

export default function createCluePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Clues,
    build: buildOpenRoom,
    solve: solveClues,
    band: getClueBand,
    step: stepClueRoom,
    tiles: [FloorTile.Pad, FloorTile.Stone],
    size: [10, 12, 9, 10],
    wing: {
      rooms: getChainRooms,
      deadEnds: getChainRooms,
      build: buildClueWing,
    },
  };
}

function isClueChain(value: unknown): value is ClueChain {
  return (
    hasKeys(value, ['rooms', 'links']) && Array.isArray(value.rooms) && Array.isArray(value.links)
  );
}

/** The chain a built wing holds; throws for a room built without one */
export function readClueChain(built: BuiltRoom): ClueChain {
  if (!isClueChain(built.extra)) {
    throw new Error('not a clue wing');
  }
  return built.extra;
}

/** Every rock of a built wing, which the board stands up as loose boulders */
export function findClueRocks(built: BuiltRoom): number[] {
  const rocks: number[] = [];

  for (const room of readClueChain(built).rooms) {
    rocks.push(...room.rocks);
  }
  return rocks;
}

const TABLES = new WeakMap<BuiltRoom, Map<number, number>>();

/** Where each pad lands, read once from the built room */
export function readClueLinks(built: BuiltRoom): Map<number, number> {
  let table = TABLES.get(built);

  if (table == null) {
    table = new Map<number, number>();

    const { links } = readClueChain(built);

    for (let at = 0; at + 1 < links.length; at += 2) {
      table.set(links[at], links[at + 1]);
    }
    TABLES.set(built, table);
  }
  return table;
}

/** The cell of a room's pad on one side: the middle of that side */
export function findClueExit(room: Rect, direction: Direction, width: number): number {
  const centreX = room.x + (room.w >> 1);
  const centreY = room.y + (room.h >> 1);

  if (direction === 0) {
    return room.y * width + centreX;
  }
  if (direction === 2) {
    return (room.y + room.h - 1) * width + centreX;
  }
  return centreY * width + (direction === 1 ? room.x + room.w - 1 : room.x);
}

/**
 * Where a walker lands after an exit that leaves by `direction`: one cell inside the pad on the
 * side facing back, as if walking out of a passage. The cell is on the line to that pad, which
 * rocks never stand on, and is never a pad.
 */
export function findClueArrival(room: Rect, side: Direction, width: number): number {
  return moveCell(findClueExit(room, side, width), turnBack(side), width);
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

function stepClueRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, tiles, width } = built;
  const next = stepInRoom(room, width, state.player, direction);

  // Rock, a rock tile and the rim stop the walker
  if (next < 0 || isTile(tiles, next, FloorTile.Wall) || isTile(tiles, next, FloorTile.Stone)) {
    return { state, changed: [] };
  }

  // A pad warps at once, and the landing does not set a pad off
  const landing = isTile(tiles, next, FloorTile.Pad) ? readClueLinks(built).get(next) : undefined;

  if (landing == null) {
    return { state: { player: next, extra: null }, changed: [] };
  }

  const arrival: Arrival = {
    facing: direction,
    behind: findLandingBehind(built, landing, direction),
  };

  return { state: { player: landing, extra: { arrival } }, changed: [] };
}

/** The shortest walk from the entry to the stairs, through the theme's own step */
function solveClues(built: BuiltRoom): Direction[] | null {
  return searchRoom(built, stepClueRoom, (state) => String(state.player));
}

function makeClueRoom(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  chain: ClueChain,
): BuiltRoom {
  return {
    theme: PuzzleTheme.Clues,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: chain,
  };
}

/** An open room with no pad, for the room-level build a floor-level theme never draws a floor from */
function buildOpenRoom(
  _rng: AleaRNG,
  room: PuzzleRoom,
  _depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return makeClueRoom(room, tiles, width, { rooms: [], links: [] });
}

/** A shuffled copy, drawn from the rng */
function shuffleCopy<Item>(rng: AleaRNG, items: readonly Item[]): Item[] {
  const order = [...items];

  for (let at = order.length - 1; at > 0; at--) {
    const other = Math.floor(rng.random() * (at + 1));

    [order[at], order[other]] = [order[other], order[at]];
  }
  return order;
}

/**
 * `count` cells of a room for rocks. They keep a cell clear of the room's
 * sides and off the lines from the middle to each pad, so no rock touches
 * a wall or blocks an exit. They stand apart, with no two touching, and
 * only when no draw fits that way may two touch along a side.
 */
function pickRockCells(rng: AleaRNG, room: Rect, width: number, count: number): number[] {
  const centreX = room.x + (room.w >> 1);
  const centreY = room.y + (room.h >> 1);
  const open: number[] = [];

  // Cells a rock may take: inside a margin of one cell, and off the cross through the middle
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      if (x !== centreX && y !== centreY) {
        open.push(y * width + x);
      }
    }
  }

  // Spacing 2 keeps rocks off each other's corners as well; 1 only off their sides
  let best: number[] = [];

  for (const spacing of [2, 1]) {
    for (let tries = 0; tries < ROCK_TRIES; tries++) {
      const rocks: number[] = [];

      for (const cell of shuffleCopy(rng, open)) {
        let apart = true;

        for (const rock of rocks) {
          const across = Math.abs((cell % width) - (rock % width));
          const down = Math.abs(Math.floor(cell / width) - Math.floor(rock / width));

          apart &&= spacing === 2 ? Math.max(across, down) >= 2 : across + down >= 2;
        }
        if (apart && rocks.length < count) {
          rocks.push(cell);
        }
      }
      if (rocks.length === count) {
        return rocks;
      }
      best = rocks.length > best.length ? rocks : best;
    }
  }
  return best;
}

/** A side of a room, drawn at random */
function drawSide(rng: AleaRNG): Direction {
  return SIDES[Math.floor(rng.random() * SIDES.length)];
}

/**
 * The wing. The lobby's one pad leads to the first clue room. In each
 * clue room the right exit leads to the next, the last to the stairs
 * room, the exit opposite the right one to the room's own dead end, whose
 * one pad leads back, and the two side exits back to the first room.
 * Dead ends go to the clue rooms in a random order.
 */
function buildClueWing(
  rng: AleaRNG,
  wing: PuzzleWing,
  _depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  // The rooms by kind: `drawWing` lists the entry, the exit, then the rest
  const chain: WingRoom[] = [];
  const ends: WingRoom[] = [];

  for (const room of wing.rooms) {
    if (room.role === 'puzzle') {
      chain.push(room);
    } else if (room.role === 'stash' || room.role === 'fight') {
      ends.push(room);
    }
  }

  // A clue room without a dead end of its own cannot be built: the floor is drawn again
  if (ends.length !== chain.length || chain.length === 0) {
    return makeClueRoom(wing, tiles, width, { rooms: [], links: [] });
  }

  // Each clue room gets a dead end of its own, in a random order
  const hosts = shuffleCopy(rng, ends);

  const links: number[] = [];
  const rooms: ClueRoom[] = [];
  // The chain's start cell: where the lobby's pad lands, just inside the opposite side of clue room 1
  const lobby = wing.rooms[0];
  const lobbySide = drawSide(rng);
  const first = findClueArrival(chain[0], turnBack(lobbySide), width);

  for (const [at, room] of chain.entries()) {
    const right = drawSide(rng);
    const rocks = pickRockCells(rng, room, width, getClueRocks(right));

    // A room the rocks do not fit in cannot be read: the floor is drawn again
    if (rocks.length !== getClueRocks(right)) {
      return makeClueRoom(wing, tiles, width, { rooms: [], links: [] });
    }
    for (const cell of rocks) {
      tiles[cell] = FloorTile.Stone;
    }

    const end = hosts[at];
    const nextRoom = at + 1 < chain.length ? chain[at + 1] : wing.rooms[1];

    // The pads: right to the next room, the opposite to the dead end, the sides back to the first room
    for (const direction of SIDES) {
      const pad = findClueExit(room, direction, width);

      tiles[pad] = FloorTile.Pad;
      if (direction === right) {
        links.push(pad, findClueArrival(nextRoom, turnBack(direction), width));
      } else if (direction === turnBack(right)) {
        const side = turnBack(direction);
        const door = findClueExit(end, side, width);

        // The dead end's pad stands on the side that faces back, and the walker lands one cell in from it
        tiles[door] = FloorTile.Pad;
        links.push(pad, moveCell(door, direction, width));
        links.push(door, findClueArrival(room, direction, width));
      } else {
        links.push(pad, first);
      }
    }
    rooms.push({ room: room.id, right, end: end.id, rocks });
  }

  // The lobby: one pad on a side drawn at random, into the first clue room
  const lobbyPad = findClueExit(lobby, lobbySide, width);

  tiles[lobbyPad] = FloorTile.Pad;
  links.push(lobbyPad, first);
  return makeClueRoom(wing, tiles, width, { rooms, links });
}
