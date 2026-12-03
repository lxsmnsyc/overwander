import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile } from '../../../data/overworld/dungeon-floors';
import type { Floor } from '../floor';
import {
  expandSteps,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  readDirections,
  rollBelow,
  searchGrid,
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
 * Ledges, after the Bell Tower of HeartGold and SoulSilver (the Tin
 * Tower of Gold, Silver and Crystal). The room is one level: pieces of
 * plank walkway, narrow paths and small platforms, over a void the
 * walker cannot enter. One-way ramps join the pieces. A ramp is crossed
 * only the way it faces, in one move that carries the walker over the
 * ramp's cell onto the piece beyond; walked into from any other way it
 * is shut. Ramps face any of the four ways. The puzzle is the order of
 * the ramps that reaches the exit.
 *
 * The room is built from a graph, not searched for. The floor of the
 * room is cut into a lattice of slots, each slot holds at most one
 * piece, and two neighbouring slots are joined by a ramp in the gap
 * between them or not at all.
 * - One chain of pieces runs from the entry to the exit, one ramp
 *   between each two, `chain` ramps in all (more at depth).
 * - Each piece of the chain also offers a decoy ramp. A decoy leads into
 *   a branch of one to three pieces whose only ramps lead on through the
 *   branch, then back to a chain piece earlier than the one it left (the
 *   entry piece for the first), or into a branch that already does.
 *   A decoy never leads ahead, so the exit is reached only by the
 *   chain's ramps in order.
 * - Every piece has a way back to the entry piece, so nobody is stranded.
 * - The last piece of some branches is a reward platform.
 *
 * Walls are not laid: void is its own tile, so the wall mend has no
 * island to widen.
 */

/** One piece of walkway, by its slot in the lattice */
export interface LedgePiece {
  /** The slot's index in the lattice, row by row */
  slot: number;
  /** Where on the chain the piece stands, or -1 for a branch piece */
  order: number;
  /** For a branch piece, the chain piece its branch returns to, or -1 */
  back: number;
  /** The room indices the piece walks on */
  cells: number[];
  /** Whether the piece is a reward platform */
  reward: boolean;
}

export type LedgeRampKind = 'chain' | 'decoy' | 'funnel' | 'return';

/** One ramp: the cell it stands on, the way it faces and the pieces it joins */
export interface LedgeRamp {
  cell: number;
  facing: Direction;
  /** Indices into `pieces` */
  from: number;
  to: number;
  kind: LedgeRampKind;
  /** For a chain ramp, its place in the chain from 1, otherwise 0 */
  order: number;
}

/** What the room is built with, kept on `BuiltRoom.extra` */
export interface LedgeRoom {
  /** Each room cell by room index: the way its ramp faces, or -1 for any other cell */
  lips: number[];
  pieces: LedgePiece[];
  ramps: LedgeRamp[];
  /** Piece indices from the entry piece to the exit piece */
  chain: number[];
  /** The middle cell of each reward platform, as room indices */
  rewards: number[];
}

function isLedgeRoom(value: unknown): value is LedgeRoom {
  return hasKeys(value, ['lips', 'pieces', 'ramps', 'chain', 'rewards']);
}

/** What a ledge room was built with */
export function readLedgeRoom(built: BuiltRoom): LedgeRoom {
  if (!isLedgeRoom(built.extra)) {
    throw new Error('not a ledge room');
  }
  return built.extra;
}

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];

/** How many lattices are cut, and how many chains drawn on each, before the length gives way */
const LATTICES = 32;
const DRAWS = 5;

/** How many slots of a branch are new at most */
const BRANCH_MAX = 4;

/** The most ramps a chain holds */
const CHAIN_MAX = 6;

export default function createLedgePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Ledges,
    build: buildLedgeRoom,
    solve: solveLedgeRoom,
    band: getLedgeBand,
    step: stepLedgeRoom,
    tiles: [FloorTile.Ledge, FloorTile.Void, FloorTile.Plank],
    size: [15, 17, 11, 13],
  };
}

/** The ramps of the chain at a depth */
export function getChainLength(depth: number): number {
  return Math.min(CHAIN_MAX, 3 + depth);
}

function getLedgeBand(depth: number): [number, number] {
  return [getChainLength(depth) - 1, 90];
}

/** A room read once into room-index arrays */
interface LedgeGrid {
  w: number;
  h: number;
  /** The way each cell's ramp faces, or -1 */
  lip: Int8Array;
  /** 1 for a cell the walker cannot stand on or enter: void or rock */
  shut: Uint8Array;
}

const GRIDS = new WeakMap<BuiltRoom, LedgeGrid>();

function getLedgeGrid(built: BuiltRoom): LedgeGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const grid: LedgeGrid = {
    w: room.w,
    h: room.h,
    lip: Int8Array.from(readLedgeRoom(built).lips),
    shut: new Uint8Array(room.w * room.h),
  };

  for (let index = 0; index < room.w * room.h; index++) {
    const tile: FloorTile = tiles[getRoomCell(room, width, index)];

    grid.shut[index] = tile === FloorTile.Void || tile === FloorTile.Wall ? 1 : 0;
  }

  GRIDS.set(built, grid);
  return grid;
}

/** The room index one step on, or -1 past the rim */
function stepGrid(grid: LedgeGrid, index: number, direction: Direction): number {
  const x = (index % grid.w) + STEP_X[direction];
  const y = Math.floor(index / grid.w) + STEP_Y[direction];

  return x < 0 || y < 0 || x >= grid.w || y >= grid.h ? -1 : y * grid.w + x;
}

/**
 * One step of the walker by room index, the rule every search and
 * `step` share. A plank is walked, void is not. A ramp is never stood
 * on: walking into it the way it faces carries the walker over it onto
 * the plank beyond (two cells in one move, the hop the earlier ledge
 * rooms used), and walking into it any other way goes nowhere. A move
 * that goes nowhere answers the same index
 */
function moveLedges(grid: LedgeGrid, player: number, direction: Direction): number {
  const to = stepGrid(grid, player, direction);

  if (to < 0 || grid.shut[to] === 1) {
    return player;
  }
  if (grid.lip[to] < 0) {
    return to;
  }
  if (grid.lip[to] !== direction) {
    return player;
  }

  const beyond = stepGrid(grid, to, direction);

  return beyond >= 0 && grid.shut[beyond] === 0 && grid.lip[beyond] < 0 ? beyond : player;
}

function stepLedgeRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, width } = built;
  const grid = getLedgeGrid(built);
  const player = getRoomIndex(room, width, state.player);
  const next = moveLedges(grid, player, direction);

  if (next === player) {
    return { state, changed: [] };
  }
  return { state: { player: getRoomCell(room, width, next), extra: null }, changed: [] };
}

function solveLedgeRoom(built: BuiltRoom): Direction[] | null {
  const { room, width } = built;
  const grid = getLedgeGrid(built);
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player),
    expand: (cell) => expandSteps(cell, (from, direction) => moveLedges(grid, from, direction)),
    isGoal: (cell) => cell === exit,
  });

  return found?.length == null ? null : readDirections(found.path);
}

/** What the board draws of one cell of a ledge room */
export type LedgeLook =
  | { kind: 'void' }
  | { kind: 'plank'; open: number; reward: boolean }
  | { kind: 'ramp'; facing: Direction };

const LOOKS = new WeakMap<Floor, Map<number, LedgeLook>>();

/**
 * What the board draws of the ledge rooms on a floor: for each ramp, plank
 * and void cell, as floor cells. A plank's `open` has a bit (1 north, 2
 * east, 4 south, 8 west) for each side that borders void
 */
export function readLedgeLooks(floor: Floor): Map<number, LedgeLook> {
  const kept = LOOKS.get(floor);

  if (kept != null) {
    return kept;
  }

  const looks = new Map<number, LedgeLook>();

  for (const puzzle of floor.puzzles) {
    if (puzzle.theme !== PuzzleTheme.Ledges || !isLedgeRoom(puzzle.built.extra)) {
      continue;
    }

    const { room, width, tiles } = puzzle.built;
    const { lips, rewards } = puzzle.built.extra;
    const marked = new Set<number>(rewards);

    for (let index = 0; index < lips.length; index++) {
      const cell = getRoomCell(room, width, index);
      const tile: FloorTile = tiles[cell];

      if (tile === FloorTile.Void) {
        looks.set(cell, { kind: 'void' });
      } else if (tile === FloorTile.Ledge) {
        looks.set(cell, { kind: 'ramp', facing: turnDirection(0, lips[index]) });
      } else if (tile === FloorTile.Plank) {
        let open = 0;

        for (const direction of DIRECTIONS) {
          const next = stepRoomCell(room, index, direction);

          if (next >= 0) {
            const beside: FloorTile = tiles[getRoomCell(room, width, next)];

            open |= beside === FloorTile.Void ? 1 << direction : 0;
          }
        }
        looks.set(cell, { kind: 'plank', open, reward: marked.has(index) });
      }
    }
  }
  LOOKS.set(floor, looks);
  return looks;
}

/** The room index beside `index`, or -1 past the rim */
function stepRoomCell(room: PuzzleRoom, index: number, direction: Direction): number {
  const x = (index % room.w) + STEP_X[direction];
  const y = Math.floor(index / room.w) + STEP_Y[direction];

  return x < 0 || y < 0 || x >= room.w || y >= room.h ? -1 : y * room.w + x;
}

/** The ramp cells of the ledge rooms on a floor and the way each faces, as floor cells */
export function readLedgeLips(floor: Floor): Map<number, Direction> {
  const lips = new Map<number, Direction>();

  for (const [cell, look] of readLedgeLooks(floor)) {
    if (look.kind === 'ramp') {
      lips.set(cell, look.facing);
    }
  }
  return lips;
}

/** A span of the room along one axis: slots are cut from spans with a one-cell gap between */
interface Span {
  from: number;
  size: number;
}

/** The lattice a room is cut into */
interface Lattice {
  room: PuzzleRoom;
  cols: Span[];
  rows: Span[];
}

/** Cuts `size` cells into `count` spans of 2 to 4 cells with a one-cell gap between each two */
function cutSpans(rng: AleaRNG, size: number, count: number): Span[] | null {
  const sizes: number[] = [];
  let left = size - (count - 1) - 2 * count;

  if (left < 0 || left > 2 * count) {
    return null;
  }
  for (let at = 0; at < count; at++) {
    sizes.push(2);
  }
  while (left > 0) {
    const at = rollBelow(rng, count);

    if (sizes[at] < 4) {
      sizes[at]++;
      left--;
    }
  }

  const spans: Span[] = [];
  let from = 0;

  for (const each of sizes) {
    spans.push({ from, size: each });
    from += each + 1;
  }
  return spans;
}

/** How many slots a side is cut into: as many as fit, or one or two fewer for a freer lattice */
function pickCount(rng: AleaRNG, size: number): number {
  const base = Math.min(6, Math.max(3, Math.floor((size + 1) / 3)));
  const fewer = base - 1 - (rollBelow(rng, 3) === 0 ? 1 : 0);

  if (fewer >= 3 && size - (fewer - 1) <= 4 * fewer && rollBelow(rng, 2) === 0) {
    return fewer;
  }
  return base;
}

/** The slot a room cell lies in, or -1 for a gap */
function findSlot(lattice: Lattice, index: number): number {
  const x = index % lattice.room.w;
  const y = Math.floor(index / lattice.room.w);
  let col = -1;
  let row = -1;

  for (const [at, span] of lattice.cols.entries()) {
    if (x >= span.from && x < span.from + span.size) {
      col = at;
    }
  }
  for (const [at, span] of lattice.rows.entries()) {
    if (y >= span.from && y < span.from + span.size) {
      row = at;
    }
  }
  return col < 0 || row < 0 ? -1 : row * lattice.cols.length + col;
}

/** The slots beside a slot, with the way to each */
function listSlotNeighbours(lattice: Lattice, slot: number): [slot: number, way: Direction][] {
  const count = lattice.cols.length;
  const col = slot % count;
  const row = Math.floor(slot / count);
  const found: [number, Direction][] = [];

  if (row > 0) {
    found.push([slot - count, 0]);
  }
  if (col < count - 1) {
    found.push([slot + 1, 1]);
  }
  if (row < lattice.rows.length - 1) {
    found.push([slot + count, 2]);
  }
  if (col > 0) {
    found.push([slot - 1, 3]);
  }
  return found;
}

function shuffleList<T>(rng: AleaRNG, list: T[]): T[] {
  for (let at = list.length - 1; at > 0; at--) {
    const other = rollBelow(rng, at + 1);
    const held = list[at];

    list[at] = list[other];
    list[other] = held;
  }
  return list;
}

/** The ramp between two neighbouring slots: its cell, and the cells either side of it to walk from and land on */
interface Gap {
  cell: number;
  from: number;
  to: number;
}

function pickGap(rng: AleaRNG, lattice: Lattice, slot: number, way: Direction): Gap {
  const { room } = lattice;
  const count = lattice.cols.length;
  const col = lattice.cols[slot % count];
  const row = lattice.rows[Math.floor(slot / count)];
  const index = (x: number, y: number): number => y * room.w + x;

  if (way === 1 || way === 3) {
    const y = row.from + rollBelow(rng, row.size);
    const x = way === 1 ? col.from + col.size : col.from - 1;
    const step = way === 1 ? 1 : -1;

    return { cell: index(x, y), from: index(x - step, y), to: index(x + step, y) };
  }

  const x = col.from + rollBelow(rng, col.size);
  const y = way === 2 ? row.from + row.size : row.from - 1;
  const step = way === 2 ? 1 : -1;

  return { cell: index(x, y), from: index(x, y - step), to: index(x, y + step) };
}

/** A link of the graph before it is laid out */
interface Link {
  from: number;
  to: number;
  way: Direction;
  kind: LedgeRampKind;
  order: number;
}

/** The graph of a room: slots in use, and the links between them */
interface Graph {
  /** Slots from the entry slot to the exit slot */
  chain: number[];
  /** The exit slot, which no branch may take: the chain ends there */
  exit: number;
  links: Link[];
  /** For each branch slot, the chain index its branch returns to */
  back: Map<number, number>;
  /** Branch slots that end a branch, which may be reward platforms */
  ends: number[];
}

/** How many slot steps apart two slots are on the lattice */
function measureSlots(lattice: Lattice, from: number, to: number): number {
  const count = lattice.cols.length;

  return (
    Math.abs((from % count) - (to % count)) +
    Math.abs(Math.floor(from / count) - Math.floor(to / count))
  );
}

function pairKey(lattice: Lattice, one: number, two: number): number {
  const count = lattice.cols.length * lattice.rows.length;

  return Math.min(one, two) * count + Math.max(one, two);
}

/**
 * Adds one branch for the chain piece at `at`: ramps through 0 to
 * `BRANCH_MAX` new slots that end on a chain piece before `at`, or on a
 * branch slot whose own way back is before `at`. Answers a way to take
 * the branch away again, or null when no such branch fits in the free slots
 */
function addBranch(
  rng: AleaRNG,
  lattice: Lattice,
  graph: Graph,
  taken: Set<number>,
  at: number,
  newest: number,
  direct = false,
): (() => void) | null {
  const { chain } = graph;
  const limit = at > 0 ? at - 1 : 0;
  const route: [number, Direction, boolean][] = [];
  const fresh: number[] = [];

  // A decoy tempts when it leaves toward the exit, so the first step usually does
  const tempting = rollBelow(rng, 4) > 0;

  function reach(here: number): boolean {
    const around = shuffleList(rng, listSlotNeighbours(lattice, here));

    if (tempting && here === chain[at]) {
      around.sort(
        (one, two) =>
          measureSlots(lattice, one[0], graph.exit) - measureSlots(lattice, two[0], graph.exit),
      );
    }
    for (const [next, way] of around) {
      const key = pairKey(lattice, here, next);

      const place = chain.indexOf(next);
      // A ramp straight back to a piece may share a gap with the ramp that leads on from it:
      // two ramps side by side, one each way
      const shared = taken.has(key);

      if (shared && !(direct && place >= 0 && fresh.length === 0)) {
        continue;
      }
      const back = graph.back.get(next);
      // A chain piece before `at`, or a branch slot that returns before it, ends the branch
      const lands = place >= 0 ? place <= limit : back != null && back <= limit;
      const alone = !direct && fresh.length === 0 && place >= 0;
      const loops = at === 0 && place === 0 && fresh.length < 2;

      if (lands && !alone && !loops) {
        route.push([next, way, shared]);
        taken.add(key);
        return true;
      }
      if (
        place >= 0 ||
        back != null ||
        next === graph.exit ||
        fresh.includes(next) ||
        fresh.length >= newest
      ) {
        continue;
      }
      fresh.push(next);
      route.push([next, way, false]);
      taken.add(key);
      if (reach(next)) {
        return true;
      }
      route.pop();
      fresh.pop();
      taken.delete(key);
    }
    return false;
  }

  if (!reach(chain[at])) {
    return null;
  }

  // The branch's slots return to whatever the last link lands on
  const [last] = route[route.length - 1];
  const landed = chain.indexOf(last);
  const returnTo = landed >= 0 ? landed : (graph.back.get(last) ?? 0);
  const linked = graph.links.length;
  const joined: number[] = [];
  const keys: number[] = [];
  let from = chain[at];

  for (const [step, [slot, way, shared]] of route.entries()) {
    if (!shared) {
      keys.push(pairKey(lattice, from, slot));
    }
    const isLast = step === route.length - 1;
    let kind: LedgeRampKind = 'funnel';

    if (step === 0) {
      kind = 'decoy';
    } else if (isLast) {
      kind = 'return';
    }
    graph.links.push({ from, to: slot, way, kind, order: 0 });
    if (!isLast || landed < 0) {
      // A new slot joins the branch (a merge into an old one keeps its own way back)
      if (!graph.back.has(slot)) {
        graph.back.set(slot, returnTo);
        joined.push(slot);
      }
    }
    from = slot;
  }

  const ended = fresh.length > 0;

  if (ended) {
    graph.ends.push(fresh[fresh.length - 1]);
  }
  return () => {
    graph.links.length = linked;
    for (const slot of joined) {
      graph.back.delete(slot);
    }
    for (const key of keys) {
      taken.delete(key);
    }
    if (ended) {
      graph.ends.pop();
    }
  };
}

/** How many chain pieces a graph's growth tries before it gives up on a lattice */
const GROW_BUDGET = 3000;

/** How many different ways back a piece is given before the slot it stands in is given up */
const WAYS_BACK = 4;

/**
 * Adds a way back for the chain piece at `at`, through new slots or, failing that, straight
 * to a piece beside it. Answers how to take it away, or null
 */
function addWayBack(
  rng: AleaRNG,
  lattice: Lattice,
  graph: Graph,
  taken: Set<number>,
  at: number,
): (() => void) | null {
  for (const direct of [false, true]) {
    for (const newest of shuffleList(rng, [1, 2, 3, 4].slice(0, BRANCH_MAX))) {
      const undo = addBranch(rng, lattice, graph, taken, at, newest, direct);

      if (undo != null) {
        return undo;
      }
    }
  }
  return null;
}

/**
 * Builds the graph for a room by growing the chain one piece at a time from the entry. Each
 * piece joins with the ramp that leads on to it, and the moment it stands it is given its way
 * back (a branch through free slots ending before it), so a piece is placed only where one
 * fits. A dead end takes the last piece away and tries another slot. The walk is held to
 * `GROW_BUDGET` pieces placed, and answers null past it.
 */
function buildGraph(
  rng: AleaRNG,
  lattice: Lattice,
  entry: number,
  exit: number,
  length: number,
): Graph | null {
  const graph: Graph = { chain: [entry], exit, links: [], back: new Map(), ends: [] };
  const taken = new Set<number>();
  let placed = 0;
  const bends = rollBelow(rng, 4) > 0;

  function grow(): boolean {
    const here = graph.chain[graph.chain.length - 1];
    const left = length - (graph.chain.length - 1);

    if (left === 0) {
      return here === exit;
    }
    const around = shuffleList(rng, listSlotNeighbours(lattice, here));
    const lastWay = graph.links.length > 0 ? graph.links[graph.links.length - 1].way : -1;

    // The chain bends more often than not, so the way on is not a straight line of ramps and
    // the room's free slots lie on both sides of it
    if (bends) {
      around.sort((one, two) => Number(one[1] === lastWay) - Number(two[1] === lastWay));
    }
    for (const [next, way] of around) {
      const gap = measureSlots(lattice, next, exit);

      // A slot that is taken, or from which the exit is out of reach in the links left
      if (
        graph.chain.includes(next) ||
        graph.back.has(next) ||
        taken.has(pairKey(lattice, here, next)) ||
        gap > left - 1 ||
        (left - 1 - gap) % 2 !== 0 ||
        (next === exit && left > 1)
      ) {
        continue;
      }
      if (placed++ > GROW_BUDGET) {
        return false;
      }
      graph.chain.push(next);
      graph.links.push({
        from: here,
        to: next,
        way,
        kind: 'chain',
        order: graph.chain.length - 1,
      });
      taken.add(pairKey(lattice, here, next));

      // The exit piece is the way out, so it needs no way back. Another piece gets a few
      // different ways back before the slot is given up
      for (let draw = 0; draw < (next === exit ? 1 : WAYS_BACK); draw++) {
        const undo =
          next === exit
            ? () => undefined
            : addWayBack(rng, lattice, graph, taken, graph.chain.length - 1);

        if (undo == null) {
          break;
        }
        if (grow()) {
          return true;
        }
        undo();
      }
      graph.chain.pop();
      graph.links.pop();
      taken.delete(pairKey(lattice, here, next));
    }
    return false;
  }

  if (!grow()) {
    return null;
  }

  // Extra decoys, for pieces that already have one way back
  for (let at = 0; at < graph.chain.length; at++) {
    if (rollBelow(rng, 2) === 0) {
      continue;
    }
    for (const newest of shuffleList(rng, [1, 2, 3, 4])) {
      if (addBranch(rng, lattice, graph, taken, at, newest) != null) {
        break;
      }
    }
  }
  return graph;
}

/** The piece shapes and the room's tiles laid out from a graph */
interface Layout {
  lips: number[];
  planks: Uint8Array;
  pieces: LedgePiece[];
  ramps: LedgeRamp[];
  rewards: number[];
}

/** Lays a graph on the lattice: a piece for each slot in use, a ramp cell for each link */
function layGraph(
  rng: AleaRNG,
  lattice: Lattice,
  graph: Graph,
  entry: number,
  exit: number,
): Layout {
  const { room } = lattice;
  const count = lattice.cols.length;
  const lips = Array.from({ length: room.w * room.h }, () => -1);
  const planks = new Uint8Array(room.w * room.h);
  const ports = new Map<number, number[]>();
  const slots: number[] = [...graph.chain];

  for (const link of graph.links) {
    if (!slots.includes(link.to)) {
      slots.push(link.to);
    }
  }

  const indexOfSlot = new Map<number, number>();

  for (const [at, slot] of slots.entries()) {
    indexOfSlot.set(slot, at);
    ports.set(slot, []);
  }
  ports.get(graph.chain[0])?.push(entry);
  ports.get(graph.chain[graph.chain.length - 1])?.push(exit);

  // A ramp's cell, with a way to walk on and a landing cell as ports of the two pieces it joins
  const ramps: LedgeRamp[] = [];

  for (const link of graph.links) {
    let gap = pickGap(rng, lattice, link.from, link.way);

    // Two ramps in one gap (a ramp straight back beside the one that leads on) take different cells
    for (let again = 0; again < 12 && lips[gap.cell] >= 0; again++) {
      gap = pickGap(rng, lattice, link.from, link.way);
    }
    lips[gap.cell] = link.way;
    ports.get(link.from)?.push(gap.from);
    ports.get(link.to)?.push(gap.to);
    ramps.push({
      cell: gap.cell,
      facing: link.way,
      from: indexOfSlot.get(link.from) ?? 0,
      to: indexOfSlot.get(link.to) ?? 0,
      kind: link.kind,
      order: link.order,
    });
  }

  // Reward platforms: the last new slot of about half the branches
  const rewardSlots = new Set<number>();

  for (const slot of shuffleList(rng, [...graph.ends])) {
    if (rewardSlots.size < 2 && rollBelow(rng, 2) === 0) {
      rewardSlots.add(slot);
    }
  }
  if (rewardSlots.size === 0 && graph.ends.length > 0) {
    rewardSlots.add(graph.ends[rollBelow(rng, graph.ends.length)]);
  }

  // Each piece: a platform and the planks that run from each port to it
  const pieces: LedgePiece[] = [];
  const rewards: number[] = [];

  for (const slot of slots) {
    const col = lattice.cols[slot % count];
    const row = lattice.rows[Math.floor(slot / count)];
    const mine = ports.get(slot) ?? [];
    const must = slot === graph.chain[0] || slot === graph.chain[graph.chain.length - 1];
    const reward = rewardSlots.has(slot);
    const platform = must || reward || rollBelow(rng, 5) < 3;
    const cells = new Set<number>(mine);
    const hub = mine[0];

    // The platform is a small rectangle in the slot; a plank piece has none, only its paths
    let centre = hub;

    if (platform) {
      const wide = Math.min(col.size, reward ? 3 : 2 + rollBelow(rng, 2));
      const tall = Math.min(row.size, reward ? 3 : 2 + rollBelow(rng, 2));
      const hx = hub % room.w;
      const hy = Math.floor(hub / room.w);
      const mustHold = must ? [hx, hy] : null;
      const minX = mustHold == null ? col.from : Math.max(col.from, hx - wide + 1);
      const maxX =
        mustHold == null ? col.from + col.size - wide : Math.min(hx, col.from + col.size - wide);
      const minY = mustHold == null ? row.from : Math.max(row.from, hy - tall + 1);
      const maxY =
        mustHold == null ? row.from + row.size - tall : Math.min(hy, row.from + row.size - tall);
      const x0 = minX + rollBelow(rng, Math.max(1, maxX - minX + 1));
      const y0 = minY + rollBelow(rng, Math.max(1, maxY - minY + 1));

      for (let y = y0; y < y0 + tall; y++) {
        for (let x = x0; x < x0 + wide; x++) {
          cells.add(y * room.w + x);
        }
      }
      centre = (y0 + Math.floor(tall / 2)) * room.w + x0 + Math.floor(wide / 2);
      // The platform joins the hub's path through its own middle
      mine.push(centre);
    }

    // Planks: an L from each port to the next port in the list, bending either way
    for (let at = 1; at < mine.length; at++) {
      const ax = mine[at - 1] % room.w;
      const ay = Math.floor(mine[at - 1] / room.w);
      const bx = mine[at] % room.w;
      const by = Math.floor(mine[at] / room.w);
      const bendX = rollBelow(rng, 2) === 0;
      let x = ax;
      let y = ay;

      cells.add(y * room.w + x);
      while (x !== bx || y !== by) {
        if (bendX ? x !== bx : y === by) {
          x += Math.sign(bx - x);
        } else {
          y += Math.sign(by - y);
        }
        cells.add(y * room.w + x);
      }
    }
    for (const cell of cells) {
      planks[cell] = 1;
    }
    if (reward) {
      rewards.push(centre);
    }
    pieces.push({
      slot,
      order: graph.chain.indexOf(slot),
      back: graph.back.get(slot) ?? -1,
      cells: [...cells].sort((one, two) => one - two),
      reward,
    });
  }
  return { lips, planks, pieces, ramps, rewards };
}

/** A room drawn: its layout and how many ramps its chain holds */
interface Drawn {
  layout: Layout;
  links: number;
}

/**
 * Draws a layout for a room: the chain keeps the length the depth asks for when a lattice
 * allows it. Failing that it takes the nearest length the doorways' distance on the lattice
 * allows. The lattice is cut again until both doorways stand in slots, and a few chains are
 * drawn on each. Answers null when the doorways are too far apart for any chain a lattice holds
 */
function drawLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  entryIndex: number,
  exitIndex: number,
  want: number,
): Drawn | null {
  for (const exact of [true, false]) {
    for (let attempt = 0; attempt < LATTICES; attempt++) {
      const cols = cutSpans(rng, room.w, pickCount(rng, room.w));
      const rows = cutSpans(rng, room.h, pickCount(rng, room.h));

      if (cols == null || rows == null) {
        continue;
      }

      const lattice: Lattice = { room, cols, rows };
      const entry = findSlot(lattice, entryIndex);
      const exit = findSlot(lattice, exitIndex);

      if (entry < 0 || exit < 0 || entry === exit) {
        continue;
      }

      // No chain is shorter than the slots between the doorways
      const apart = measureSlots(lattice, entry, exit);
      const lengths: number[] = [];

      for (let length = Math.max(3, apart); length <= Math.max(want, apart) + 3; length++) {
        if (!exact || length === want) {
          lengths.push(length);
        }
      }
      lengths.sort((one, two) => Math.abs(one - want) - Math.abs(two - want) || one - two);
      for (let draw = 0; draw < DRAWS; draw++) {
        for (const length of lengths) {
          const graph = buildGraph(rng, lattice, entry, exit, length);

          if (graph != null) {
            return {
              layout: layGraph(rng, lattice, graph, entryIndex, exitIndex),
              links: graph.chain.length - 1,
            };
          }
        }
      }
    }
  }
  return null;
}

function buildLedgeRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const entryIndex = getRoomIndex(room, width, room.entry);
  const exitIndex = getRoomIndex(room, width, room.exit);
  const drawn = drawLayout(rng, room, entryIndex, exitIndex, getChainLength(depth));

  // Without a graph (doorways too far apart for any chain the lattice holds) the room is bare
  // void round the entry, which no walker can leave: it has no solution, so the floor is drawn
  // again, as it is for any room that misses its band
  const bare = new Uint8Array(room.w * room.h);

  bare[entryIndex] = 1;

  const layout: Layout = drawn?.layout ?? {
    lips: Array.from({ length: room.w * room.h }, () => -1),
    planks: bare,
    pieces: [],
    ramps: [],
    rewards: [],
  };

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (layout.lips[index] >= 0) {
      tiles[cell] = FloorTile.Ledge;
    } else {
      tiles[cell] = layout.planks[index] === 1 ? FloorTile.Plank : FloorTile.Void;
    }
  }

  // The chain as piece indices: slots in `pieces` are in the order slots were first met,
  // which starts with the chain
  const chain: number[] = [];

  for (let at = 0; at <= (drawn?.links ?? -1); at++) {
    chain.push(at);
  }
  return {
    theme: PuzzleTheme.Ledges,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: {
      lips: layout.lips,
      pieces: layout.pieces,
      ramps: layout.ramps,
      chain,
      rewards: layout.rewards,
    } satisfies LedgeRoom,
  };
}

/** For tests: every direction a walker tries from a cell, through the room's own rule */
export function listLedgeMoves(built: BuiltRoom, cell: number): number[] {
  const moves: number[] = [];

  for (const direction of DIRECTIONS) {
    moves.push(stepLedgeRoom(built, { player: cell, extra: null }, direction).state.player);
  }
  return moves;
}
