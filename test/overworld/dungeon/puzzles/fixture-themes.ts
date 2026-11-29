import type AleaRNG from '../../../../src/core/alea';
import { type Direction, FloorTile, isTile } from '../../../../src/data/overworld/dungeon-floors';
import { type Arrival, hasKeys, stepInRoom } from '../../../../src/overworld/dungeon/grid-search';
import { drawTree } from '../../../../src/overworld/dungeon/puzzle-tree';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  type PuzzleTheme,
  type PuzzleWing,
  type WingRoom,
  searchRoom,
} from '../../../../src/overworld/dungeon/puzzles/index';

/**
 * Two stand-in themes for the groundwork's tests and the render tool: one
 * with a large room size, and one laid out at the floor's level, its
 * sealed rooms joined by pairs of pads along a tree. Neither is
 * registered by the glob; a test registers it under a number no real
 * theme uses.
 */

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a number no real theme takes
export const SIZED_THEME = 100 as PuzzleTheme;
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a number no real theme takes
export const WING_THEME = 101 as PuzzleTheme;

/** The sized stand-in's room size: far past `PUZZLE_ROOM` */
export const SIZED_ROOM = [16, 20, 15, 20] as const;

/** The wing stand-in's room size: past the 14 cells a plain partition's leaf holds */
export const WING_ROOM = [15, 18, 15, 18] as const;

/** An empty room, as the Plain theme builds it */
function buildOpenRoom(
  theme: PuzzleTheme,
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return {
    theme,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: null,
  };
}

/**
 * One step on open floor; on a pad, on to the pad it is paired with. A
 * landing names the plain cell beside it where a follower stands
 */
function stepOnPads(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, tiles, width } = built;
  const to = stepInRoom(room, width, state.player, direction);
  if (to < 0 || isTile(tiles, to, FloorTile.Wall)) {
    return { state, changed: [] };
  }
  const landed = readPairs(built).get(to);
  if (landed === undefined) {
    return { state: { player: to, extra: null }, changed: [] };
  }
  let behind = landed;
  for (const side of [0, 1, 2, 3] as Direction[]) {
    const next = stepInRoom(room, width, landed, side);
    if (next >= 0 && isTile(tiles, next, FloorTile.Floor)) {
      behind = next;
      break;
    }
  }
  const arrival: Arrival = { facing: direction, behind };
  return { state: { player: landed, extra: { arrival } }, changed: [] };
}

/** The pad pairs on a built room's `extra`, both ways */
function readPairs(built: BuiltRoom): Map<number, number> {
  const pairs = new Map<number, number>();
  const { extra } = built;
  if (!hasKeys(extra, ['links']) || !Array.isArray(extra.links)) {
    return pairs;
  }
  for (let at = 0; at + 1 < extra.links.length; at += 2) {
    pairs.set(Number(extra.links[at]), Number(extra.links[at + 1]));
  }
  return pairs;
}

function solveOpen(built: BuiltRoom): Direction[] | null {
  return searchRoom(built, stepOnPads, (state) => String(state.player));
}

/** A theme whose rooms run 16 to 20 cells a side, for the layout's size test */
export function createSizedTestPuzzle(): PuzzleRoomSpec {
  return {
    theme: SIZED_THEME,
    build: (_rng, room, _depth, tiles, width) => buildOpenRoom(SIZED_THEME, room, tiles, width),
    solve: solveOpen,
    band: () => [0, 999],
    step: stepOnPads,
    tiles: [],
    size: SIZED_ROOM,
  };
}

/**
 * A floor-level theme: the wing's rooms are the nodes of a tree rooted at
 * the entry room, with the exit room the end of its spine and the dead
 * ends its leaves. Each edge is a pair of pads, one in each room.
 */
export function createWingTestPuzzle(): PuzzleRoomSpec {
  return {
    theme: WING_THEME,
    build: (_rng, room, _depth, tiles, width) => buildOpenRoom(WING_THEME, room, tiles, width),
    solve: solveOpen,
    band: () => [0, 999],
    step: stepOnPads,
    tiles: [FloorTile.Pad],
    size: WING_ROOM,
    wing: {
      rooms: (depth) => 1 + (depth >> 2),
      build: buildPadWing,
    },
  };
}

function buildPadWing(
  rng: AleaRNG,
  wing: PuzzleWing,
  _depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  // Tree nodes: the spine is the entry, some of the theme's rooms, then the exit; the rest branch off
  const puzzles: WingRoom[] = [];
  const ends: WingRoom[] = [];
  for (const room of wing.rooms) {
    if (room.role === 'puzzle') {
      puzzles.push(room);
    } else if (room.role === 'stash' || room.role === 'fight') {
      ends.push(room);
    }
  }
  const onSpine = Math.floor(rng.random() * (puzzles.length + 1));
  const nodes: WingRoom[] = [wing.rooms[0], ...puzzles.slice(0, onSpine), wing.rooms[1]];
  nodes.push(...puzzles.slice(onSpine), ...ends);
  const tree = drawTree(rng, {
    spine: onSpine + 2,
    branches: puzzles.length - onSpine,
    leaves: ends.length,
  });

  // A pad pair on each edge, on cells the room does not keep
  const used = new Set<number>();
  const links: number[] = [];
  for (let node = 1; node < nodes.length; node++) {
    const one = pickPadCell(rng, nodes[tree.parent[node]], width, used);
    const two = pickPadCell(rng, nodes[node], width, used);
    tiles[one] = FloorTile.Pad;
    tiles[two] = FloorTile.Pad;
    links.push(one, two, two, one);
  }
  return {
    theme: WING_THEME,
    room: wing,
    tiles,
    width,
    start: { player: wing.entry, extra: null },
    doors: [],
    extra: { links },
  };
}

/** A cell of a room for a pad, off its rim: not kept and not a pad already */
function pickPadCell(rng: AleaRNG, room: WingRoom, width: number, used: Set<number>): number {
  const free: number[] = [];
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      const cell = y * width + x;
      if (!used.has(cell) && !room.keep.includes(cell)) {
        free.push(cell);
      }
    }
  }
  const cell = free[Math.floor(rng.random() * free.length)];
  used.add(cell);
  return cell;
}
