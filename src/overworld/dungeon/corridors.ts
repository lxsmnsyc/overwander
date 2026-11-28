import type AleaRNG from '../../core/alea';
import {
  type CorridorStyle,
  type Direction,
  FloorTile,
  isTile,
  moveCell,
  turnBack,
} from '../../data/overworld/dungeon-floors';
import type { Rect } from './floor';
import type { PlacedRoom } from './layout';

/** A doorway: the room's own cell beside the corridor, and the way out into it. */
export interface Doorway {
  room: number;
  cell: number;
  facing: Direction;
}

/** A corridor as carved: its blocks in order from `a` to `b`, its cells, and its two doorways. */
export interface Corridor {
  a: Doorway;
  b: Doorway;
  blocks: number[];
  cells: number[];
}

const FREE = -1;
const STEPS: [dx: number, dy: number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** A binary heap of search states by cost. */
class StateQueue {
  private readonly states: number[] = [];
  private readonly costs: number[] = [];

  push(state: number, cost: number): void {
    const { states, costs } = this;
    let at = states.length;
    states.push(state);
    costs.push(cost);
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (costs[parent] <= costs[at]) {
        break;
      }
      this.swap(at, parent);
      at = parent;
    }
  }

  /** The cheapest state, or -1 when none is left. */
  pop(): number {
    const { states, costs } = this;
    const last = states.length - 1;
    if (last < 0) {
      return -1;
    }

    // The last entry takes the top's place, then sinks to where it belongs
    const top = states[0];
    states[0] = states[last];
    costs[0] = costs[last];
    states.length = last;
    costs.length = last;
    let at = 0;
    for (;;) {
      const left = at * 2 + 1;
      const right = left + 1;
      let least = at;
      if (left < last && costs[left] < costs[least]) {
        least = left;
      }
      if (right < last && costs[right] < costs[least]) {
        least = right;
      }
      if (least === at) {
        return top;
      }
      this.swap(at, least);
      at = least;
    }
  }

  private swap(one: number, two: number): void {
    const { states, costs } = this;
    [states[one], states[two]] = [states[two], states[one]];
    [costs[one], costs[two]] = [costs[two], costs[one]];
  }
}

/** The block grid the corridors are routed on: which room or corridor owns each block. */
export class BlockGrid {
  readonly owner: Int16Array;

  constructor(
    readonly width: number,
    readonly height: number,
    rooms: PlacedRoom[],
  ) {
    this.owner = new Int16Array(width * height).fill(FREE);
    for (let id = 0; id < rooms.length; id++) {
      const { x, y, w, h } = rooms[id].blocks;
      for (let by = y; by < y + h; by++) {
        for (let bx = x; bx < x + w; bx++) {
          this.owner[by * width + bx] = id;
        }
      }
    }
  }

  /** The block one step away, or -1 off the grid. */
  getNext(block: number, direction: Direction): number {
    const x = (block % this.width) + STEPS[direction][0];
    const y = Math.floor(block / this.width) + STEPS[direction][1];
    return x < 0 || y < 0 || x >= this.width || y >= this.height ? -1 : y * this.width + x;
  }

  /** What a free block borders: 0 nothing, 1 room `a` only, 2 room `b` only, 3 both, -1 anything else. */
  getTouch(block: number, a: number, b: number): number {
    if (this.owner[block] !== FREE) {
      return -1;
    }
    let touch = 0;
    for (const direction of [0, 1, 2, 3] as const) {
      const next = this.getNext(block, direction);
      const owner = next < 0 ? FREE : this.owner[next];
      if (owner === FREE) {
        continue;
      }
      if (owner === a) {
        touch |= 1;
      } else if (owner === b) {
        touch |= 2;
      } else {
        return -1;
      }
    }
    return touch;
  }
}

/**
 * Routes a corridor of blocks from room `a` to room `b`, touching no other room or corridor.
 * Straight corridors pay for every bend; wandering ones pay little and take a noisy way.
 */
export function routeCorridor(
  rng: AleaRNG,
  grid: BlockGrid,
  a: number,
  b: number,
  style: CorridorStyle,
): number[] | null {
  const size = grid.width * grid.height;
  const turn = style === 'straight' ? 8 : 1;
  const noise = new Uint8Array(size);
  if (style === 'wandering') {
    for (let block = 0; block < size; block++) {
      noise[block] = Math.floor(rng.random() * 5);
    }
  }

  // Search over (block, heading) from every free block beside room `a`
  const cost = new Int32Array(size * 4).fill(0x7fffffff);
  const back = new Int32Array(size * 4).fill(-1);
  const queue = new StateQueue();
  for (let block = 0; block < size; block++) {
    const touch = grid.getTouch(block, a, b);
    if (touch !== 1 && touch !== 3) {
      continue;
    }
    for (const direction of [0, 1, 2, 3] as const) {
      const from = grid.getNext(block, turnBack(direction));
      if (from >= 0 && grid.owner[from] === a) {
        const state = block * 4 + direction;
        cost[state] = 0;
        queue.push(state, 0);
      }
    }
  }

  const done = new Uint8Array(size * 4);
  for (let state = queue.pop(); state >= 0; state = queue.pop()) {
    if (done[state]) {
      continue;
    }
    done[state] = 1;
    const block = state >> 2;
    const heading = state & 3;
    if (grid.getTouch(block, a, b) >= 2) {
      return readRoute(back, state);
    }
    for (const direction of [0, 1, 2, 3] as const) {
      const next = grid.getNext(block, direction);
      if (next < 0 || direction === (heading + 2) % 4) {
        continue;
      }
      const touch = grid.getTouch(next, a, b);
      if (touch !== 0 && touch !== 2) {
        continue;
      }
      const nextState = next * 4 + direction;
      const nextCost = cost[state] + 2 + noise[next] + (direction === heading ? 0 : turn);
      if (nextCost < cost[nextState]) {
        cost[nextState] = nextCost;
        back[nextState] = state;
        queue.push(nextState, nextCost);
      }
    }
  }
  return null;
}

function readRoute(back: Int32Array, last: number): number[] {
  const route: number[] = [];
  for (let state = last; state >= 0; state = back[state]) {
    route.push(state >> 2);
  }
  return route.reverse();
}

/** Marks a routed corridor's blocks as taken, so later corridors keep clear of it. */
export function claimCorridor(grid: BlockGrid, route: number[], id: number): void {
  for (const block of route) {
    grid.owner[block] = id;
  }
}

/**
 * Carves a routed corridor into cells: two wide over whole blocks, or one wide along a line
 * inside them. Returns null when the narrow line cannot reach both rooms.
 */
export function carveCorridor(
  grid: BlockGrid,
  route: number[],
  rooms: Rect[],
  a: number,
  b: number,
  tiles: Uint8Array,
  width: number,
  narrow: 0 | 1 | null,
  single: [a: boolean, b: boolean] = [false, false],
): Corridor | null {
  // The cells along the route, before the ends are joined to the rooms
  const cells: number[] = [];
  const bw = grid.width;
  for (let index = 0; index < route.length; index++) {
    const bx = route[index] % bw;
    const by = Math.floor(route[index] / bw);
    if (narrow === null) {
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        cells.push((by * 2 + dy) * width + bx * 2 + dx);
      }
      continue;
    }
    cells.push((by * 2 + narrow) * width + bx * 2 + narrow);
    if (index + 1 < route.length) {
      const nx = route[index + 1] % bw;
      const ny = Math.floor(route[index + 1] / bw);
      cells.push((by * 2 + narrow + ny - by) * width + bx * 2 + narrow + nx - bx);
    }
  }

  // Join each end to its room through any trimmed line of cells
  const start = joinRoom(grid, route[0], rooms[a], a, width, narrow);
  const end = joinRoom(grid, route[route.length - 1], rooms[b], b, width, narrow);
  if (!start || !end) {
    return null;
  }
  cells.push(...start.cells, ...end.cells);

  // An end that must be one doorway cell wide touches its room at a single cell
  if (single[0] && countTouching(rooms[a], cells, width) !== 1) {
    return null;
  }
  if (single[1] && countTouching(rooms[b], cells, width) !== 1) {
    return null;
  }

  // A corridor opens only into its own two rooms: a cell carved through a trimmed line must
  // not meet another corridor or room round a corner of the block grid
  const own = new Set(cells);
  for (const cell of cells) {
    const x = cell % width;
    for (const direction of [0, 1, 2, 3] as const) {
      const next = moveCell(cell, direction, width);
      const wraps = Math.abs((next % width) - x) > 1;
      if (next < 0 || next >= tiles.length || wraps || own.has(next)) {
        continue;
      }
      const mine = isInside(rooms[a], next, width) || isInside(rooms[b], next, width);
      if (!mine && !isTile(tiles, next, FloorTile.Wall)) {
        return null;
      }
    }
  }
  for (const cell of cells) {
    tiles[cell] = FloorTile.Floor;
  }
  return { a: start.doorway, b: end.doorway, blocks: route, cells };
}

/** How many of `cells` lie outside `rect` beside one of its cells. */
function countTouching(rect: Rect, cells: number[], width: number): number {
  let touching = 0;
  for (const cell of cells) {
    const x = cell % width;
    const y = Math.floor(cell / width);
    const inside = isInside(rect, cell, width);
    const besideX =
      y >= rect.y && y < rect.y + rect.h && (x === rect.x - 1 || x === rect.x + rect.w);
    const besideY =
      x >= rect.x && x < rect.x + rect.w && (y === rect.y - 1 || y === rect.y + rect.h);
    touching += !inside && (besideX || besideY) ? 1 : 0;
  }
  return touching;
}

/** The cells from a corridor's end block into its room, and the doorway they reach. */
function joinRoom(
  grid: BlockGrid,
  block: number,
  room: Rect,
  id: number,
  width: number,
  narrow: 0 | 1 | null,
): { cells: number[]; doorway: Doorway } | null {
  for (const direction of [0, 1, 2, 3] as const) {
    const next = grid.getNext(block, direction);
    if (next < 0 || grid.owner[next] !== id) {
      continue;
    }

    // Walk from each of the corridor's lines into the room, at most three cells; a wide
    // corridor whose other line meets a trimmed corner keeps rock there
    const bx = (block % grid.width) * 2;
    const by = Math.floor(block / grid.width) * 2;
    const across = direction === 0 || direction === 2;
    const cells: number[] = [];
    let doorway: Doorway | null = null;
    for (const line of narrow === null ? [0, 1] : [narrow]) {
      let sx = bx + line;
      let sy = by + line;
      if (narrow === null) {
        sx = across ? bx + line : bx + (direction === 1 ? 1 : 0);
        sy = across ? by + (direction === 2 ? 1 : 0) : by + line;
      }
      let cell = sy * width + sx;
      const walked: number[] = [];
      for (let step = 0; step < 3; step++) {
        cell = moveCell(cell, direction, width);
        if (isInside(room, cell, width)) {
          doorway ??= { room: id, cell, facing: turnBack(direction) };
          cells.push(...walked);
          break;
        }
        walked.push(cell);
      }
    }
    return doorway ? { cells, doorway } : null;
  }
  return null;
}

export function isInside(rect: Rect, cell: number, width: number): boolean {
  const x = cell % width;
  const y = Math.floor(cell / width);
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}
