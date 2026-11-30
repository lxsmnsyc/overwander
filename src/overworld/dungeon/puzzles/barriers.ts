import AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import {
  getRoomCell,
  getRoomIndex,
  hasKeys,
  readDirections,
  rollBelow,
  searchGrid,
  stepInRoom,
} from '../grid-search';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  PuzzleTheme,
  type PuzzleWing,
  type WingRoom,
} from './index';

/**
 * Barrier buttons, after New Mauville. The floor is the puzzle: sealed
 * rooms joined by corridors, and the corridors on the way (and some
 * others) are shut by one barrier of set A (red) or set B (blue). One set
 * stands open at a time and the walker starts with A open. Stepping onto
 * a red button opens every A barrier and shuts every B one, and a blue
 * button does the reverse; a button of the set already open does nothing,
 * so stepping off and on never undoes a press. A barrier stands in its
 * corridor beside a room, so the walker cannot walk round it: the rock
 * leaves no other way.
 *
 * The rooms are the nodes of a tree rooted at the entry room. The way to
 * the stairs follows the spine, every corridor of it a barrier; its sets
 * are drawn so some corridors in a row need the same set, and the way
 * has fewer presses than barriers. Other corridors are barriers or open:
 * rooms joined by open corridors are one zone, crossed freely. A zone
 * holds a red and a blue button, in different rooms where it has more
 * than one, when it meets both sets or, for a trap, sometimes when it
 * meets one. The button the way needs stands off the way across its
 * room, the other one on it, so the walker steps round it. A press that
 * shuts the way back and on costs the walk to the other colour's button
 * in the zone, and a zone is never left without both, so no state is cut
 * off from the stairs. Every other room is a dead end (a stash, a horde
 * or a trainer) or leads only back.
 *
 * Searched over the walker's cell and which set is open, which is cheap
 * at any size.
 */

/** Rooms of the tree's spine between the entry room and the stairs room: the way takes this many plus one corridors */
function getSpineRooms(depth: number): number {
  return Math.min(5, 1 + ((depth + 1) >> 1));
}

/** Rooms off the spine that hold corridors of their own: decoys the walker can wander into */
function getSideRooms(depth: number): number {
  return 1 + (depth >> 1);
}

/** The most corridors a room opens onto */
const MOST_DOORS = 4;

/** Layouts of corridors and buttons drawn before the floor is given up on */
const WING_TRIES = 60;

/** The most a corridor may cost to route, in steps and turns: past it the rooms are too far apart to join */
const LONGEST_CORRIDOR = 22;

/** The same for the corridors of the way, which must cross the floor from the entry to the stairs */
const LONGEST_SPINE_CORRIDOR = 36;

/** Rooms past the spine's own that a way through the puzzle rooms may take */
const SPINE_SPARE = 3;

/** The walker's own state in a barrier wing, kept on `PuzzleState.extra` */
export interface BarrierState {
  /** The set standing open: 0 for the A barriers, 1 for the B ones */
  open: 0 | 1;
}

/** The theme's data on a built wing: where its barriers stand */
export interface BarrierWing {
  barriers: number[];
}

export default function createBarriersPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Barriers,
    build: buildOpenRoom,
    solve: solveBarriers,
    band: getBarrierBand,
    step: stepBarriers,
    tiles: [FloorTile.BarrierA, FloorTile.BarrierB, FloorTile.ButtonA, FloorTile.ButtonB],
    wing: {
      rooms: (depth) => getSpineRooms(depth) + getSideRooms(depth),
      build: buildBarrierWing,
    },
  };
}

/** The shortest solution a wing may have at a depth: a corridor and a walk for each room on the way */
function getBarrierBand(depth: number): [number, number] {
  return [getSpineRooms(depth) + 1, 120 * (getSpineRooms(depth) + 2)];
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

/** Every barrier cell of the wing, for the look a flip changes */
export function readBarrierCells(built: BuiltRoom): number[] {
  const { extra, room, tiles, width } = built;

  if (hasKeys(extra, ['barriers']) && Array.isArray(extra.barriers)) {
    const cells: number[] = [];

    for (const cell of extra.barriers) {
      cells.push(Number(cell));
    }
    return cells;
  }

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
 * set a button opens on a button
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
  // A red button opens the A barriers and shuts the B ones, a blue button the reverse; pressed again, nothing changes
  if (isTile(tiles, to, FloorTile.ButtonA)) {
    return { cell: to, open: 0 };
  }
  if (isTile(tiles, to, FloorTile.ButtonB)) {
    return { cell: to, open: 1 };
  }
  return { cell: to, open };
}

function stepBarriers(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const held = readBarrierState(state);
  const next = moveOnBarriers(built, state.player, held.open, direction);

  if (next.cell === state.player) {
    return { state, changed: [] };
  }

  const flipped = next.open !== held.open;

  return {
    state: { player: next.cell, extra: { open: next.open } satisfies BarrierState },
    changed: flipped ? [...readBarrierCells(built), next.cell] : [],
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

/** The search over a built wing: the way to the exit, and with `whole` whether any state is cut off from it */
function searchBarriers(
  built: BuiltRoom,
  whole: boolean,
): { path: Direction[] | null; open: boolean } | null {
  const { room, width } = built;
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: getRoomIndex(room, width, built.start.player) * 2 + readBarrierState(built.start).open,
    expand: expandBarriers(built),
    isGoal: (state) => state >> 1 === exit,
    whole,
  });

  if (found == null) {
    return null;
  }
  return { path: found.length == null ? null : readDirections(found.path), open: found.open };
}

function solveBarriers(built: BuiltRoom): Direction[] | null {
  return searchBarriers(built, false)?.path ?? null;
}

/** How many moves of the shortest way change the open set, or -1 when the wing does not solve */
export function countFlips(built: BuiltRoom): number {
  const moves = solveBarriers(built);

  if (moves == null) {
    return -1;
  }

  let state = built.start;
  let flips = 0;

  for (const move of moves) {
    const step = stepBarriers(built, state, move);

    flips += step.changed.length > 0 ? 1 : 0;
    state = step.state;
  }
  return flips;
}

/** An open room with no barrier, for the room-level build a floor-level theme never draws a floor from */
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
  return makeBarrierWing(room, tiles, width, []);
}

function makeBarrierWing(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  barriers: number[],
): BuiltRoom {
  return {
    theme: PuzzleTheme.Barriers,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: { open: 0 } satisfies BarrierState },
    doors: [],
    extra: { barriers } satisfies BarrierWing,
  };
}

function isInRect(rect: WingRoom, x: number, y: number): boolean {
  return x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h;
}

/** The distance in steps between two cells of the floor, ignoring rock */
function measureCells(one: number, two: number, width: number): number {
  return (
    Math.abs((one % width) - (two % width)) +
    Math.abs(Math.floor(one / width) - Math.floor(two / width))
  );
}

/** How far apart two rooms' centres stand, in steps */
function measureRooms(one: WingRoom, two: WingRoom): number {
  return (
    (Math.abs(one.x * 2 + one.w - two.x * 2 - two.w) +
      Math.abs(one.y * 2 + one.h - two.y * 2 - two.h)) /
    2
  );
}

const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];

/** The most a turn costs a corridor, in steps: each corridor draws its own price from 2 up to this */
const TURN_COST = 4;

/**
 * A corridor of rock cells from beside room `from` to beside room `to`,
 * one cell wide, running straight where it can. Every cell keeps two
 * cells of rock round it (the two rooms apart), so the rock stays in
 * pairs and no two corridors run side by side. The cells in order, the
 * first beside `from`; null when no line reaches within `LONGEST_CORRIDOR`.
 */
function routeCorridor(
  rng: AleaRNG,
  tiles: Uint8Array,
  width: number,
  from: WingRoom,
  to: WingRoom,
  longest = LONGEST_CORRIDOR,
): number[] | null {
  const height = tiles.length / width;

  // A cell may be walked when it and the 5x5 round it are rock, the two rooms apart
  const verdicts = new Int8Array(tiles.length);

  function isClear(x: number, y: number): boolean {
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) {
      return false;
    }

    const cell = y * width + x;

    if (verdicts[cell] === 0) {
      let clear = true;

      for (let dy = -2; dy <= 2 && clear; dy++) {
        for (let dx = -2; dx <= 2 && clear; dx++) {
          const at = (y + dy) * width + x + dx;

          clear = isTile(tiles, at, FloorTile.Wall) || isInRect(from, x + dx, y + dy);
          clear ||= isInRect(to, x + dx, y + dy);
        }
      }
      verdicts[cell] = clear ? 1 : -1;
    }
    return verdicts[cell] === 1;
  }

  /** Whether a cell stands beside a room's rim, outside it */
  function isBeside(room: WingRoom, x: number, y: number): boolean {
    if (isInRect(room, x, y)) {
      return false;
    }
    for (let side = 0; side < 4; side++) {
      if (isInRect(room, x + STEP_X[side], y + STEP_Y[side])) {
        return true;
      }
    }
    return false;
  }

  /** The fewest steps left to a cell beside the `to` room, which the search leans toward */
  function estimateLeft(cell: number): number {
    const x = cell % width;
    const y = Math.floor(cell / width);
    const across = Math.max(to.x - x, 0, x - (to.x + to.w - 1));
    const down = Math.max(to.y - y, 0, y - (to.y + to.h - 1));

    return Math.max(0, across + down - 1);
  }

  // A* over (cell, heading) with a price on turns, in buckets of equal estimate
  const cost = new Int32Array(tiles.length * 4).fill(-1);
  const before = new Int32Array(tiles.length * 4).fill(-1);
  const buckets: number[][] = [[]];
  const turn = 2 + rollBelow(rng, TURN_COST - 1);

  function push(at: number, price: number, host: number): void {
    if (cost[at] >= 0 && cost[at] <= price) {
      return;
    }
    cost[at] = price;
    before[at] = host;

    const estimate = price + estimateLeft(at >> 2);

    while (buckets.length <= estimate) {
      buckets.push([]);
    }
    buckets[estimate].push(at);
  }

  /** The states at a cell beside the `from` room, one for each heading away from it */
  function findAways(x: number, y: number): number[] {
    const aways: number[] = [];

    for (let heading = 0; heading < 4; heading++) {
      if (isInRect(from, x - STEP_X[heading], y - STEP_Y[heading])) {
        aways.push((y * width + x) * 4 + heading);
      }
    }
    return aways;
  }

  // The starts: every clear cell beside the `from` room, headed away from it, in a random order
  const starts: number[] = [];

  for (let y = from.y - 1; y <= from.y + from.h; y++) {
    for (let x = from.x - 1; x <= from.x + from.w; x++) {
      if (isBeside(from, x, y) && isClear(x, y)) {
        starts.push(...findAways(x, y));
      }
    }
  }
  shuffle(rng, starts);
  for (const start of starts) {
    push(start, 0, -1);
  }

  for (let estimate = 0; estimate < buckets.length && estimate <= longest + 14; estimate++) {
    for (let at = 0; at < buckets[estimate].length; at++) {
      const state = buckets[estimate][at];
      const price = cost[state];

      if (price + estimateLeft(state >> 2) !== estimate) {
        continue;
      }

      const cell = state >> 2;
      const x = cell % width;
      const y = Math.floor(cell / width);
      const heading = state & 3;

      // Beside the `to` room: the corridor ends here
      if (isBeside(to, x, y)) {
        const path: number[] = [];

        for (let back = state; back >= 0; back = before[back]) {
          path.push(back >> 2);
        }
        return path.reverse();
      }
      for (let side = 0; side < 4; side++) {
        // A corridor never turns back on itself
        if (side === ((heading + 2) & 3)) {
          continue;
        }

        const nx = x + STEP_X[side];
        const ny = y + STEP_Y[side];

        if (isClear(nx, ny)) {
          push((ny * width + nx) * 4 + side, price + 1 + (side === heading ? 0 : turn), state);
        }
      }
    }
  }
  return null;
}

function shuffle<T>(rng: AleaRNG, list: T[]): T[] {
  for (let at = list.length - 1; at > 0; at--) {
    const other = rollBelow(rng, at + 1);

    [list[at], list[other]] = [list[other], list[at]];
  }
  return list;
}

/** `count` empty lists */
function createLists<T>(count: number): T[][] {
  const lists: T[][] = [];

  for (let at = 0; at < count; at++) {
    lists.push([]);
  }
  return lists;
}

/** The numbers 0 up to `count`, one each */
function createRange(count: number): number[] {
  const range: number[] = [];

  for (let at = 0; at < count; at++) {
    range.push(at);
  }
  return range;
}

/** The cell of a room beside a corridor cell, or -1 when none is */
function findRimCell(room: WingRoom, corridor: number, width: number): number {
  const x = corridor % width;
  const y = Math.floor(corridor / width);

  for (let side = 0; side < 4; side++) {
    if (isInRect(room, x + STEP_X[side], y + STEP_Y[side])) {
      return (y + STEP_Y[side]) * width + x + STEP_X[side];
    }
  }
  return -1;
}

/** The distances in steps from a cell over a room's cells but the `blocked` ones; a cell not reached is absent */
function measureRoom(
  room: WingRoom,
  width: number,
  from: number,
  blocked: ReadonlySet<number>,
): Map<number, number> {
  const distances = new Map<number, number>([[from, 0]]);
  const queue = [from];

  for (let head = 0; head < queue.length; head++) {
    const x = queue[head] % width;
    const y = Math.floor(queue[head] / width);

    for (let side = 0; side < 4; side++) {
      const nx = x + STEP_X[side];
      const ny = y + STEP_Y[side];
      const next = ny * width + nx;

      if (isInRect(room, nx, ny) && !blocked.has(next) && !distances.has(next)) {
        distances.set(next, (distances.get(queue[head]) ?? 0) + 1);
        queue.push(next);
      }
    }
  }
  return distances;
}

/**
 * A cell for a button in a room: not on or beside a kept cell, a
 * corridor's rim cell or a button already there (`taken`), with the
 * room's other cells still one piece. When the room is crossed from
 * `inCell` to `outCell`, a cell off every shortest crossing (so reaching
 * the button costs the walker a detour), or with `onWay` a cell on one (a
 * button the walker must step round). Null when none fits.
 */
function pickButtonCell(
  rng: AleaRNG,
  room: WingRoom,
  rims: number[],
  inCell: number,
  outCell: number,
  width: number,
  onWay: boolean,
  taken: number[],
): number | null {
  const open: number[] = [];

  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const cell = y * width + x;
      let near = false;

      for (const kept of [...room.keep, ...rims, ...taken, inCell]) {
        near ||= measureCells(cell, kept, width) <= 1;
      }
      if (!near) {
        open.push(cell);
      }
    }
  }

  // Cells off every shortest crossing (a press costs a detour), or on one for a trap, when the room has them
  const none = new Set<number>();
  const fromIn = measureRoom(room, width, inCell, none);
  const fromOut = measureRoom(room, width, outCell, none);
  const direct = fromIn.get(outCell) ?? 0;
  const pick: number[] = [];

  for (const cell of open) {
    const through = (fromIn.get(cell) ?? 0) + (fromOut.get(cell) ?? 0);

    if (onWay ? through === direct : through >= direct + 2) {
      pick.push(cell);
    }
  }
  const pool = pick.length > 0 ? pick : open;

  for (let tries = 0; tries < 12 && pool.length > 0; tries++) {
    const cell = pool[rollBelow(rng, pool.length)];
    const rest = measureRoom(room, width, inCell, new Set([...taken, cell]));

    // Every other cell is still reached, so the walker can pass the buttons by
    if (rest.size === room.w * room.h - taken.length - 1) {
      return cell;
    }
  }
  return null;
}

/** One corridor of the wing, as it was carved */
interface Link {
  /** Tree node on the entry side, and the one past the barrier side */
  parent: number;
  child: number;
  /** The corridor's cells, first beside the parent room */
  cells: number[];
}

/** A wing's rooms as the nodes of a tree, and the corridors between them */
interface Grown {
  nodes: WingRoom[];
  links: Link[];
  /** Nodes on the way, entry first and stairs room last */
  spine: number;
}

/**
 * A way from the entry room to the stairs room through the theme's own
 * rooms, as many of them as the depth asks and at most `SPINE_SPARE`
 * more, each step a corridor the rock can hold (`canJoin`). Nearer rooms
 * come first, so the way heads for the stairs. Null when none is found.
 */
function findSpine(
  rng: AleaRNG,
  wing: PuzzleWing,
  puzzles: WingRoom[],
  rooms: number,
  longest: number,
  canJoin: (one: WingRoom, two: WingRoom, longest: number) => boolean,
): WingRoom[] | null {
  const stairs = wing.rooms[1];
  const way: WingRoom[] = [wing.rooms[0]];
  let budget = 400;

  function extend(): boolean {
    const here = way[way.length - 1];
    const mids = way.length - 1;

    budget--;
    if (mids >= rooms && canJoin(here, stairs, longest)) {
      way.push(stairs);
      return true;
    }
    if (mids >= rooms + SPINE_SPARE || budget <= 0) {
      return false;
    }

    // The next rooms, nearest the stairs and the walker first, with a little chance in the order
    const next: { room: WingRoom; score: number }[] = [];

    for (const room of puzzles) {
      if (!way.includes(room) && canJoin(here, room, longest)) {
        next.push({
          room,
          score: measureRooms(room, stairs) + 0.5 * measureRooms(room, here) + 10 * rng.random(),
        });
      }
    }
    next.sort((one, two) => one.score - two.score);

    for (const { room } of next) {
      way.push(room);
      if (extend()) {
        return true;
      }
      way.pop();
    }
    return false;
  }
  return extend() ? way : null;
}

/**
 * Carves a tree of rooms: the spine first, then each room off the way
 * (the theme's own, then the dead ends) joined to the nearest room that
 * can reach it. Null when a corridor finds no line.
 */
function growWing(
  rng: AleaRNG,
  wing: PuzzleWing,
  puzzles: WingRoom[],
  ends: WingRoom[],
  rooms: number,
  tiles: Uint8Array,
  width: number,
  canJoin: (one: WingRoom, two: WingRoom, longest: number) => boolean,
): Grown | 'none' | null {
  // The shortest hops that make a way, then longer ones; the most rooms the rock allows, down to two fewer than the depth asks
  let found: WingRoom[] | null = null;

  for (const longest of [12, 18, 26, LONGEST_SPINE_CORRIDOR]) {
    for (
      let want = rooms;
      want >= Math.max(1, rooms - 2, rooms >= 3 ? 2 : 1) && found == null;
      want--
    ) {
      found = findSpine(rng, wing, puzzles, want, longest, canJoin);
    }
    if (found != null) {
      break;
    }
  }
  if (found == null) {
    return 'none';
  }

  const way: WingRoom[] = found;

  const nodes: WingRoom[] = [...way];
  const links: Link[] = [];
  const doors = createRange(nodes.length).fill(0);

  function carve(parent: number, child: number, cells: number[]): void {
    for (const cell of cells) {
      tiles[cell] = FloorTile.Floor;
    }
    links.push({ parent, child, cells });
    doors[parent]++;
    doors[child]++;
  }

  // The spine's corridors, in order
  for (let node = 1; node < nodes.length; node++) {
    const cells = routeCorridor(
      rng,
      tiles,
      width,
      nodes[node - 1],
      nodes[node],
      LONGEST_SPINE_CORRIDOR,
    );

    if (cells == null) {
      return null;
    }
    carve(node - 1, node, cells);
  }

  // The rooms off the way: the theme's own first, then the dead ends, each under the nearest host that takes it
  const sides: WingRoom[] = [];

  for (const room of puzzles) {
    if (!way.includes(room)) {
      sides.push(room);
    }
  }

  const rest = [...shuffle(rng, sides), ...shuffle(rng, ends.slice())];

  // Every room must be reached on the bare floor from the way, through the theme's own rooms, or no draw of corridors will join it
  const reached = new Set<WingRoom>();

  for (const room of way) {
    if (room !== wing.rooms[1]) {
      reached.add(room);
    }
  }

  const queue = [...reached];

  for (let head = 0; head < queue.length; head++) {
    for (const room of puzzles) {
      if (!reached.has(room) && canJoin(queue[head], room, LONGEST_CORRIDOR)) {
        reached.add(room);
        queue.push(room);
      }
    }
  }
  for (const room of rest) {
    let near = false;

    for (const host of reached) {
      near ||= host !== room && canJoin(host, room, LONGEST_CORRIDOR);
    }
    if (!near) {
      return 'none';
    }
  }

  /** The placed rooms that can take `room` under them, nearest first, a dead end preferring a side room with nothing under it yet */
  function findHosts(room: WingRoom): number[] {
    const isEnd = room.role !== 'puzzle';

    const scored: { at: number; score: number }[] = [];

    for (const [at, host] of nodes.entries()) {
      if (
        at === way.length - 1 ||
        doors[at] >= MOST_DOORS ||
        !canJoin(host, room, LONGEST_CORRIDOR)
      ) {
        continue;
      }
      scored.push({
        at,
        score:
          measureRooms(room, host) +
          6 * rng.random() -
          (isEnd && at >= way.length && doors[at] === 1 ? 10 : 0),
      });
    }
    scored.sort((one, two) => one.score - two.score);

    const hosts: number[] = [];

    for (const { at } of scored) {
      hosts.push(at);
    }
    return hosts;
  }

  // Each round, a room the placed ones can reach is joined to the first host whose corridor fits: the theme's rooms before the dead ends
  const pending = rest.slice();

  while (pending.length > 0) {
    const options: WingRoom[] = [];

    for (const room of pending) {
      if (room.role === 'puzzle' && findHosts(room).length > 0) {
        options.push(room);
      }
    }

    const dead: WingRoom[] = [];
    let puzzlesLeft = false;

    for (const room of pending) {
      puzzlesLeft ||= room.role === 'puzzle';
      if (room.role !== 'puzzle' && findHosts(room).length > 0) {
        dead.push(room);
      }
    }

    // Dead ends wait until every one of the theme's rooms is placed
    const pool = options.length === 0 && !puzzlesLeft ? dead : options;

    if (pool.length === 0) {
      return null;
    }

    const room = pool[rollBelow(rng, pool.length)];
    let joined = false;

    for (const at of findHosts(room)) {
      const cells = routeCorridor(rng, tiles, width, nodes[at], room);

      if (cells != null) {
        nodes.push(room);
        doors.push(0);
        carve(at, nodes.length - 1, cells);
        joined = true;
        break;
      }
    }
    if (!joined) {
      return null;
    }
    pending.splice(pending.indexOf(room), 1);
  }
  return { nodes, links, spine: way.length };
}

/**
 * The set each corridor needs, in the order of `links`. The sets of the
 * way are drawn so the way changes the open set at least twice from
 * depth 3 (once before). From depth 3 two corridors in a row also need
 * the same set, so the way has fewer presses than barriers and a button
 * pressed in the wrong zone is a mistake. Every other corridor takes
 * either set.
 */
function drawSets(rng: AleaRNG, links: Link[], spine: number, depth: number): (0 | 1)[] {
  const ways = spine - 1;
  let way: (0 | 1)[] = [];

  for (let tries = 0; tries < 50; tries++) {
    way = [];

    let flips = 0;
    let repeats = 0;
    let held: 0 | 1 = 0;

    for (let edge = 0; edge < ways; edge++) {
      const set: 0 | 1 = rng.random() < 0.5 ? 0 : 1;

      flips += set === held ? 0 : 1;
      repeats += set === held ? 1 : 0;
      way.push(set);
      held = set;
    }
    if (flips >= Math.min(depth >= 3 ? 2 : 1, ways) && (repeats >= 1 || ways < 3)) {
      break;
    }
  }

  const sets: (0 | 1)[] = [];

  for (const link of links) {
    if (link.child < spine) {
      sets.push(way[link.child - 1]);
    } else {
      sets.push(rng.random() < 0.5 ? 0 : 1);
    }
  }
  return sets;
}

/**
 * Sets the barriers on a grown wing and lays the buttons. Some corridors
 * off the way have no barrier: the rooms they join are one zone, and the
 * walker crosses it freely. A zone holds a red button (opens the A
 * barriers, shuts the B ones) and a blue one when it meets both sets or,
 * for a trap, sometimes when it meets one; the two stand in different
 * rooms of the zone when it has more than one. So a press that shuts the
 * way needs the other colour's button found again, never a way out of
 * the zone that is gone. Null when a room has no cell for its button.
 */
function layBarriers(
  rng: AleaRNG,
  wing: PuzzleWing,
  grown: Grown,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom | null {
  const { nodes, links, spine } = grown;
  const sets = drawSets(rng, links, spine, depth);

  // Corridors with no barrier, off the way only: the rooms they join are one zone
  const free: boolean[] = [];
  const zone = createRange(nodes.length);

  for (const link of links) {
    free.push(link.child >= spine && rng.random() < 0.55);
  }

  function findZone(node: number): number {
    let root = node;

    while (zone[root] !== root) {
      root = zone[root];
    }
    return root;
  }
  for (const [at, link] of links.entries()) {
    if (free[at]) {
      zone[findZone(link.child)] = findZone(link.parent);
    }
  }

  // The sets each zone meets through its barriers (the entry room's start is A)
  const met = new Map<number, Set<number>>();

  for (let node = 0; node < nodes.length; node++) {
    met.set(findZone(node), new Set<number>());
  }
  met.get(findZone(0))?.add(0);
  for (const [at, link] of links.entries()) {
    if (!free[at]) {
      met.get(findZone(link.parent))?.add(sets[at]);
      met.get(findZone(link.child))?.add(sets[at]);
    }
  }

  // Each room's rim cell at each corridor, for the buttons to stand clear of
  const rims = createLists<number>(nodes.length);
  const rimIn = new Map<number, number>();
  const rimOut = new Map<number, number>();

  for (const link of links) {
    const above = findRimCell(nodes[link.parent], link.cells[0], width);
    const below = findRimCell(nodes[link.child], link.cells[link.cells.length - 1], width);

    rims[link.parent].push(above);
    rims[link.child].push(below);
    rimIn.set(link.child, above);
    rimOut.set(link.child, below);
  }

  // The buttons of each zone
  const placed = createLists<number>(nodes.length);

  for (const [root, colours] of met.entries()) {
    const members: number[] = [];

    for (let node = 0; node < nodes.length; node++) {
      if (findZone(node) === root) {
        members.push(node);
      }
    }

    // The room of the way in this zone, with the set it is entered by and the one it is left by
    let way: number | undefined;

    for (const node of members) {
      if (node < spine - 1) {
        way = node;
        break;
      }
    }
    const needs = colours.size > 1;
    const trap = !needs && !members.includes(spine - 1) && rng.random() < 0.65;

    if (!needs && !trap) {
      continue;
    }

    const enters = way === undefined || way === 0 ? 0 : sets[way - 1];
    const leaves = way === undefined ? 0 : sets[way];

    // Walking the way, the button of the set already open is the tempting wrong one: it stands on the way across its room
    const wrong = enters === leaves ? 1 - leaves : enters;
    const away: number[] = [];

    for (const node of members) {
      if (node !== way) {
        away.push(node);
      }
    }

    for (const colour of [0, 1]) {
      const home =
        way !== undefined && (colour === wrong || away.length === 0 || rng.random() < 0.3)
          ? way
          : (away[rollBelow(rng, away.length)] ?? members[0]);
      const room = nodes[home];
      let next: Link | undefined;

      for (const link of links) {
        if (link.parent === home && link.child < spine) {
          next = link;
          break;
        }
      }
      const inCell = home === 0 ? wing.entry : (rimOut.get(home) ?? wing.entry);
      let outCell = next === undefined ? inCell : (rimIn.get(next.child) ?? inCell);

      // A room off the way is crossed toward its kept cell, or its middle
      if (next === undefined || home !== way) {
        outCell = room.keep[0] ?? (room.y + (room.h >> 1)) * width + room.x + (room.w >> 1);
      }

      const cell = pickButtonCell(
        rng,
        room,
        rims[home],
        inCell,
        outCell,
        width,
        home === way && colour === wrong,
        placed[home],
      );

      if (cell === null) {
        return null;
      }
      tiles[cell] = colour === 0 ? FloorTile.ButtonA : FloorTile.ButtonB;
      placed[home].push(cell);
    }
  }

  // One barrier in each corridor that has one, at the rim of the parent room or the child
  const barriers: number[] = [];

  for (const [at, link] of links.entries()) {
    if (!free[at]) {
      const cell = rng.random() < 0.5 ? link.cells[0] : link.cells[link.cells.length - 1];

      tiles[cell] = sets[at] === 0 ? FloorTile.BarrierA : FloorTile.BarrierB;
      barriers.push(cell);
    }
  }
  return makeBarrierWing(wing, tiles, width, barriers);
}

/**
 * The wing: rooms as the nodes of a tree rooted at the entry room, a
 * corridor on each edge, those of the way shut by a barrier. The
 * corridors, sets and buttons are drawn again until the wing solves, the
 * way changes the open set as often as the depth asks for, a wrong press
 * tempts from depth 3, and no state is cut off from the stairs.
 */
function buildBarrierWing(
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

  const rooms = Math.min(getSpineRooms(depth), puzzles.length);
  const start = tiles.slice();

  // The length of the corridor that joins two rooms of the bare floor, asked once for each pair
  const known = new Map<number, number>();

  function canJoin(one: WingRoom, two: WingRoom, longest: number): boolean {
    const key = Math.min(one.id, two.id) * 1000 + Math.max(one.id, two.id);
    let found = known.get(key);

    // Rooms too far apart for the longest corridor are not routed
    if (measureRooms(one, two) > LONGEST_SPINE_CORRIDOR + 24) {
      return false;
    }
    if (found === undefined) {
      const cells = routeCorridor(
        new AleaRNG('barriers-joins'),
        start,
        width,
        one,
        two,
        LONGEST_SPINE_CORRIDOR,
      );

      found = cells == null ? Number.POSITIVE_INFINITY : cells.length;
      known.set(key, found);
    }
    return found <= longest;
  }

  for (let tries = 0; tries < WING_TRIES; tries++) {
    tiles.set(start);

    const grown = growWing(rng, wing, puzzles, ends, rooms, tiles, width, canJoin);

    // No way through the rooms on this floor: no draw of corridors will find one
    if (grown === 'none') {
      break;
    }

    const built = grown == null ? null : layBarriers(rng, wing, grown, depth, tiles, width);

    if (built != null && isBarrierWingSound(built, depth)) {
      return built;
    }
  }

  // No layout fits: an unsolvable wing, so the floor is drawn again
  tiles.set(start);
  return makeBarrierWing(wing, tiles, width, []);
}

/**
 * The wrong presses a walker on the shortest way is tempted by: for each
 * state on it, each button one move away that is not the way's own next
 * move and whose press leaves the way to the stairs longer than it was
 */
export function countWrongPresses(built: BuiltRoom): number {
  const { room, width } = built;
  const exit = getRoomIndex(room, width, room.exit);
  const expand = expandBarriers(built);
  const start =
    getRoomIndex(room, width, built.start.player) * 2 + readBarrierState(built.start).open;

  // Every state reached, and its four moves
  const index = new Map<number, number>([[start, 0]]);
  const states = [start];
  const after: number[][] = [];

  for (let at = 0; at < states.length; at++) {
    const moves: number[] = [];

    for (const next of expand(states[at])) {
      let found = index.get(next);

      if (found === undefined) {
        found = states.length;
        index.set(next, found);
        states.push(next);
      }
      moves.push(found);
    }
    after.push(moves);
  }

  // The steps to the stairs from each state, walking the moves backwards from them
  const before = createLists<number>(states.length);

  for (const [at, moves] of after.entries()) {
    for (const next of moves) {
      before[next].push(at);
    }
  }

  const left = new Int32Array(states.length).fill(-1);
  const queue: number[] = [];

  for (const [at, state] of states.entries()) {
    if (state >> 1 === exit) {
      left[at] = 0;
      queue.push(at);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    for (const back of before[queue[head]]) {
      if (left[back] < 0) {
        left[back] = left[queue[head]] + 1;
        queue.push(back);
      }
    }
  }

  // Along the shortest way, count the presses that make it longer
  let wrong = 0;

  for (let at = 0; at >= 0 && left[at] > 0;) {
    let step = -1;

    for (const next of after[at]) {
      if (left[next] === left[at] - 1 && step < 0) {
        step = next;
      }
      if (next !== at && states[next] % 2 !== states[at] % 2 && left[next] > left[at]) {
        wrong++;
      }
    }
    at = step;
  }
  return wrong;
}

/**
 * Whether a laid wing is sound: it solves, no state is cut off from the
 * stairs, and the way changes the open set as often as the depth asks for.
 * From depth 3 some button is a tempting wrong press.
 */
function isBarrierWingSound(built: BuiltRoom, depth: number): boolean {
  const found = searchBarriers(built, true);

  if (found?.open !== true || solveBarriers(built) == null) {
    return false;
  }
  if (countFlips(built) < (depth >= 3 ? 2 : 1)) {
    return false;
  }
  return depth < 3 || countWrongPresses(built) >= 1;
}
