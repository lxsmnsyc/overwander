import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
import { type Arrival, hasKeys, stepInRoom } from '../grid-search';
import { drawTree } from '../puzzle-tree';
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
 * Warp pads, after Silph Co. The floor is the puzzle: sealed rooms with
 * no corridors, joined only by pairs of pads, one pad in each room of
 * the pair. The rooms form a tree rooted at the entry room. One chain of
 * pairs, down the tree's spine, reaches the stairs room, and the stairs
 * room has one pad. Every other pair leads to a dead end (a stash, a
 * horde or a trainer) or to a room that only leads back, so a wrong
 * choice costs the walk there and back.
 *
 * A pad carries the walker to its partner the moment they step onto it,
 * and landing does not set the partner off: the walker steps off and on
 * again to go back. Every pair works both ways, so no state is cut off
 * from the doorways.
 */

/** Rooms of the tree's spine between the entry room and the stairs room: the way takes this many plus one pads */
function getSpineRooms(depth: number): number {
  if (depth < 1) {
    return 0;
  }
  if (depth < 3) {
    return 1;
  }
  if (depth < 5) {
    return 2;
  }
  return depth < 7 ? 3 : 4;
}

/** Rooms off the spine that hold pads of their own: decoys the walker can wander into */
function getSideRooms(depth: number): number {
  return 1 + (depth >> 1);
}

/** Trees drawn before one that fits the rooms is kept */
const TREE_TRIES = 40;

/** Pad placements tried in a room before the pads may stand closer */
const PAD_TRIES = 48;

export default function createPadsPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Pads,
    build: buildOpenRoom,
    solve: solvePads,
    band: getPadBand,
    step: stepPadRoom,
    tiles: [FloorTile.Pad],
    wing: {
      rooms: (depth) => getSpineRooms(depth) + getSideRooms(depth),
      build: buildPadWing,
    },
  };
}

/** The shortest solution a wing may have at a depth: a pad and a walk for each room on the way */
function getPadBand(depth: number): [number, number] {
  return [getSpineRooms(depth) + 1, 80 * (getSpineRooms(depth) + 2)];
}

/** Where each pad leads, as floor cells: pad, then its destination, for every pad, both ways of each pair */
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

/** The shortest walk from the entry to the stairs, through the theme's own step */
function solvePads(built: BuiltRoom): Direction[] | null {
  return searchRoom(built, stepPadRoom, (state) => String(state.player));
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

/** How many children each node of a tree given as parents has */
function countChildren(parent: number[]): number[] {
  const counts = new Array<number>(parent.length).fill(0);

  for (const host of parent) {
    if (host >= 0) {
      counts[host]++;
    }
  }
  return counts;
}

/** The most pads a room holds: a small room fits three, a larger one a pad per seven cells */
function getPadCapacity(room: WingRoom): number {
  return Math.max(3, Math.floor((room.w * room.h) / 7));
}

/**
 * The tree of rooms as each node's parent. Node 0 is the entry room, the
 * spine runs on to the stairs room, then come the side rooms with pads
 * of their own, then the dead ends. Drawn again until no room holds more
 * pads than it fits and at least two rooms off the way are dead ends;
 * null when no draw fits, so the floor is drawn again.
 */
function drawRoomTree(
  rng: AleaRNG,
  rooms: WingRoom[],
  spine: number,
  sides: number,
  ends: number,
): number[] | null {
  for (let tries = 0; tries < TREE_TRIES; tries++) {
    const parent = [...drawTree(rng, { spine, branches: sides, leaves: ends }).parent];
    const counts = countChildren(parent);

    // A side room with nothing under it adopts a dead end from a host that keeps another child
    for (let node = spine; node < spine + sides; node++) {
      for (let end = spine + sides; counts[node] === 0 && end < parent.length; end++) {
        const host = parent[end];

        if (host < spine || counts[host] > 1) {
          counts[host]--;
          counts[node]++;
          parent[end] = node;
        }
      }
    }

    // Count the dead ends off the way, and check every room holds its pads
    let leaves = 0;
    let fits = true;

    for (let node = 0; node < rooms.length; node++) {
      leaves += node !== spine - 1 && counts[node] === 0 ? 1 : 0;
      fits &&= counts[node] + (node > 0 ? 1 : 0) <= getPadCapacity(rooms[node]);
    }
    if (fits && leaves >= 2) {
      return parent;
    }
  }
  return null;
}

/** The distance in steps between two cells of the floor, ignoring rock */
function measureCells(one: number, two: number, width: number): number {
  return (
    Math.abs((one % width) - (two % width)) +
    Math.abs(Math.floor(one / width) - Math.floor(two / width))
  );
}

/** Whether the plain cells of a room, the pads left out, form one piece the walker can cross */
function isRoomOpen(room: WingRoom, tiles: Uint8Array, width: number, pads: number[]): boolean {
  const free = new Set<number>();

  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (!pads.includes(y * width + x)) {
        free.add(y * width + x);
      }
    }
  }

  // A flood from one plain cell reaches every other
  const [first] = free;
  const area: PuzzleRoom = {
    x: room.x,
    y: room.y,
    w: room.w,
    h: room.h,
    entry: first,
    exit: first,
  };
  const seen = new Set<number>([first]);
  const queue = [first];

  for (let head = 0; head < queue.length; head++) {
    for (const side of [0, 1, 2, 3] as Direction[]) {
      const next = stepInRoom(area, width, queue[head], side);

      if (free.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen.size === free.size && !isTile(tiles, first, FloorTile.Wall);
}

/**
 * `count` cells of a room for its pads, none on or beside a kept cell,
 * as far apart as the room allows: at least four steps, then three,
 * then two. Null when the room cannot hold them.
 */
function pickPadCells(
  rng: AleaRNG,
  room: WingRoom,
  count: number,
  tiles: Uint8Array,
  width: number,
): number[] | null {
  const open: number[] = [];

  // Cells a pad may take: not kept and not beside a kept cell, so the stairs and stashes stay open
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const cell = y * width + x;
      let near = false;

      for (const kept of room.keep) {
        near ||= measureCells(cell, kept, width) <= 1;
      }
      if (!near) {
        open.push(cell);
      }
    }
  }
  for (const apart of [4, 3, 2]) {
    for (let tries = 0; tries < PAD_TRIES; tries++) {
      // A shuffle of the open cells, taken in turn while each stands far enough from the pads so far
      const order = [...open];

      for (let at = order.length - 1; at > 0; at--) {
        const other = Math.floor(rng.random() * (at + 1));

        [order[at], order[other]] = [order[other], order[at]];
      }

      const pads: number[] = [];

      for (const cell of order) {
        let far = true;

        for (const pad of pads) {
          far &&= measureCells(cell, pad, width) >= apart;
        }
        if (far && pads.length < count) {
          pads.push(cell);
        }
      }
      if (pads.length === count && isRoomOpen(room, tiles, width, pads)) {
        return pads;
      }
    }
  }
  return null;
}

/**
 * The wing: rooms as the nodes of a tree rooted at the entry room, a
 * pair of pads on each edge. The spine's pairs are the only way to the
 * stairs room; every other pair leads to a dead end or a room that
 * leads back.
 */
function buildPadWing(
  rng: AleaRNG,
  wing: PuzzleWing,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  // The rooms by kind: the theme's own, and the dead ends that hold a stash or a foe
  const puzzles: WingRoom[] = [];
  const ends: WingRoom[] = [];

  for (const room of wing.rooms) {
    if (room.role === 'puzzle') {
      puzzles.push(room);
    } else if (room.role === 'stash' || room.role === 'fight') {
      ends.push(room);
    }
  }

  // The nodes in the tree's order: spine (entry, rooms on the way, stairs), side rooms, dead ends
  // `drawWing` lists its rooms as entry, exit, then the rest
  const onWay = Math.min(getSpineRooms(depth), puzzles.length);
  const nodes: WingRoom[] = [wing.rooms[0], ...puzzles.slice(0, onWay), wing.rooms[1]];

  nodes.push(...puzzles.slice(onWay), ...ends);

  const parent = drawRoomTree(rng, nodes, onWay + 2, puzzles.length - onWay, ends.length);

  // No tree fits the rooms: an unsolvable wing, so the floor is drawn again
  if (parent == null) {
    return makePadRoom(wing, tiles, width, []);
  }

  const counts = countChildren(parent);

  // Each room's pads: the first leads to its parent, the rest to its children in turn
  const pads: (number[] | null)[] = [];

  for (let node = 0; node < nodes.length; node++) {
    pads.push(pickPadCells(rng, nodes[node], counts[node] + (node > 0 ? 1 : 0), tiles, width));
  }

  // A room that could not hold its pads leaves the wing unsolvable, and the floor is drawn again
  const links: number[] = [];
  const used: number[] = [0];

  for (let node = 1; node < nodes.length; node++) {
    used.push(1);
  }

  for (let node = 1; node < nodes.length; node++) {
    const host = pads[parent[node]];
    const mine = pads[node];

    if (host == null || mine == null) {
      return makePadRoom(wing, tiles, width, []);
    }

    const near = host[used[parent[node]]++];
    const far = mine[0];

    tiles[near] = FloorTile.Pad;
    tiles[far] = FloorTile.Pad;
    links.push(near, far, far, near);
  }
  return makePadRoom(wing, tiles, width, links);
}
