import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
import {
  clearRoom,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  rollBelow,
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
 * Sliding stones, after Chargestone Cave and the Platinum Veilstone
 * Gym. A stone the walker walks into slides until the next cell is
 * rock, the rim, a doorway or another stone, or until it reaches a
 * hole, which it falls into and fills: the stone is gone and the hole
 * is floor. The walker cannot cross an open hole.
 *
 * A rock wall runs across the whole room between the entry and the
 * exit, and the only way through it is a passage of holes in a row.
 * Each hole takes one stone, and a room holds exactly as many stones as
 * holes, so a stone sent anywhere else costs the room. A stone falls
 * into the passage only when it slides along the passage's row, so each
 * stone has to be brought onto that row first.
 *
 * The solution is drawn first, stone by stone, like ice's list of
 * slides: the stone's last slide runs along the passage's row; the one
 * before it stops on that row against a rock block; and an earlier slide
 * stops where it does against another block. Each block is laid just
 * past the stop and never on a cell an earlier slide crossed. A stone's
 * start may lie on a later stone's slide, which makes an order. Then the
 * room is searched by pushes: the state is where the stones stand, which
 * holes are filled and where the walker stands, and the search confirms
 * the drawing: solvable, in its band, no state shut off from both
 * doorways, and the obvious push (the first stone the walker reaches,
 * pushed toward the nearest hole) is not the start of a shortest way.
 */

/** What the room is built with, kept on `BuiltRoom.extra` */
export interface StoneRoom {
  /** Holes, as floor cells, in the order a stone sliding along the passage meets them */
  holes: number[];
}

/** The walker's own state in a stone room, kept on `PuzzleState.extra` */
export interface StoneState {
  /** Stones still standing, as floor cells, sorted */
  stones: number[];
  /** Holes a stone has filled, as floor cells, sorted */
  filled: number[];
}

/** How many times a stone's chain of slides is drawn again before the layout is given up */
const CHAIN_TRIES = 60;

/** How many layouts are drawn before the room is left bare */
const DRAW_TRIES = 120;

/** The most nodes a search holds before a layout is thrown away: a node is a layout of the stones and the cell the walker arrived on */
export const STONE_CAP = 24_000;

/** The stones, which is also the holes, a room holds at each depth */
const STONES = [2, 2, 2, 2, 2, 2, 2, 2];

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

/** What `slideStone` answers for a stone that cannot move, and the base of its answer for one that falls */
const NO_SLIDE = -1;
const FELL = -2;

export default function createStonePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Stones,
    build: buildStoneRoom,
    solve: solveStoneRoom,
    band: getStoneBand,
    step: stepStoneRoom,
    tiles: [FloorTile.Stone, FloorTile.Hole],
    size: [15, 18, 15, 18],
  };
}

/** How many stones a room holds at a depth */
export function getStoneCount(depth: number): number {
  return STONES[Math.min(Math.max(depth, 0), STONES.length - 1)];
}

/** The shortest solution a room may have at a depth, in moves */
function getStoneBand(depth: number): [number, number] {
  return [30 + 2 * depth, 120 + 10 * depth];
}

function isStoneState(value: unknown): value is StoneState {
  return hasKeys(value, ['stones', 'filled']);
}

function isStoneRoom(value: unknown): value is StoneRoom {
  return hasKeys(value, ['holes']);
}

/** A walker's state in a stone room */
function readOwnState(state: PuzzleState): StoneState {
  if (!isStoneState(state.extra)) {
    throw new Error('not a stone room state');
  }
  return state.extra;
}

/** The stones and filled holes as a room shows them: the walker's state inside it, the start outside */
export function readStoneState(built: BuiltRoom, state: PuzzleState | null): StoneState {
  return readOwnState(state ?? built.start);
}

/** What a stone room was built with */
export function readStoneRoom(built: BuiltRoom): StoneRoom {
  if (!isStoneRoom(built.extra)) {
    throw new Error('not a stone room');
  }
  return built.extra;
}

function compareNumbers(one: number, two: number): number {
  return one - two;
}

/** A stone room read once into room-index arrays */
export interface StoneGrid {
  w: number;
  h: number;
  /** Room index of the entry and exit doorways, which no stone enters */
  entry: number;
  exit: number;
  rock: Uint8Array;
  /** Each cell's hole by its place in `holes`, or -1 */
  hole: Int8Array;
  holes: number[];
  /** The room index one step from a cell, `cell * 4 + direction`, or -1 past the rim */
  next: Int16Array;
}

/** A grid from its parts; `holes` are room indices */
export function createStoneGrid(
  w: number,
  h: number,
  entry: number,
  exit: number,
  rock: Uint8Array,
  holes: number[],
): StoneGrid {
  const next = new Int16Array(w * h * 4).fill(-1);
  const hole = new Int8Array(w * h).fill(-1);

  for (let index = 0; index < w * h; index++) {
    const x = index % w;

    next[index * 4] = index >= w ? index - w : -1;
    next[index * 4 + 1] = x + 1 < w ? index + 1 : -1;
    next[index * 4 + 2] = index + w < w * h ? index + w : -1;
    next[index * 4 + 3] = x > 0 ? index - 1 : -1;
  }
  for (const [at, cell] of holes.entries()) {
    hole[cell] = at;
  }
  return { w, h, entry, exit, rock, hole, holes, next };
}

const GRIDS = new WeakMap<BuiltRoom, StoneGrid>();

/** The grid of a built room, from its tiles */
export function getStoneGrid(built: BuiltRoom): StoneGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const layout = readStoneRoom(built);
  const rock = new Uint8Array(room.w * room.h);
  const holes: number[] = [];

  for (let index = 0; index < room.w * room.h; index++) {
    rock[index] = isTile(tiles, getRoomCell(room, width, index), FloorTile.Wall) ? 1 : 0;
  }
  for (const cell of layout.holes) {
    holes.push(getRoomIndex(room, width, cell));
  }

  const grid = createStoneGrid(
    room.w,
    room.h,
    getRoomIndex(room, width, room.entry),
    getRoomIndex(room, width, room.exit),
    rock,
    holes,
  );

  GRIDS.set(built, grid);
  return grid;
}

/**
 * Where a stone pushed from `from` ends, the rule every search and
 * `step` share: the room index it rests on, `FELL - hole` for a stone
 * that drops into an open hole, `NO_SLIDE` for one that cannot move.
 * `occupied` marks the cells other stones stand on, `mask` the holes
 * already filled
 */
export function slideStone(
  grid: StoneGrid,
  occupied: Uint8Array,
  mask: number,
  from: number,
  direction: Direction,
): number {
  let at = from;

  for (;;) {
    const to = grid.next[at * 4 + direction];

    if (
      to < 0 ||
      grid.rock[to] === 1 ||
      occupied[to] === 1 ||
      to === grid.entry ||
      to === grid.exit
    ) {
      return at === from ? NO_SLIDE : at;
    }

    const hole = grid.hole[to];

    if (hole >= 0 && ((mask >> hole) & 1) === 0) {
      return FELL - hole;
    }
    at = to;
  }
}

/** Whether the walker may stand on a cell: not rock, not a stone, not an open hole */
function isOpenCell(grid: StoneGrid, occupied: Uint8Array, mask: number, cell: number): boolean {
  if (grid.rock[cell] === 1 || occupied[cell] === 1) {
    return false;
  }

  const hole = grid.hole[cell];

  return hole < 0 || ((mask >> hole) & 1) === 1;
}

/** The walker's distance in steps to every cell it can reach from `from`, -1 for the rest */
function floodWalk(
  grid: StoneGrid,
  occupied: Uint8Array,
  mask: number,
  from: number,
  dist: Int16Array,
  queue: Int16Array,
): void {
  dist.fill(-1);
  dist[from] = 0;
  queue[0] = from;

  let count = 1;

  for (let head = 0; head < count; head++) {
    const cell = queue[head];

    for (const direction of DIRECTIONS) {
      const to = grid.next[cell * 4 + direction];

      if (to >= 0 && dist[to] < 0 && isOpenCell(grid, occupied, mask, to)) {
        dist[to] = dist[cell] + 1;
        queue[count++] = to;
      }
    }
  }
}

/** One arrangement of the stones and filled holes */
interface Layout {
  stones: number[];
  mask: number;
}

/** What a search over pushes holds: nodes are a layout and the cell the walker arrived on */
interface Exploration {
  grid: StoneGrid;
  layouts: Layout[];
  nodeLayout: number[];
  nodeCell: number[];
  /** Steps from a node's cell to the exit, -1 when it cannot be reached */
  nodeExit: number[];
  /** Whether the node's cell reaches the entry or the exit without a push */
  nodeOut: boolean[];
  /** A node's edges, as indices into the edge arrays */
  out: number[][];
  edgeFrom: number[];
  edgeTo: number[];
  edgeCost: number[];
  /** The cell the stone stood on, and the way it was pushed */
  edgeStone: number[];
  edgeDirection: Direction[];
  /** The cell the walker stood on to push */
  edgeStand: number[];
}

function layoutKey(stones: readonly number[], mask: number): string {
  return `${stones.join(',')}:${mask}`;
}

/**
 * Walk every state reachable by pushes from the nodes at `roots` (a
 * cell each, with `stones` standing and no hole filled). Answers null
 * past the cap
 */
function exploreStones(
  grid: StoneGrid,
  stones: readonly number[],
  roots: readonly number[],
  cap: number,
): Exploration | null {
  const size = grid.w * grid.h;
  const layoutIds = new Map<string, number>();
  const nodeIds = new Map<number, number>();
  const found: Exploration = {
    grid,
    layouts: [],
    nodeLayout: [],
    nodeCell: [],
    nodeExit: [],
    nodeOut: [],
    out: [],
    edgeFrom: [],
    edgeTo: [],
    edgeCost: [],
    edgeStone: [],
    edgeDirection: [],
    edgeStand: [],
  };
  const dist = new Int16Array(size);
  const queue = new Int16Array(size);
  const occupied = new Uint8Array(size);

  // A layout, named once
  const addLayout = (list: readonly number[], mask: number): number => {
    const key = layoutKey(list, mask);
    let id = layoutIds.get(key);

    if (id == null) {
      id = found.layouts.length;
      layoutIds.set(key, id);
      found.layouts.push({ stones: [...list], mask });
    }
    return id;
  };
  // A node, named once; null past the cap
  const addNode = (layout: number, cell: number): number | null => {
    const key = layout * size + cell;
    let id = nodeIds.get(key);

    if (id == null) {
      id = found.nodeLayout.length;
      if (id >= cap) {
        return null;
      }
      nodeIds.set(key, id);
      found.nodeLayout.push(layout);
      found.nodeCell.push(cell);
      found.nodeExit.push(-1);
      found.nodeOut.push(false);
      found.out.push([]);
    }
    return id;
  };

  const first = addLayout(stones, 0);

  for (const root of roots) {
    addNode(first, root);
  }
  for (let node = 0; node < found.nodeLayout.length; node++) {
    const { stones: standing, mask } = found.layouts[found.nodeLayout[node]];

    for (const stone of standing) {
      occupied[stone] = 1;
    }
    floodWalk(grid, occupied, mask, found.nodeCell[node], dist, queue);
    found.nodeExit[node] = dist[grid.exit];
    found.nodeOut[node] = dist[grid.exit] >= 0 || dist[grid.entry] >= 0;

    // Every push: the walker stands behind a stone and walks into it
    for (const stone of standing) {
      for (const direction of DIRECTIONS) {
        const stand = grid.next[stone * 4 + turnBack(direction)];

        if (stand < 0 || dist[stand] < 0) {
          continue;
        }

        const slid = slideStone(grid, occupied, mask, stone, direction);

        if (slid === NO_SLIDE) {
          continue;
        }

        const rest: number[] = [];
        let nextMask = mask;

        for (const other of standing) {
          if (other !== stone) {
            rest.push(other);
          }
        }
        if (slid >= 0) {
          rest.push(slid);
        } else {
          nextMask |= 1 << (FELL - slid);
        }
        rest.sort(compareNumbers);

        const target = addNode(addLayout(rest, nextMask), stone);

        if (target == null) {
          return null;
        }

        const edge = found.edgeFrom.length;

        found.edgeFrom.push(node);
        found.edgeTo.push(target);
        found.edgeCost.push(dist[stand] + 1);
        found.edgeStone.push(stone);
        found.edgeDirection.push(direction);
        found.edgeStand.push(stand);
        found.out[node].push(edge);
      }
    }
    for (const stone of standing) {
      occupied[stone] = 0;
    }
  }
  return found;
}

const FAR = 0x3fffffff;

/** Shortest costs from `starts` (a cost each) over `edges`, by a bucket queue */
function runDijkstra(
  count: number,
  starts: readonly [node: number, cost: number][],
  edgesOf: (node: number) => readonly number[],
  edgeCost: readonly number[],
  edgeEnd: readonly number[],
  parent: Int32Array | null,
): Int32Array {
  const best = new Int32Array(count).fill(FAR);
  const buckets: number[][] = [];

  for (const [node, cost] of starts) {
    if (cost < best[node]) {
      best[node] = cost;
      (buckets[cost] ??= []).push(node);
    }
  }
  for (let cost = 0; cost < buckets.length; cost++) {
    for (const node of buckets[cost] ?? []) {
      if (best[node] !== cost) {
        continue;
      }
      for (const edge of edgesOf(node)) {
        const to = edgeEnd[edge];
        const total = cost + edgeCost[edge];

        if (total < best[to]) {
          best[to] = total;
          if (parent != null) {
            parent[to] = edge;
          }
          (buckets[total] ??= []).push(to);
        }
      }
    }
  }
  return best;
}

/** What a search over a room tells */
export interface StoneSearch {
  exploration: Exploration;
  /** Nodes walked, and the layouts they stand in */
  nodes: number;
  layouts: number;
  /** The shortest way in moves, or null when the room does not solve */
  length: number | null;
  /** Whether every node reached from either doorway can still reach a doorway */
  open: boolean;
  /** Each node's cost from the entry's start, `FAR` when never reached from it */
  fromEntry: Int32Array;
  /** Each node's cost to the exit, `FAR` when the room cannot be solved from it */
  toExit: Int32Array;
  /** The node the shortest way ends on */
  last: number;
  parent: Int32Array;
}

/**
 * Search a room: from the entry for the shortest way, and from both
 * doorways for a state shut off from them. `stones` are room indices.
 * Null past `cap` nodes
 */
export function searchStones(
  grid: StoneGrid,
  stones: readonly number[],
  cap = STONE_CAP,
): StoneSearch | null {
  const found = exploreStones(grid, stones, [grid.entry, grid.exit], cap);

  if (found == null) {
    return null;
  }

  const count = found.nodeLayout.length;
  const parent = new Int32Array(count).fill(-1);
  const fromEntry = runDijkstra(
    count,
    [[0, 0]],
    (node) => found.out[node],
    found.edgeCost,
    found.edgeTo,
    parent,
  );

  // The shortest way ends on the node that reaches the exit in the fewest moves in all
  let length: number | null = null;
  let last = -1;

  for (let node = 0; node < count; node++) {
    if (fromEntry[node] < FAR && found.nodeExit[node] >= 0) {
      const total = fromEntry[node] + found.nodeExit[node];

      if (length == null || total < length) {
        length = total;
        last = node;
      }
    }
  }

  // Backwards: the cost from each node to the exit, and each node's way out
  const into: number[][] = [];

  for (let node = 0; node < count; node++) {
    into.push([]);
  }
  for (let edge = 0; edge < found.edgeFrom.length; edge++) {
    into[found.edgeTo[edge]].push(edge);
  }

  const starts: [number, number][] = [];
  const outs: [number, number][] = [];

  for (let node = 0; node < count; node++) {
    if (found.nodeExit[node] >= 0) {
      starts.push([node, found.nodeExit[node]]);
    }
    if (found.nodeOut[node]) {
      outs.push([node, 0]);
    }
  }

  const toExit = runDijkstra(
    count,
    starts,
    (node) => into[node],
    found.edgeCost,
    found.edgeFrom,
    null,
  );
  const toDoor = runDijkstra(
    count,
    outs,
    (node) => into[node],
    found.edgeCost,
    found.edgeFrom,
    null,
  );
  let open = true;

  for (let node = 0; node < count; node++) {
    open &&= toDoor[node] < FAR;
  }
  return {
    exploration: found,
    nodes: count,
    layouts: found.layouts.length,
    length,
    open,
    fromEntry,
    toExit,
    last,
    parent,
  };
}

/** One push of a way through, in room indices */
export interface StonePush {
  /** The stone that moved, as the cell it stood on and the one it came to rest on (-1 when it fell in a hole) */
  from: number;
  to: number;
  direction: Direction;
}

/** The pushes of the shortest way, in order, or null */
export function readStonePushes(search: StoneSearch): StonePush[] | null {
  if (search.length == null) {
    return null;
  }

  const found = search.exploration;
  const edges: number[] = [];

  for (
    let node = search.last;
    search.parent[node] >= 0;
    node = found.edgeFrom[search.parent[node]]
  ) {
    edges.push(search.parent[node]);
  }
  edges.reverse();

  const pushes: StonePush[] = [];

  for (const edge of edges) {
    const before = found.layouts[found.nodeLayout[found.edgeFrom[edge]]];
    const after = found.layouts[found.nodeLayout[found.edgeTo[edge]]];
    const from = found.edgeStone[edge];
    let to = -1;

    // A stone that came to rest is the one cell of `after` that was not in `before`
    for (const cell of after.stones) {
      if (!before.stones.includes(cell)) {
        to = cell;
      }
    }
    pushes.push({
      from,
      to: after.stones.length < before.stones.length ? -1 : to,
      direction: found.edgeDirection[edge],
    });
  }
  return pushes;
}

/** The steps from one cell to another over open ground, as directions, or null */
function findWalk(
  grid: StoneGrid,
  stones: readonly number[],
  mask: number,
  from: number,
  to: number,
): Direction[] | null {
  const occupied = new Uint8Array(grid.w * grid.h);
  const dist = new Int16Array(grid.w * grid.h);
  const queue = new Int16Array(grid.w * grid.h);

  for (const stone of stones) {
    occupied[stone] = 1;
  }
  floodWalk(grid, occupied, mask, from, dist, queue);
  if (dist[to] < 0) {
    return null;
  }

  // Back from the goal, each step to a neighbour one closer
  const steps: Direction[] = [];

  for (let cell = to; cell !== from;) {
    for (const direction of DIRECTIONS) {
      const before = grid.next[cell * 4 + direction];

      if (before >= 0 && dist[before] === dist[cell] - 1 && dist[before] >= 0) {
        steps.push(turnBack(direction));
        cell = before;
        break;
      }
    }
  }
  return steps.reverse();
}

/** The shortest way as moves, walking between the pushes, or null */
export function readStoneMoves(search: StoneSearch): Direction[] | null {
  if (search.length == null) {
    return null;
  }

  const found = search.exploration;
  const { grid } = found;
  const edges: number[] = [];

  for (
    let node = search.last;
    search.parent[node] >= 0;
    node = found.edgeFrom[search.parent[node]]
  ) {
    edges.push(search.parent[node]);
  }
  edges.reverse();

  const moves: Direction[] = [];
  let at = grid.entry;

  for (const edge of edges) {
    const layout = found.layouts[found.nodeLayout[found.edgeFrom[edge]]];
    const walk = findWalk(grid, layout.stones, layout.mask, at, found.edgeStand[edge]);

    if (walk == null) {
      return null;
    }
    moves.push(...walk, found.edgeDirection[edge]);
    at = found.edgeStone[edge];
  }

  const layout = found.layouts[found.nodeLayout[search.last]];
  const walk = findWalk(grid, layout.stones, layout.mask, at, grid.exit);

  if (walk == null) {
    return null;
  }
  moves.push(...walk);
  return moves;
}

/** What a room's pushes tell about its puzzle */
export interface StoneAnalysis {
  nodes: number;
  layouts: number;
  /** The shortest way in moves */
  length: number | null;
  open: boolean;
  /** Distinct stones the shortest way slides */
  slid: number;
  /** Pushes the walker can make at the start, and how many of them leave a room that cannot be solved */
  pushes: number;
  stranding: number;
  /**
   * What the obvious push does: the first stone the walker reaches pushed
   * toward the nearest hole. `shortest` when it starts a shortest way,
   * `wrong` when it does not, `strands` when it leaves the room unsolvable,
   * `none` when no stone can be pushed that way
   */
  obvious: 'shortest' | 'wrong' | 'strands' | 'none';
}

/** The distance in cells, counting each axis once */
function measureApart(grid: StoneGrid, one: number, two: number): number {
  return (
    Math.abs((one % grid.w) - (two % grid.w)) +
    Math.abs(Math.floor(one / grid.w) - Math.floor(two / grid.w))
  );
}

/**
 * The obvious push at the start, as its edge: of the stones the walker
 * can push, the nearest by walking, pushed along the axis that runs
 * toward the nearest hole
 */
function findObviousEdge(search: StoneSearch): number {
  const found = search.exploration;
  const { grid } = found;
  const edges = found.out[0];

  // Stones in the order the walker reaches them
  const reach = new Map<number, number>();

  for (const edge of edges) {
    const cost = found.edgeCost[edge];

    reach.set(found.edgeStone[edge], Math.min(reach.get(found.edgeStone[edge]) ?? FAR, cost));
  }

  const order = [...reach.keys()].sort(
    (one, two) => (reach.get(one) ?? 0) - (reach.get(two) ?? 0) || one - two,
  );

  for (const stone of order) {
    let hole = grid.holes[0];

    for (const other of grid.holes) {
      if (measureApart(grid, stone, other) < measureApart(grid, stone, hole)) {
        hole = other;
      }
    }

    const across = (hole % grid.w) - (stone % grid.w);
    const down = Math.floor(hole / grid.w) - Math.floor(stone / grid.w);
    const horizontal: Direction = across >= 0 ? 1 : 3;
    const vertical: Direction = down >= 0 ? 2 : 0;
    const wanted =
      Math.abs(across) >= Math.abs(down) ? [horizontal, vertical] : [vertical, horizontal];

    for (const direction of wanted) {
      if ((direction === horizontal ? across : down) === 0) {
        continue;
      }
      for (const edge of edges) {
        if (found.edgeStone[edge] === stone && found.edgeDirection[edge] === direction) {
          return edge;
        }
      }
    }
  }
  return -1;
}

/** A room's analysis, or null past the search cap */
export function analyseStoneRoom(grid: StoneGrid, stones: readonly number[]): StoneAnalysis | null {
  const search = searchStones(grid, stones);

  if (search == null) {
    return null;
  }

  const found = search.exploration;
  const pushes = readStonePushes(search);
  const slid = new Set<number>();
  const standing = new Map<number, number>();

  for (const stone of stones) {
    standing.set(stone, stone);
  }
  for (const push of pushes ?? []) {
    const id = standing.get(push.from) ?? push.from;

    slid.add(id);
    standing.delete(push.from);
    if (push.to >= 0) {
      standing.set(push.to, id);
    }
  }

  let stranding = 0;

  for (const edge of found.out[0]) {
    stranding += search.toExit[found.edgeTo[edge]] >= FAR ? 1 : 0;
  }

  let obvious: StoneAnalysis['obvious'] = 'none';
  const edge = findObviousEdge(search);

  if (edge >= 0 && search.length != null) {
    const to = found.edgeTo[edge];

    if (search.toExit[to] >= FAR) {
      obvious = 'strands';
    } else {
      obvious = found.edgeCost[edge] + search.toExit[to] === search.length ? 'shortest' : 'wrong';
    }
  }
  return {
    nodes: search.nodes,
    layouts: search.layouts,
    length: search.length,
    open: search.open,
    slid: slid.size,
    pushes: found.out[0].length,
    stranding,
    obvious,
  };
}

function stepStoneRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, width } = built;
  const grid = getStoneGrid(built);
  const own = readOwnState(state);
  const layout = readStoneRoom(built);
  const to = stepInRoom(room, width, state.player, direction);

  if (to < 0) {
    return { state, changed: [] };
  }

  const target = getRoomIndex(room, width, to);
  const occupied = new Uint8Array(grid.w * grid.h);
  let mask = 0;

  for (const stone of own.stones) {
    occupied[getRoomIndex(room, width, stone)] = 1;
  }
  for (const [at, hole] of layout.holes.entries()) {
    mask += own.filled.includes(hole) ? 1 << at : 0;
  }

  // Walked onto open floor, or refused by rock and an open hole
  if (occupied[target] === 0) {
    if (!isOpenCell(grid, occupied, mask, target)) {
      return { state, changed: [] };
    }
    return { state: { player: to, extra: state.extra }, changed: [] };
  }

  // A push: the stone slides on, and the walker takes its place
  const slid = slideStone(grid, occupied, mask, target, direction);

  if (slid === NO_SLIDE) {
    return { state, changed: [] };
  }

  const stones: number[] = [];
  const filled = [...own.filled];

  for (const stone of own.stones) {
    if (stone !== to) {
      stones.push(stone);
    }
  }

  let landing: number;

  if (slid >= 0) {
    landing = getRoomCell(room, width, slid);
    stones.push(landing);
  } else {
    landing = layout.holes[FELL - slid];
    filled.push(landing);
  }

  const next: StoneState = {
    stones: stones.sort(compareNumbers),
    filled: filled.sort(compareNumbers),
  };

  return { state: { player: to, extra: next }, changed: [to, landing] };
}

/** The room's cached search from its start, so `solve` and the build agree */
const SOLUTIONS = new WeakMap<BuiltRoom, Direction[] | null>();

function solveStoneRoom(built: BuiltRoom): Direction[] | null {
  if (SOLUTIONS.has(built)) {
    return SOLUTIONS.get(built) ?? null;
  }

  const { room, width } = built;
  const grid = getStoneGrid(built);
  const own = readOwnState(built.start);
  const stones: number[] = [];

  for (const stone of own.stones) {
    stones.push(getRoomIndex(room, width, stone));
  }

  const search = searchStones(grid, stones.sort(compareNumbers));
  const moves = search == null ? null : readStoneMoves(search);

  SOLUTIONS.set(built, moves);
  return moves;
}

/** A drawn room before it is laid into the floor, in room indices */
export interface StoneLayout {
  grid: StoneGrid;
  stones: number[];
}

/** The abstract frame a room is drawn in: the entry to the exit runs along `a` */
interface Frame {
  /** The length of the room along a and across it */
  A: number;
  B: number;
  entryA: number;
  exitA: number;
  /** The entry's and exit's cross coordinate */
  entryB: number;
  exitB: number;
  /** The room index of an abstract cell */
  place: (a: number, b: number) => number;
}

function createFrame(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  swap: boolean,
): Frame {
  const entryX = entry % w;
  const entryY = Math.floor(entry / w);
  const exitX = exit % w;
  const exitY = Math.floor(exit / w);
  const down = Math.abs(entryY - exitY) > Math.abs(entryX - exitX) !== swap;
  const A = down ? h : w;
  const B = down ? w : h;
  const entryA = down ? entryY : entryX;
  const exitA = down ? exitY : exitX;
  const flipA = entryA > exitA;
  const flipB = rng.random() < 0.5;
  const place = (a: number, b: number): number => {
    const along = flipA ? A - 1 - a : a;
    const across = flipB ? B - 1 - b : b;

    return down ? along * w + across : across * w + along;
  };
  const locate = (cell: number): [number, number] => {
    const along = down ? Math.floor(cell / w) : cell % w;
    const across = down ? cell % w : Math.floor(cell / w);

    return [flipA ? A - 1 - along : along, flipB ? B - 1 - across : across];
  };
  const [ea, eb] = locate(entry);
  const [xa, xb] = locate(exit);

  return { A, B, entryA: ea, exitA: xa, entryB: eb, exitB: xb, place };
}

/** What the drawing of one room keeps, in abstract cells (`b * A + a`) */
interface Plan {
  frame: Frame;
  rock: Uint8Array;
  hole: Uint8Array;
  /** Cells rock may never take: the doorways and the cells beside them */
  free: Uint8Array;
  /** Cells a stone slides across */
  lane: Uint8Array;
  /** Cells a stone or the walker stands on at some point: 1 for a stop, a stand or a block, 2 for a stone's first cell */
  spot: Uint8Array;
  /** Where each stone starts */
  starts: number[];
  /** Columns before the wall, the wall's first column and the row of the passage */
  zone: number;
  row: number;
}

function inPlan(plan: Plan, a: number, b: number): boolean {
  return a >= 0 && b >= 0 && a < plan.frame.A && b < plan.frame.B;
}

function indexPlan(plan: Plan, a: number, b: number): number {
  return b * plan.frame.A + a;
}

/** The 2 by 2 blocks of rock that cover the cell (a, b), as top left corners, that lie where rock may go */
function listBlocks(plan: Plan, a: number, b: number): [number, number][] {
  const blocks: [number, number][] = [];

  for (let top = b - 1; top <= b; top++) {
    for (let left = a - 1; left <= a; left++) {
      let fits = true;

      for (let y = top; y <= top + 1; y++) {
        for (let x = left; x <= left + 1; x++) {
          if (!inPlan(plan, x, y) || x >= plan.zone) {
            fits = false;
            continue;
          }

          const at = indexPlan(plan, x, y);

          if (
            plan.rock[at] === 1 ||
            plan.hole[at] === 1 ||
            plan.free[at] === 1 ||
            plan.lane[at] === 1 ||
            plan.spot[at] !== 0
          ) {
            fits = false;
          }
        }
      }
      if (fits) {
        blocks.push([left, top]);
      }
    }
  }
  return blocks;
}

function layBlock(plan: Plan, left: number, top: number): void {
  for (let y = top; y <= top + 1; y++) {
    for (let x = left; x <= left + 1; x++) {
      plan.rock[indexPlan(plan, x, y)] = 1;
    }
  }
}

const STEP_A = [0, 1, 0, -1];
const STEP_B = [-1, 0, 1, 0];

/** The abstract steps of a slide: along a (1, 3) or across it (0, 2) */
function stepOf(direction: number): [number, number] {
  return [STEP_A[direction], STEP_B[direction]];
}

/** Whether a cell may hold a stone's first or resting cell, a stand or a block: nothing is there yet */
function isUnused(plan: Plan, a: number, b: number): boolean {
  if (!inPlan(plan, a, b) || a >= plan.zone) {
    return false;
  }

  const at = indexPlan(plan, a, b);

  return plan.rock[at] === 0 && plan.hole[at] === 0 && plan.spot[at] === 0 && plan.lane[at] === 0;
}

/**
 * Draw one stone: it ends sliding east along the passage's row from a
 * resting cell on it, comes to that cell along a column against a
 * block, and before that along rows and columns by turns, each slide
 * stopping against a block of its own. Answers where the stone starts,
 * or -1 when this draw did not fit
 */
function drawChain(rng: AleaRNG, plan: Plan, extras: number): number {
  const { zone, row } = plan;
  const rest = 2 + rollBelow(rng, Math.max(1, zone - 3));

  // The resting cell on the passage's row, with the walker's cell behind it. Stones rest on the
  // row one after another, so a cell another stone used there is free to use again
  for (const a of [rest, rest - 1]) {
    const at = indexPlan(plan, a, row);

    if (plan.rock[at] === 1 || plan.free[at] === 1 || plan.spot[at] === 2) {
      return -1;
    }
  }
  plan.spot[indexPlan(plan, rest, row)] = 1;
  plan.spot[indexPlan(plan, rest - 1, row)] = 1;

  // The row from there to the wall is the stone's last slide, and a stone resting on it must go first
  for (let a = rest + 1; a < zone; a++) {
    plan.lane[indexPlan(plan, a, row)] = 1;
  }

  let stopA = rest;
  let stopB = row;
  // The first slide runs down a column, the next along a row, and so on
  let vertical = true;

  for (let slide = 0; slide <= extras; slide++) {
    let placed = false;

    for (let tries = 0; tries < 40 && !placed; tries++) {
      const flip = rng.random() < 0.5;
      let direction = flip ? 1 : 3;

      if (vertical) {
        direction = flip ? 0 : 2;
      }
      const [da, db] = stepOf(direction);
      const length = 2 + rollBelow(rng, 5);
      const startA = stopA - da * length;
      const startB = stopB - db * length;
      const standA = startA - da;
      const standB = startB - db;
      const blockA = stopA + da;
      const blockB = stopB + db;

      if (!inPlan(plan, standA, standB) || !isUnused(plan, startA, startB)) {
        continue;
      }
      if (standA >= plan.zone) {
        continue;
      }

      // The cells the stone crosses on the way: free of rock, of stops and of other stones' stands
      let clear = true;

      for (let step = 1; step < length; step++) {
        const at = indexPlan(plan, startA + da * step, startB + db * step);

        clear &&= plan.rock[at] === 0 && plan.hole[at] === 0 && plan.spot[at] !== 1;
        clear &&= startA + da * step < plan.zone;
      }

      // The stand must be open ground and not a stop of another slide
      const standAt = indexPlan(plan, standA, standB);

      clear &&= plan.rock[standAt] === 0 && plan.hole[standAt] === 0 && plan.spot[standAt] !== 1;
      if (!clear) {
        continue;
      }

      // The block that stops the stone, unless the rim or rock does already
      let block: [number, number] | null = null;

      if (inPlan(plan, blockA, blockB) && plan.rock[indexPlan(plan, blockA, blockB)] === 0) {
        const options = listBlocks(plan, blockA, blockB);

        // A block may not touch the cells this slide uses
        const usable: [number, number][] = [];

        for (const [left, top] of options) {
          let touches = false;

          for (const [x, y] of [
            [startA, startB],
            [standA, standB],
            [stopA, stopB],
          ]) {
            touches ||= x >= left && x <= left + 1 && y >= top && y <= top + 1;
          }
          for (let step = 1; step < length; step++) {
            const x = startA + da * step;
            const y = startB + db * step;

            touches ||= x >= left && x <= left + 1 && y >= top && y <= top + 1;
          }
          if (!touches) {
            usable.push([left, top]);
          }
        }
        if (usable.length === 0) {
          continue;
        }
        block = usable[rollBelow(rng, usable.length)];
      }
      if (block != null) {
        layBlock(plan, block[0], block[1]);
      }
      plan.spot[indexPlan(plan, startA, startB)] = 1;
      plan.spot[standAt] = Math.max(plan.spot[standAt], 1);
      for (let step = 1; step < length; step++) {
        plan.lane[indexPlan(plan, startA + da * step, startB + db * step)] = 1;
      }
      stopA = startA;
      stopB = startB;
      placed = true;
    }
    if (!placed) {
      return -1;
    }
    vertical = !vertical;
  }
  plan.spot[indexPlan(plan, stopA, stopB)] = 2;
  return indexPlan(plan, stopA, stopB);
}

/** A plan with the wall and its passage laid, or null when the doorways leave no room for it */
function drawWall(rng: AleaRNG, frame: Frame, depth: number): Plan | null {
  const { A, B } = frame;
  let stones = getStoneCount(depth);

  // The most stones the room between the doorways holds: the wall is as thick as the stones are many
  for (; stones >= 1; stones--) {
    const thick = Math.max(2, stones);
    const first = Math.max(5, frame.entryA + 2);
    const last = Math.min(frame.exitA - thick - 1, A - thick - 2);

    if (last >= first) {
      // The wall stands 2 to 4 cells short of the far rim, so the landing past it is short and the
      // stones' side is most of the room; a doorway that sits nearer the wall leaves a shorter one
      const zone = Math.max(first, last - rollBelow(rng, 3));
      const row = 2 + rollBelow(rng, B - 4);
      const plan: Plan = {
        frame,
        rock: new Uint8Array(A * B),
        hole: new Uint8Array(A * B),
        free: new Uint8Array(A * B),
        lane: new Uint8Array(A * B),
        spot: new Uint8Array(A * B),
        starts: [],
        zone,
        row,
      };

      // The doorways and the cells round them stay open
      for (const [a, b] of [
        [frame.entryA, frame.entryB],
        [frame.exitA, frame.exitB],
      ]) {
        for (let y = b - 1; y <= b + 1; y++) {
          for (let x = a - 1; x <= a + 1; x++) {
            if (inPlan(plan, x, y)) {
              plan.free[indexPlan(plan, x, y)] = 1;
            }
          }
        }
      }

      // The wall across the room, with a row of holes through it
      const holeFrom = thick - stones === 0 ? 0 : rollBelow(rng, thick - stones + 1);

      for (let a = zone; a < zone + thick; a++) {
        for (let b = 0; b < B; b++) {
          if (b !== row) {
            plan.rock[indexPlan(plan, a, b)] = 1;
          } else if (a >= zone + holeFrom && a < zone + holeFrom + stones) {
            plan.hole[indexPlan(plan, a, b)] = 1;
          }
        }
      }
      return plan;
    }
  }
  return null;
}

/** The layout of a plan, in room indices, with the stones starting where the chains put them */
function readPlan(plan: Plan, w: number, h: number): StoneLayout {
  const { frame } = plan;
  const rock = new Uint8Array(w * h);
  const holes: number[] = [];

  for (let b = 0; b < frame.B; b++) {
    for (let a = 0; a < frame.A; a++) {
      const at = indexPlan(plan, a, b);

      rock[frame.place(a, b)] = plan.rock[at];
      if (plan.hole[at] === 1) {
        holes.push(frame.place(a, b));
      }
    }
  }

  // Holes in the order a stone sliding east along the row meets them
  const ordered: number[] = [];

  for (let a = 0; a < frame.A; a++) {
    if (plan.hole[indexPlan(plan, a, plan.row)] === 1) {
      ordered.push(frame.place(a, plan.row));
    }
  }

  const stones: number[] = [];

  for (const start of plan.starts) {
    stones.push(frame.place(start % frame.A, Math.floor(start / frame.A)));
  }

  const entry = frame.place(frame.entryA, frame.entryB);
  const exit = frame.place(frame.exitA, frame.exitB);

  return {
    grid: createStoneGrid(w, h, entry, exit, rock, ordered),
    stones: stones.sort(compareNumbers),
  };
}

/** Scatter a few blocks of rock that stop a slide where it should not, off every cell a slide uses */
function drawDecoys(rng: AleaRNG, plan: Plan, count: number): void {
  for (let tries = 0; tries < count * 8 && count > 0; tries++) {
    const a = rollBelow(rng, plan.zone);
    const b = rollBelow(rng, plan.frame.B);
    const options = listBlocks(plan, a, b);

    if (options.length > 0) {
      const [left, top] = options[rollBelow(rng, options.length)];

      layBlock(plan, left, top);
      count--;
    }
  }
}

/** How many decoy blocks a room takes at a depth */
function getDecoys(depth: number): number {
  return 5 + depth;
}

/** Draw one layout: the wall, a chain for each stone and the decoys; null when the draw did not fit */
export function drawStoneLayout(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  depth: number,
): StoneLayout | null {
  // The wall runs across the room's longer way between the doorways, or the other when that leaves no room
  let frame = createFrame(rng, w, h, entry, exit, false);
  let plan = drawWall(rng, frame, depth);

  if (plan == null) {
    frame = createFrame(rng, w, h, entry, exit, true);
    plan = drawWall(rng, frame, depth);
  }
  if (plan == null) {
    return null;
  }

  let stones = 0;

  for (let at = plan.zone; at < plan.frame.A; at++) {
    stones += plan.hole[indexPlan(plan, at, plan.row)];
  }
  for (let stone = 0; stone < stones; stone++) {
    // A chain that does not fit is drawn again from the plan as it was
    const saved = [plan.rock.slice(), plan.lane.slice(), plan.spot.slice()];
    let start = -1;

    for (let tries = 0; tries < CHAIN_TRIES && start < 0; tries++) {
      start = drawChain(rng, plan, ((depth + 1) >> 2) + rollBelow(rng, 2));
      if (start < 0) {
        plan.rock.set(saved[0]);
        plan.lane.set(saved[1]);
        plan.spot.set(saved[2]);
      }
    }
    if (start < 0) {
      return null;
    }
    plan.starts.push(start);
  }
  drawDecoys(rng, plan, getDecoys(depth));
  return readPlan(plan, w, h);
}

/** What a draw is judged on */
function rateLayout(layout: StoneLayout, depth: number): number {
  const analysis = analyseStoneRoom(layout.grid, layout.stones);

  if (analysis?.length == null || !analysis.open) {
    return -1;
  }

  const [min, max] = getStoneBand(depth);

  if (analysis.length < min || analysis.length > max) {
    return -1;
  }
  return analysis.obvious === 'shortest' ? 0 : 1;
}

/**
 * Layouts are drawn until one is kept, up to `DRAW_TRIES`: the layout is
 * null, and `tries` the cap, when none was
 */
export function drawStoneRoom(
  rng: AleaRNG,
  w: number,
  h: number,
  entry: number,
  exit: number,
  depth: number,
): { layout: StoneLayout | null; tries: number } {
  for (let tries = 1; tries <= DRAW_TRIES; tries++) {
    const layout = drawStoneLayout(rng, w, h, entry, exit, depth);

    if (layout != null && rateLayout(layout, depth) === 1) {
      return { layout, tries };
    }
  }
  return { layout: null, tries: DRAW_TRIES };
}

function buildStoneRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const { layout } = drawStoneRoom(rng, room.w, room.h, entry, exit, depth);

  clearRoom(room, tiles, width);

  // The fallback: a room no draw could fit is left bare, which solves by walking and is
  // outside the band, so the tests pin that it is never used
  const stones: number[] = [];
  const holes: number[] = [];

  if (layout != null) {
    for (let index = 0; index < room.w * room.h; index++) {
      const cell = getRoomCell(room, width, index);

      if (layout.grid.rock[index] === 1) {
        tiles[cell] = FloorTile.Wall;
      }
    }
    for (const hole of layout.grid.holes) {
      const cell = getRoomCell(room, width, hole);

      tiles[cell] = FloorTile.Hole;
      holes.push(cell);
    }
    for (const stone of layout.stones) {
      const cell = getRoomCell(room, width, stone);

      tiles[cell] = FloorTile.Stone;
      stones.push(cell);
    }
  }
  return {
    theme: PuzzleTheme.Stones,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: { stones, filled: [] } satisfies StoneState },
    doors: [],
    extra: { holes } satisfies StoneRoom,
  };
}
