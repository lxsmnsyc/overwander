import type AleaRNG from '../../core/alea';
import {
  type Direction,
  FloorTile,
  ROOM_FIGHTS_MAX,
  SIGHT_MAX,
  isTile,
  moveCell,
} from '../../data/overworld/dungeon-floors';
import type { Corridor, Doorway } from './corridors';
import type { FloorDoor, FloorFoe, FloorRoom, FloorStash, FoeSpec, Rect } from './floor';
import { shuffle } from './layout';
import { findStairCell } from './stairs';
import type { PathPlan } from './plan';

export interface FloorContents {
  entry: number;
  stairs: number | null;
  foes: FloorFoe[];
  stashes: FloorStash[];
  doors: FloorDoor[];
}

interface ContentsInput {
  rng: AleaRNG;
  floor: number;
  width: number;
  tiles: Uint8Array;
  rooms: FloorRoom[];
  plan: PathPlan;
  /** One per plan link, in the same order. */
  corridors: Corridor[];
  foes: FoeSpec[];
}

/** Who stands where: the entry, the stairs and their guard, the room fights, stashes, keys and blocks. */
export function placeContents(input: ContentsInput): FloorContents | null {
  const { rng, floor, width, tiles, rooms, plan, corridors } = input;
  const path = plan.path;
  const taken = new Set<number>();
  const counts = new Map<number, number>();
  const foes: FloorFoe[] = [];
  const stashes: FloorStash[] = [];
  const doors: FloorDoor[] = [];

  // Sight runs down corridor cells only, so it never reaches the entry or a foe in a room
  const corridorCells = new Set<number>();
  const into = new Map<number, Corridor>();
  for (let index = 0; index < corridors.length; index++) {
    for (const cell of corridors[index].cells) {
      corridorCells.add(cell);
    }
    if (plan.links[index].kind !== 'loop') {
      into.set(plan.links[index].b, corridors[index]);
    }
  }

  function addFoe(
    spec: FoeSpec,
    room: number,
    cell: number,
    facing: Direction,
    sight: number,
  ): void {
    const n = counts.get(room) ?? 0;
    counts.set(room, n + 1);
    taken.add(cell);
    foes.push({
      id: `${floor}:${room}:${n}`,
      tier: spec.tier,
      label: spec.label,
      room,
      cell,
      facing,
      sight,
    });
  }

  // A room's own doorway, where the corridor that leads into it arrives
  function getDoorway(room: number): Doorway {
    const corridor = into.get(room);
    if (!corridor) {
      throw new Error(`Room ${room} has no corridor into it`);
    }
    return corridor.b;
  }

  function measureSight(cell: number, facing: Direction, along: (cell: number) => boolean): number {
    let sight = 0;
    for (
      let at = moveCell(cell, facing, width);
      sight < SIGHT_MAX;
      at = moveCell(at, facing, width)
    ) {
      if (!along(at) || taken.has(at) || !isTile(tiles, at, FloorTile.Floor)) {
        break;
      }
      sight++;
    }
    return sight;
  }

  // The entry is set into the first room's north wall, in the middle of its top row
  const entry = findStairCell(tiles, width, rooms[path[0]], null);
  if (entry < 0) {
    return null;
  }

  // The stairs are set into the guard room's north wall, as far from its doorway as the top row
  // goes, the guard in the cell south of them, which is where they are entered from
  const guardRoom = path[path.length - 1];
  const door = getDoorway(guardRoom);
  const corner = findStairCell(tiles, width, rooms[guardRoom], door.cell);
  if (corner < 0) {
    return null;
  }
  const front = moveCell(corner, 2, width);
  let toward = getFacing(front, door.cell, width);
  // A guard never looks at the wall the stairs are set in
  if (toward === 0) {
    toward = door.cell % width >= front % width ? 1 : 3;
  }
  const guardRect = rooms[guardRoom];
  let stairs: number | null = corner;
  taken.add(corner);
  for (const spec of input.foes) {
    if (spec.tier === 'boss') {
      stairs = null;
      addFoe(spec, guardRoom, corner, toward, 0);
    }
  }
  for (const spec of input.foes) {
    if (spec.tier === 'guard') {
      const sight = measureSight(front, toward, (cell) => isInRoom(guardRect, cell, width));
      addFoe(spec, guardRoom, front, toward, sight);
      break;
    }
  }

  // Room fights, at most two: trainers at branch ends first, then down the main path's corridors
  const fights: FoeSpec[] = [];
  for (const spec of input.foes) {
    if ((spec.tier === 'room' || spec.tier === 'horde') && fights.length < ROOM_FIGHTS_MAX) {
      fights.push(spec);
    }
  }
  const spots: number[] = [];
  for (const room of plan.rooms.keys()) {
    if (plan.rooms[room].end === 'trainer') {
      spots.push(room);
    }
  }
  const plain: number[] = [];
  for (const room of path) {
    if (plan.rooms[room].role === 'plain') {
      plain.push(room);
    }
  }
  spots.push(...shuffle(rng, plain));
  for (const spec of fights) {
    const room = spots.shift();
    if (room === undefined) {
      break;
    }
    const doorway = getDoorway(room);
    if (spec.tier === 'horde') {
      addFoe(spec, room, getCentre(rooms[room], width), doorway.facing, 0);
    } else {
      const sight = measureSight(doorway.cell, doorway.facing, (cell) => corridorCells.has(cell));
      addFoe(spec, room, doorway.cell, doorway.facing, sight);
    }
  }

  // Stashes and keys sit in the far corner of their dead-end room
  const keyIds = new Map<number, string>();
  for (const room of plan.rooms.keys()) {
    const end = plan.rooms[room].end;
    if (end !== 'stash' && end !== 'key') {
      continue;
    }
    const cell = findFarCorner(rooms[room], getDoorway(room).cell, width);
    if (end === 'stash') {
      stashes.push({ id: `${floor}:${room}:stash`, room, cell, branch: true });
    } else {
      keyIds.set(room, `${floor}:${room}:key`);
    }
    taken.add(cell);
  }

  // Locks and field-move blocks close a branch's corridor at its middle block
  for (let index = 0; index < plan.links.length; index++) {
    const link = plan.links[index];
    if (!link.door) {
      continue;
    }
    const corridor = corridors[index];
    const cells = getBlockCells(corridor, corridor.blocks[corridor.blocks.length >> 1], width);
    const lock = link.door === 'lock';
    for (const cell of cells) {
      tiles[cell] = lock ? FloorTile.Door : FloorTile.Block;
    }
    const id = `${floor}:${link.b}:${link.door}`;
    const key = lock && link.key !== null ? (keyIds.get(link.key) ?? null) : null;
    doors.push({ id, kind: link.door, room: link.b, cells, pair: key });
    if (key && link.key !== null) {
      const keyCell = findFarCorner(rooms[link.key], getDoorway(link.key).cell, width);
      doors.push({ id: key, kind: 'key', room: link.key, cells: [keyCell], pair: id });
    }
  }
  return { entry, stairs, foes, stashes, doors };
}

export function getCentre(room: Rect, width: number): number {
  return (room.y + (room.h >> 1)) * width + room.x + (room.w >> 1);
}

function isInRoom(room: FloorRoom, cell: number, width: number): boolean {
  const x = cell % width;
  const y = Math.floor(cell / width);
  return x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
}

/** The corner cell of a room farthest from `from`. */
export function findFarCorner(room: Rect, from: number, width: number): number {
  const fx = from % width;
  const fy = Math.floor(from / width);
  let best = -1;
  let far = -1;
  for (const y of [room.y, room.y + room.h - 1]) {
    for (const x of [room.x, room.x + room.w - 1]) {
      const distance = Math.abs(x - fx) + Math.abs(y - fy);
      if (distance > far) {
        far = distance;
        best = y * width + x;
      }
    }
  }
  return best;
}

/** The way from one cell toward another, along the longer axis. */
export function getFacing(from: number, to: number, width: number): Direction {
  const dx = (to % width) - (from % width);
  const dy = Math.floor(to / width) - Math.floor(from / width);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 1 : 3;
  }
  return dy > 0 ? 2 : 0;
}

function getBlockCells(corridor: Corridor, block: number, width: number): number[] {
  const blockWidth = width >> 1;
  const bx = block % blockWidth;
  const by = Math.floor(block / blockWidth);
  const cells: number[] = [];
  for (const cell of corridor.cells) {
    if (Math.floor((cell % width) / 2) === bx && Math.floor(Math.floor(cell / width) / 2) === by) {
      cells.push(cell);
    }
  }
  return cells;
}
