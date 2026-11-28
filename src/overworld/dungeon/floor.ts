import AleaRNG from '../../core/alea';
import {
  type CorridorStyle,
  type Direction,
  FLOOR_TRIES,
  FloorTile,
  PUZZLE_DOORS_APART,
  ROOM_FIGHTS_MAX,
  getCorridorStyle,
  getFloorShape,
  isTile,
  turnBack,
} from '../../data/overworld/dungeon-floors';
import type { DungeonKind } from '../../model/dungeon-record';
import { placeContents } from './contents';
import { BlockGrid, type Corridor, carveCorridor, claimCorridor, routeCorridor } from './corridors';
import { findNeighbours, partitionFloor, placeRoom } from './layout';
import { type PlanLink, planFloor } from './plan';
import {
  type BuiltRoom,
  type PuzzleState,
  PuzzleTheme,
  getPuzzle,
  hasPuzzle,
} from './puzzles/index';
import { checkFloor } from './solver';

export { FloorTile, isTile, moveCell, turnBack } from '../../data/overworld/dungeon-floors';
export type { Direction } from '../../data/overworld/dungeon-floors';

export interface FloorRequest {
  /** `DungeonRunRecord.seedKey`. */
  seedKey: string;
  /** 0 is the first floor. */
  floor: number;
  kind: DungeonKind;
  /** One per floor, null for a floor without puzzles. */
  theme: PuzzleTheme | null;
  /** What the kind wants placed. A `boss` marks the last floor, which has no stairs. */
  foes: FoeSpec[];
  /** Overrides the kind's corridors: straight (hideout) or wandering (lair). */
  style?: CorridorStyle;
  /**
   * `'trainers'`: every side branch ends in one of the floor's room
   * fights, so the floor has no stash, no key and no empty dead end
   */
  branchEnds?: 'trainers';
}

export interface FoeSpec {
  tier: 'room' | 'guard' | 'boss' | 'horde';
  /** Picks the roster; the floor never names a party. */
  label: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Floor {
  /** `${seedKey}:${floor}`. */
  id: string;
  /** In cells. */
  width: number;
  height: number;
  /** A FloorTile per cell, row-major. */
  tiles: Uint8Array;
  entry: number;
  /** Null on the last floor. */
  stairs: number | null;
  rooms: FloorRoom[];
  foes: FloorFoe[];
  stashes: FloorStash[];
  puzzles: FloorPuzzle[];
  doors: FloorDoor[];
}

export interface FloorFoe {
  /** Stable across calls: `${floor}:${room}:${n}`. */
  id: string;
  tier: FoeSpec['tier'];
  label: string;
  room: number;
  cell: number;
  facing: Direction;
  /** Cells of line of sight, 0 for those walked into. */
  sight: number;
}

export interface FloorStash {
  id: string;
  room: number;
  cell: number;
  branch: boolean;
}

export interface FloorRoom extends Rect {
  id: number;
  role: 'entry' | 'puzzle' | 'guard' | 'branch' | 'plain';
}

export interface FloorPuzzle {
  room: number;
  theme: PuzzleTheme;
  /** True when the room stands on the main path; false when it guards a stash. */
  gate: boolean;
  /** The room as its theme built it, for the walker's `step` and the solver. */
  built: BuiltRoom;
  solved(state: PuzzleState): boolean;
}

/**
 * A lock opens once its key is picked up; cut, smash and surf need the field move; switches
 * and barriers belong to a puzzle theme. Every kind starts closed except a key, which is a pickup.
 */
export type FloorDoorKind = 'key' | 'lock' | 'cut' | 'smash' | 'surf' | 'switch' | 'barrier';

export interface FloorDoor {
  id: string;
  kind: FloorDoorKind;
  /** The room the door leads into, or for a key the room it lies in. */
  room: number;
  cells: number[];
  /** A lock's key, or a key's lock. */
  pair: string | null;
}

/**
 * The floor for a seed: pure, the same input gives the same floor, and the clock is never read.
 * A draw that fails the solver walk is drawn again, up to FLOOR_TRIES, then a plain maze is returned.
 */
export function generateFloor(request: FloorRequest): Floor {
  for (let attempt = 0; attempt < FLOOR_TRIES; attempt++) {
    // A draw with odd sizes and narrow corridors that breaks the paired rock is drawn again in whole blocks
    const seed = `${request.seedKey}:${request.floor}:${attempt}`;
    for (const fine of [true, false]) {
      const floor = drawFloor(request, seed, fine);
      if (floor && checkFloor(floor).ok) {
        return floor;
      }
    }
  }
  return buildMaze(request);
}

/**
 * Whether a puzzle room's doorways stand `PUZZLE_DOORS_APART` cells or
 * more apart across or down the room, so a theme has room between them
 */
export function isPuzzleDoorApart(entry: number, exit: number, width: number): boolean {
  const across = Math.abs((entry % width) - (exit % width));
  const down = Math.abs(Math.floor(entry / width) - Math.floor(exit / width));

  return entry >= 0 && exit >= 0 && Math.max(across, down) >= PUZZLE_DOORS_APART;
}

function drawFloor(request: FloorRequest, seed: string, fine: boolean): Floor | null {
  const rng = new AleaRNG(seed);
  const shape = getFloorShape(request.floor);
  const [blockWidth, blockHeight] = shape.blocks;
  let width = blockWidth * 2;
  let height = blockHeight * 2;
  const style = request.style ?? getCorridorStyle(request.kind);
  const theme =
    request.theme === null || hasPuzzle(request.theme) ? request.theme : PuzzleTheme.Plain;

  // The path plan over the partition's leaves
  const leaves = partitionFloor(rng, blockWidth, blockHeight);
  const { ends, fights } = pickFoes(request);
  const plan = planFloor(rng, leaves, findNeighbours(leaves), {
    shape,
    puzzles: theme !== null,
    branchPuzzle: theme !== null && request.floor >= 2,
    trainers: fights.length,
    trainerEnds: request.branchEnds === 'trainers',
  });
  if (!plan) {
    return null;
  }

  // Rooms in their leaves, laid into the cells
  let tiles: Uint8Array = new Uint8Array(width * height);
  const placed = [];
  const rooms: FloorRoom[] = [];
  for (let id = 0; id < plan.rooms.length; id++) {
    const room = placeRoom(rng, leaves[plan.rooms[id].leaf], plan.rooms[id].role, fine);
    placed.push(room);
    rooms.push({ id, ...room.cells, role: plan.rooms[id].role });
    fillRect(tiles, width, room.cells, FloorTile.Floor);
  }

  // Corridors, the main path first; a loop between two path rooms that cannot be routed is
  // left out, but a detour room is never left with one way in, and a floor keeps a loop
  const grid = new BlockGrid(blockWidth, blockHeight, placed);
  const links: PlanLink[] = [];
  const corridors: Corridor[] = [];
  const pathLength = plan.path.length;
  let loops = 0;
  for (const link of plan.links) {
    const route = routeCorridor(rng, grid, link.a, link.b, style);
    if (!route) {
      if (link.kind === 'loop' && link.a < pathLength && link.b < pathLength) {
        continue;
      }
      return null;
    }
    loops += link.kind === 'loop' ? 1 : 0;
    claimCorridor(grid, route, plan.rooms.length + links.length);
    const corridor = carveFine(rng, grid, route, rooms, link, tiles, width, fine);
    if (!corridor) {
      return null;
    }
    links.push(link);
    corridors.push(corridor);
  }
  if (loops === 0) {
    return null;
  }
  plan.links = links;
  const cropped = cropFloor(tiles, blockWidth, blockHeight, rooms, corridors);
  width = cropped.width;
  height = cropped.height;
  tiles = cropped.tiles;

  // Each puzzle room is built by its theme between the doorways its corridors reached
  const puzzles: FloorPuzzle[] = [];
  const puzzleDoors: FloorDoor[] = [];
  for (const room of rooms) {
    if (room.role !== 'puzzle' || theme === null) {
      continue;
    }
    let entry = -1;
    let exit = -1;
    for (let index = 0; index < links.length; index++) {
      if (links[index].b === room.id) {
        entry = corridors[index].b.cell;
      } else if (links[index].a === room.id) {
        exit = corridors[index].a.cell;
      }
    }
    // Doorways close together leave a room no space for its puzzle, so the floor is drawn again
    if (!isPuzzleDoorApart(entry, exit, width)) {
      return null;
    }

    const spec = getPuzzle(theme);
    const rect = { x: room.x, y: room.y, w: room.w, h: room.h, entry, exit };
    const built = spec.build(
      new AleaRNG(`${seed}:room:${room.id}`),
      rect,
      request.floor,
      tiles,
      width,
    );

    // A room whose best solution misses its depth's band is drawn again with the floor
    const moves = spec.solve(built);
    const [least, most] = spec.band(request.floor);

    if (moves == null || moves.length < least || moves.length > most) {
      return null;
    }
    puzzles.push({
      room: room.id,
      theme,
      gate: plan.rooms[room.id].gate,
      built,
      solved: (state) => state.player === built.room.exit,
    });
    puzzleDoors.push(...built.doors);
  }

  // Foes, stashes, keys and blocks
  const contents = placeContents({
    rng,
    floor: request.floor,
    width,
    tiles,
    rooms,
    plan,
    corridors,
    foes: [...ends, ...fights],
  });
  return {
    id: `${request.seedKey}:${request.floor}`,
    width,
    height,
    tiles,
    entry: contents.entry,
    stairs: contents.stairs,
    rooms,
    foes: contents.foes,
    stashes: contents.stashes,
    puzzles,
    doors: [...contents.doors, ...puzzleDoors],
  };
}

/**
 * Carves a corridor one cell wide on some draws, two on others and whenever one wide cannot reach.
 * A corridor into or out of a puzzle room is always one wide, so the room has one doorway cell
 * each side, its `entry` and its `exit`; when no line reaches, the draw fails.
 */
function carveFine(
  rng: AleaRNG,
  grid: BlockGrid,
  route: number[],
  rooms: FloorRoom[],
  link: PlanLink,
  tiles: Uint8Array,
  width: number,
  fine: boolean,
): Corridor | null {
  const single: [boolean, boolean] = [
    rooms[link.a].role === 'puzzle',
    rooms[link.b].role === 'puzzle',
  ];
  const puzzle = single[0] || single[1];
  if (puzzle || (fine && rng.random() < 0.5)) {
    const offsets: (0 | 1)[] = rng.random() < 0.5 ? [0, 1] : [1, 0];
    for (const offset of offsets) {
      const corridor = carveCorridor(
        grid,
        route,
        rooms,
        link.a,
        link.b,
        tiles,
        width,
        offset,
        single,
      );
      if (corridor) {
        return corridor;
      }
    }
  }
  if (puzzle) {
    return null;
  }
  return carveCorridor(grid, route, rooms, link.a, link.b, tiles, width, null);
}

/**
 * Cuts the floor down to the blocks it uses and two cells of rock round them. The cut falls on
 * whole blocks, so the rock stays paired; rooms and corridors are moved in place.
 */
function cropFloor(
  tiles: Uint8Array,
  blockWidth: number,
  blockHeight: number,
  rooms: FloorRoom[],
  corridors: Corridor[],
): { tiles: Uint8Array; width: number; height: number } {
  // The blocks that hold any open cell, and one block of rock round them
  const width = blockWidth * 2;
  let left = blockWidth;
  let top = blockHeight;
  let right = 0;
  let bottom = 0;
  for (let cell = 0; cell < tiles.length; cell++) {
    if (isTile(tiles, cell, FloorTile.Wall)) {
      continue;
    }
    const bx = (cell % width) >> 1;
    const by = Math.floor(cell / width) >> 1;
    left = Math.min(left, bx);
    top = Math.min(top, by);
    right = Math.max(right, bx);
    bottom = Math.max(bottom, by);
  }
  left = Math.max(0, left - 1);
  top = Math.max(0, top - 1);
  right = Math.min(blockWidth - 1, right + 1);
  bottom = Math.min(blockHeight - 1, bottom + 1);

  // Copy the kept rows, then move every cell index and block index into the new grid
  const keptBlocks = right - left + 1;
  const keptWidth = keptBlocks * 2;
  const keptHeight = (bottom - top + 1) * 2;
  const kept = new Uint8Array(keptWidth * keptHeight);
  for (let y = 0; y < keptHeight; y++) {
    const from = (y + top * 2) * width + left * 2;
    kept.set(tiles.subarray(from, from + keptWidth), y * keptWidth);
  }
  function moveIndex(cell: number): number {
    return (Math.floor(cell / width) - top * 2) * keptWidth + (cell % width) - left * 2;
  }
  for (const room of rooms) {
    room.x -= left * 2;
    room.y -= top * 2;
  }
  for (const corridor of corridors) {
    corridor.a.cell = moveIndex(corridor.a.cell);
    corridor.b.cell = moveIndex(corridor.b.cell);
    for (let index = 0; index < corridor.cells.length; index++) {
      corridor.cells[index] = moveIndex(corridor.cells[index]);
    }
    for (let index = 0; index < corridor.blocks.length; index++) {
      const block = corridor.blocks[index];
      corridor.blocks[index] =
        (Math.floor(block / blockWidth) - top) * keptBlocks + (block % blockWidth) - left;
    }
  }
  return { tiles: kept, width: keptWidth, height: keptHeight };
}

function fillRect(tiles: Uint8Array, width: number, rect: Rect, tile: FloorTile): void {
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    tiles.fill(tile, y * width + rect.x, y * width + rect.x + rect.w);
  }
}

/** Takes the kind's foes in the order they come: the guard or boss, then up to two room fights. */
function pickFoes(request: FloorRequest): { ends: FoeSpec[]; fights: FoeSpec[] } {
  // At most one guard and one boss; extras are dropped, as room fights past the cap are
  const ends: FoeSpec[] = [];
  const fights: FoeSpec[] = [];
  const tiers = new Set<FoeSpec['tier']>();
  for (const spec of request.foes) {
    if (spec.tier === 'guard' || spec.tier === 'boss') {
      if (!tiers.has(spec.tier)) {
        tiers.add(spec.tier);
        ends.push(spec);
      }
    } else if (fights.length < ROOM_FIGHTS_MAX) {
      fights.push(spec);
    }
  }
  return { ends, fights };
}

/**
 * One 9x9 room in rock two cells thick, entered at the foot, with the guard before the stairs at
 * the head (or the boss on the last floor). For the ladders: the League tower, the Frontier, the Stair.
 */
export function ladderFloor(request: FloorRequest): Floor {
  const width = 13;
  const tiles = new Uint8Array(width * width);
  fillRect(tiles, width, { x: 2, y: 2, w: 9, h: 9 }, FloorTile.Floor);
  const { ends, fights } = pickFoes(request);
  const foes: FloorFoe[] = [];
  let stairs: number | null = 2 * width + 6;

  // The guard stands before the stairs and looks down the room; a boss takes the stairs' place
  for (const spec of ends) {
    const boss = spec.tier === 'boss';
    if (boss) {
      stairs = null;
    }
    const cell = boss ? 2 * width + 6 : 3 * width + 6;
    foes.push({
      id: `${request.floor}:0:${foes.length}`,
      ...spec,
      room: 0,
      cell,
      facing: 2,
      sight: boss ? 0 : 4,
    });
  }

  // Room fights stand to either side of the walk, looking across it
  const sides: [cell: number, facing: Direction][] = [
    [6 * width + 3, 1],
    [6 * width + 9, 3],
  ];
  for (let index = 0; index < fights.length; index++) {
    const [cell, facing] = sides[index];
    const sight = fights[index].tier === 'horde' ? 0 : 3;
    foes.push({
      id: `${request.floor}:0:${foes.length}`,
      ...fights[index],
      room: 0,
      cell,
      facing,
      sight,
    });
  }
  return {
    id: `${request.seedKey}:${request.floor}`,
    width,
    height: width,
    tiles,
    entry: 10 * width + 6,
    stairs,
    rooms: [{ id: 0, x: 2, y: 2, w: 9, h: 9, role: 'guard' }],
    foes,
    stashes: [],
    puzzles: [],
    doors: [],
  };
}

/**
 * The fallback: a maze of corridors two cells wide over whole blocks, so its rock is always paired.
 * The stairs take the cell farthest from the entry, and the fights and stashes the dead ends.
 */
function buildMaze(request: FloorRequest): Floor {
  const rng = new AleaRNG(`${request.seedKey}:${request.floor}:maze`);
  const across = 9;
  const down = 7;
  const blockWidth = across * 2 + 1;
  const width = blockWidth * 2;
  const height = (down * 2 + 1) * 2;
  const tiles = new Uint8Array(width * height);
  const nodes = across * down;

  // A node's block, or with a direction the passage block beside it
  const STEP_X = [0, 1, 0, -1];
  const STEP_Y = [-1, 0, 1, 0];
  function getBlockCell(node: number, step: number): number {
    const bx = (node % across) * 2 + 1 + (step < 0 ? 0 : STEP_X[step]);
    const by = Math.floor(node / across) * 2 + 1 + (step < 0 ? 0 : STEP_Y[step]);
    return by * 2 * width + bx * 2;
  }
  function openBlock(cell: number): void {
    tiles[cell] = FloorTile.Floor;
    tiles[cell + 1] = FloorTile.Floor;
    tiles[cell + width] = FloorTile.Floor;
    tiles[cell + width + 1] = FloorTile.Floor;
  }

  // A depth-first spanning tree over the nodes, recording how each was reached and how deep
  const heading = new Int8Array(nodes);
  const depth = new Int32Array(nodes);
  const degree = new Int32Array(nodes);
  const seen = new Uint8Array(nodes);
  const stack = [0];
  seen[0] = 1;
  openBlock(getBlockCell(0, -1));
  while (stack.length > 0) {
    const node = stack[stack.length - 1];
    const options: [number, Direction][] = [];
    const x = node % across;
    const steps: [number, Direction, boolean][] = [
      [node - across, 0, node >= across],
      [node + 1, 1, x < across - 1],
      [node + across, 2, node + across < nodes],
      [node - 1, 3, x > 0],
    ];
    for (const [next, direction, inside] of steps) {
      if (inside && !seen[next]) {
        options.push([next, direction]);
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const [next, direction] = options[Math.floor(rng.random() * options.length)];
    seen[next] = 1;
    heading[next] = direction;
    depth[next] = depth[node] + 1;
    degree[node]++;
    degree[next]++;
    openBlock(getBlockCell(node, direction));
    openBlock(getBlockCell(next, -1));
    stack.push(next);
  }

  // The stairs at the deepest node, the guard in the passage before them, facing back
  let far = 0;
  for (let node = 1; node < nodes; node++) {
    if (depth[node] > depth[far]) {
      far = node;
    }
  }
  const { ends, fights } = pickFoes(request);
  const foes: FloorFoe[] = [];
  let stairs: number | null = getBlockCell(far, -1);
  const back = turnBack(heading[far]);
  for (const spec of ends) {
    const boss = spec.tier === 'boss';
    if (boss) {
      stairs = null;
    }
    const cell = boss ? getBlockCell(far, -1) : getBlockCell(far, back);
    foes.push({
      id: `${request.floor}:0:${foes.length}`,
      ...spec,
      room: 0,
      cell,
      facing: back,
      sight: 0,
    });
  }

  // Fights, then stashes, at the dead ends nearest the entry
  const deadEnds: number[] = [];
  for (let node = 1; node < nodes; node++) {
    if (degree[node] === 1 && node !== far) {
      deadEnds.push(node);
    }
  }
  deadEnds.sort((one, two) => depth[one] - depth[two]);
  const stashes: FloorStash[] = [];
  for (const spec of fights) {
    const node = deadEnds.shift();
    if (node === undefined) {
      break;
    }
    const facing = turnBack(heading[node]);
    const cell = getBlockCell(node, -1);
    foes.push({
      id: `${request.floor}:0:${foes.length}`,
      ...spec,
      room: 0,
      cell,
      facing,
      sight: 0,
    });
  }
  for (const node of deadEnds.slice(0, 2)) {
    stashes.push({
      id: `${request.floor}:0:stash${stashes.length}`,
      room: 0,
      cell: getBlockCell(node, -1),
      branch: true,
    });
  }
  return {
    id: `${request.seedKey}:${request.floor}`,
    width,
    height,
    tiles,
    entry: getBlockCell(0, -1),
    stairs,
    rooms: [{ id: 0, x: 2, y: 2, w: width - 4, h: height - 4, role: 'entry' }],
    foes,
    stashes,
    puzzles: [],
    doors: [],
  };
}
