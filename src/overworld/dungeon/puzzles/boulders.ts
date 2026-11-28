import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  FloorTile,
  isTile,
  turnBack,
} from '../../../data/overworld/dungeon-floors';
import {
  clearRoom,
  enterByExit,
  expandSteps,
  findDoorwayGuard,
  findRoomNeighbours,
  getRoomCell,
  getRoomIndex,
  hasKeys,
  placeRockBlock,
  readDirections,
  restoreRoom,
  rollBelow,
  saveRoom,
  scatterRock,
  searchGrid,
  stepInRoom,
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
 * Strength boulders. The way to the exit is shut by holes (or by
 * barriers that open while every switch is held down), one on each open
 * cell beside the exit doorway. A boulder pushed into a hole fills it and
 * is gone; a boulder on a switch holds it down.
 *
 * A room is built backwards from its solved state: the boulders start in
 * their holes or on their switches with the walker at the exit, and the
 * walker pulls them away at random. Every pull undone is meant to be a
 * push, and the search measures the result: a layout it finds unsolvable,
 * out of its band or able to shut the walker in is thrown away.
 */

/** What the room is built with, kept on `BuiltRoom.extra` */
export interface BoulderRoom {
  goal: 'pit' | 'switch';
  /** Holes, as floor cells */
  pits: number[];
  switches: number[];
  /** Cells shut while any switch is up */
  barriers: number[];
}

/** The walker's own state in a boulder room, kept on `PuzzleState.extra` */
export interface BoulderState {
  /** Boulders still standing, as floor cells, sorted */
  boulders: number[];
  /** Holes a boulder has filled, sorted */
  filled: number[];
}

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 24;

/** The most boulders a room holds, which keeps its states under the search cap */
const BOULDERS_MAX = 2;

/** Room indices pack into 7 bits each in a state's number */
const PACK = 128;

export default function createBoulderPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Boulders,
    build: buildBoulderRoom,
    solve: solveBoulderRoom,
    band: getBoulderBand,
    step: stepBoulderRoom,
    tiles: [FloorTile.Boulder, FloorTile.Pit, FloorTile.Switch, FloorTile.Barrier],
  };
}

function getBoulderBand(depth: number): [number, number] {
  return [6 + Math.floor((3 * depth) / 2), 80 + 10 * depth];
}

/** The boulders and holes as a room shows them: the walker's state inside it, the start outside */
export function readBoulderState(built: BuiltRoom, state: PuzzleState | null): BoulderState {
  return readOwnState(state ?? built.start);
}

function isBoulderState(value: unknown): value is BoulderState {
  return hasKeys(value, ['boulders', 'filled']);
}

function isBoulderRoom(value: unknown): value is BoulderRoom {
  return hasKeys(value, ['goal', 'pits', 'switches', 'barriers']);
}

/** A walker's state in a boulder room */
function readOwnState(state: PuzzleState): BoulderState {
  if (!isBoulderState(state.extra)) {
    throw new Error('not a boulder room state');
  }
  return state.extra;
}

/** What a boulder room was built with */
export function readBoulderRoom(built: BuiltRoom): BoulderRoom {
  if (!isBoulderRoom(built.extra)) {
    throw new Error('not a boulder room');
  }
  return built.extra;
}

/** Whether a room's barriers are shut: a switch room with any switch not held down */
export function isBarrierShut(room: BoulderRoom, boulders: readonly number[]): boolean {
  if (room.goal !== 'switch') {
    return false;
  }
  for (const held of room.switches) {
    if (!boulders.includes(held)) {
      return true;
    }
  }
  return false;
}

function sortCells(cells: number[]): number[] {
  return cells.toSorted((one, two) => one - two);
}

/**
 * A boulder room read once into room-index arrays. Its states are
 * packed numbers: the walker's room index, then each boulder's (sorted,
 * `GONE` for one sunk or never there), then the filled holes as bits
 */
interface BoulderGrid {
  built: BuiltRoom;
  w: number;
  h: number;
  rock: Uint8Array;
  /** Each cell's hole, by its place in `pits`, or -1 */
  pit: Int8Array;
  barrier: Uint8Array;
  door: Uint8Array;
  /** Switch cells as room indices */
  switches: number[];
}

/** A boulder's slot with no boulder in it, which sorts after every room index */
const GONE = PACK - 1;

const GRIDS = new WeakMap<BuiltRoom, BoulderGrid>();

function getBoulderGrid(built: BuiltRoom): BoulderGrid {
  const kept = GRIDS.get(built);

  if (kept != null) {
    return kept;
  }

  const { room, tiles, width } = built;
  const layout = readBoulderRoom(built);
  const size = room.w * room.h;
  const grid: BoulderGrid = {
    built,
    w: room.w,
    h: room.h,
    rock: new Uint8Array(size),
    pit: new Int8Array(size).fill(-1),
    barrier: new Uint8Array(size),
    door: new Uint8Array(size),
    switches: [],
  };

  for (let index = 0; index < size; index++) {
    grid.rock[index] = isTile(tiles, getRoomCell(room, width, index), FloorTile.Wall) ? 1 : 0;
  }
  for (const [at, pit] of layout.pits.entries()) {
    grid.pit[getRoomIndex(room, width, pit)] = at;
  }
  for (const cell of layout.barriers) {
    grid.barrier[getRoomIndex(room, width, cell)] = 1;
  }
  for (const cell of layout.switches) {
    grid.switches.push(getRoomIndex(room, width, cell));
  }
  grid.door[getRoomIndex(room, width, room.entry)] = 1;
  grid.door[getRoomIndex(room, width, room.exit)] = 1;
  GRIDS.set(built, grid);
  return grid;
}

/** The room index one step on, or -1 past the rim */
function stepGrid(grid: BoulderGrid, index: number, direction: Direction): number {
  const x = index % grid.w;

  if (direction === 0) {
    return index >= grid.w ? index - grid.w : -1;
  }
  if (direction === 2) {
    return index + grid.w < grid.w * grid.h ? index + grid.w : -1;
  }
  if (direction === 1) {
    return x + 1 < grid.w ? index + 1 : -1;
  }
  return x > 0 ? index - 1 : -1;
}

function packGrid(player: number, boulders: number[], filled: number): number {
  let packed = filled;

  boulders.sort((one, two) => one - two);
  for (let at = BOULDERS_MAX - 1; at >= 0; at--) {
    packed = packed * PACK + (boulders.at(at) ?? GONE);
  }
  return packed * PACK + player;
}

/** A packed state's boulders, `GONE` included, and its filled holes */
function unpackGrid(packed: number): { player: number; boulders: number[]; filled: number } {
  let rest = Math.floor(packed / PACK);
  const boulders: number[] = [];

  for (let at = 0; at < BOULDERS_MAX; at++) {
    boulders.push(rest % PACK);
    rest = Math.floor(rest / PACK);
  }
  return { player: packed % PACK, boulders, filled: rest };
}

/**
 * One step of the walker on a packed state, the rule every search and
 * `step` share: the walker enters open floor, a filled hole or an open
 * barrier. A boulder in the way moves one cell on, never onto a
 * doorway, rock, another boulder or a shut barrier, and sinks into an
 * open hole. A move that goes nowhere answers the same number. Written
 * out for two boulders without arrays, since the searches call it most
 */
function moveBoulders(grid: BoulderGrid, packed: number, direction: Direction): number {
  const player = packed % PACK;
  const rest = (packed - player) / PACK;
  const first = rest % PACK;
  const second = ((rest - first) / PACK) % PACK;
  const filled = (rest - first - second * PACK) / (PACK * PACK);
  let shut = false;

  for (const held of grid.switches) {
    if (held !== first && held !== second) {
      shut = true;
    }
  }

  const to = stepGrid(grid, player, direction);

  if (isBoulderBlocked(grid, to, filled, shut)) {
    return packed;
  }

  // An empty cell is walked onto
  if (to !== first && to !== second) {
    return rest * PACK + to;
  }

  // A boulder moves one cell on; into an open hole it fills it and is gone
  const beyond = stepGrid(grid, to, direction);
  const hole = beyond >= 0 && !isHoleFilled(grid, beyond, filled);

  if (
    beyond < 0 ||
    grid.door[beyond] === 1 ||
    beyond === first ||
    beyond === second ||
    (!hole && isBoulderBlocked(grid, beyond, filled, shut))
  ) {
    return packed;
  }

  const other = to === first ? second : first;
  const moved = hole ? GONE : beyond;
  const low = Math.min(other, moved);
  const high = Math.max(other, moved);
  const nextFilled = hole ? filled + 2 ** grid.pit[beyond] : filled;

  return ((nextFilled * PACK + high) * PACK + low) * PACK + to;
}

/** Whether a cell has no hole, or a hole a boulder has filled */
function isHoleFilled(grid: BoulderGrid, index: number, filled: number): boolean {
  const pit = grid.pit[index];

  return pit < 0 || Math.floor(filled / 2 ** pit) % 2 === 1;
}

/** Whether nothing may enter a cell: past the rim, rock, an open hole or a shut barrier */
function isBoulderBlocked(
  grid: BoulderGrid,
  index: number,
  filled: number,
  shut: boolean,
): boolean {
  return (
    index < 0 ||
    grid.rock[index] === 1 ||
    !isHoleFilled(grid, index, filled) ||
    (shut && grid.barrier[index] === 1)
  );
}

/** A walker's state packed by room index */
function packBoulderState(grid: BoulderGrid, state: PuzzleState): number {
  const { room, width } = grid.built;
  const layout = readBoulderRoom(grid.built);
  const own = readOwnState(state);
  const boulders: number[] = [];
  let filled = 0;

  for (const boulder of own.boulders) {
    boulders.push(getRoomIndex(room, width, boulder));
  }
  for (const [at, pit] of layout.pits.entries()) {
    if (own.filled.includes(pit)) {
      filled += 2 ** at;
    }
  }
  return packGrid(getRoomIndex(room, width, state.player), boulders, filled);
}

function unpackBoulderState(grid: BoulderGrid, packed: number): PuzzleState {
  const { room, width } = grid.built;
  const layout = readBoulderRoom(grid.built);
  const { player, boulders, filled } = unpackGrid(packed);
  const own: BoulderState = { boulders: [], filled: [] };

  for (const boulder of boulders) {
    if (boulder !== GONE) {
      own.boulders.push(getRoomCell(room, width, boulder));
    }
  }
  for (const [at, pit] of layout.pits.entries()) {
    if (Math.floor(filled / 2 ** at) % 2 === 1) {
      own.filled.push(pit);
    }
  }
  own.boulders = sortCells(own.boulders);
  return { player: getRoomCell(room, width, player), extra: own };
}

function stepBoulderRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const grid = getBoulderGrid(built);
  const packed = packBoulderState(grid, state);
  const next = moveBoulders(grid, packed, direction);

  if (next === packed) {
    return { state, changed: [] };
  }

  // A plain step keeps the room as it was
  const moved = unpackBoulderState(grid, next);

  if (Math.floor(next / PACK) === Math.floor(packed / PACK)) {
    return { state: { player: moved.player, extra: state.extra }, changed: [] };
  }

  // A push changes the boulder's two cells, and the barriers when the switches turn them
  const layout = readBoulderRoom(built);
  const beyond = stepInRoom(built.room, built.width, moved.player, direction);
  const changed = [moved.player, beyond];
  const before = isBarrierShut(layout, readOwnState(state).boulders);

  if (isBarrierShut(layout, readOwnState(moved).boulders) !== before) {
    changed.push(...layout.barriers);
  }
  return { state: moved, changed };
}

/** The four packed states one step from `packed` */
function expandBoulderSteps(grid: BoulderGrid, packed: number): number[] {
  return expandSteps(packed, (from, direction) => moveBoulders(grid, from, direction));
}

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

/**
 * The room searched by pushes: each state is where the boulders stand
 * and which part of the room the walker can walk round, named by its
 * lowest cell. Answers how many there are, and whether every one of
 * them can still reach a doorway, or null past the search cap
 */
function searchBoulderPushes(built: BuiltRoom): { states: number; open: boolean } | null {
  const grid = getBoulderGrid(built);
  const size = grid.w * grid.h;
  const entry = getRoomIndex(built.room, built.width, built.room.entry);
  const exit = getRoomIndex(built.room, built.width, built.room.exit);
  // Each boulder layout's parts of the room: every cell's lowest cell walked round with it
  const parts = new Map<number, Int16Array>();
  const queue = new Int16Array(size);

  // Split one boulder layout's room into the parts a walker walks round
  const splitRoom = (layout: number): Int16Array => {
    const known = parts.get(layout);

    if (known != null) {
      return known;
    }

    const first = layout % PACK;
    const second = ((layout - first) / PACK) % PACK;
    const filled = (layout - first - second * PACK) / (PACK * PACK);
    let shut = false;

    for (const held of grid.switches) {
      if (held !== first && held !== second) {
        shut = true;
      }
    }

    const part = new Int16Array(size).fill(-1);

    for (let from = 0; from < size; from++) {
      if (part[from] >= 0 || from === first || from === second) {
        continue;
      }
      if (isBoulderBlocked(grid, from, filled, shut)) {
        continue;
      }

      // The flood from the lowest cell not yet in a part names that part
      part[from] = from;
      queue[0] = from;
      let count = 1;

      for (let head = 0; head < count; head++) {
        for (const direction of DIRECTIONS) {
          const next = stepGrid(grid, queue[head], direction);

          if (
            next >= 0 &&
            part[next] < 0 &&
            next !== first &&
            next !== second &&
            !isBoulderBlocked(grid, next, filled, shut)
          ) {
            part[next] = from;
            queue[count++] = next;
          }
        }
      }
    }
    parts.set(layout, part);
    return part;
  };

  // A packed state named by its part of the room
  const nameState = (packed: number): number => {
    const player = packed % PACK;
    const layout = (packed - player) / PACK;
    const part = splitRoom(layout);

    return layout * PACK + (part[player] < 0 ? player : part[player]);
  };

  const found = searchGrid({
    start: nameState(packBoulderState(grid, built.start)),
    expand: (named) => {
      const lowest = named % PACK;
      const layout = (named - lowest) / PACK;
      const part = splitRoom(layout);
      const pushes: number[] = [];

      // Every push from the part: the walker stands beside a boulder and walks into it
      const first = layout % PACK;
      const second = ((layout - first) / PACK) % PACK;

      for (const boulder of [first, second]) {
        if (boulder === GONE) {
          continue;
        }
        for (const direction of DIRECTIONS) {
          const cell = stepGrid(grid, boulder, turnBack(direction));

          if (cell < 0 || part[cell] !== lowest) {
            continue;
          }

          const next = moveBoulders(grid, layout * PACK + cell, direction);

          if ((next - (next % PACK)) / PACK !== layout) {
            pushes.push(nameState(next));
          }
        }
      }
      return pushes;
    },
    isGoal: () => false,
    isOut: (named) => {
      const lowest = named % PACK;
      const part = splitRoom((named - lowest) / PACK);

      return part[entry] === lowest || part[exit] === lowest;
    },
    whole: true,
  });

  return found == null ? null : { states: found.states, open: found.open };
}

/** The shortest way through by steps, as directions, or null */
function searchBoulderSteps(built: BuiltRoom): Direction[] | null {
  const grid = getBoulderGrid(built);
  const exit = getRoomIndex(built.room, built.width, built.room.exit);
  const found = searchGrid({
    start: packBoulderState(grid, built.start),
    expand: (packed) => expandBoulderSteps(grid, packed),
    isGoal: (packed) => packed % PACK === exit,
  });

  return found?.length == null ? null : readDirections(found.path);
}

/**
 * The whole room searched: the shortest solution's length in steps, or
 * null when it does not solve, runs past the cap, or has a state from
 * which neither doorway can be reached again
 */
function measureBoulderRoom(built: BuiltRoom): number | null {
  // Entered by either doorway, no push may shut the walker in
  if (
    searchBoulderPushes(built)?.open !== true ||
    searchBoulderPushes(enterByExit(built))?.open !== true
  ) {
    return null;
  }
  return searchBoulderSteps(built)?.length ?? null;
}

/**
 * How many push states a boulder room has and whether a doorway can be
 * reached from every one, for tests: null past the search cap
 */
export function checkBoulderRoom(built: BuiltRoom): { states: number; open: boolean } | null {
  return searchBoulderPushes(built);
}

function solveBoulderRoom(built: BuiltRoom): Direction[] | null {
  return searchBoulderSteps(built);
}

/** Throw for a room too large for a room index to pack into 7 bits beside the empty mark */
export function assertRoomPacks(room: PuzzleRoom): void {
  if (room.w * room.h >= GONE) {
    throw new Error(`A ${room.w}x${room.h} puzzle room is too large to pack`);
  }
}

/** A room with nothing in it, the layout of last resort */
function buildEmptyRoom(room: PuzzleRoom, tiles: Uint8Array, width: number): BuiltRoom {
  clearRoom(room, tiles, width);
  return {
    theme: PuzzleTheme.Boulders,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: { boulders: [], filled: [] } satisfies BoulderState },
    doors: [],
    extra: { goal: 'pit', pits: [], switches: [], barriers: [] } satisfies BoulderRoom,
  };
}

function buildBoulderRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getBoulderBand(depth);

  // A state packs each room index into 7 bits, with the top value meaning no boulder
  assertRoomPacks(room);

  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    // Each layout is drawn from an empty room and measured by the whole search
    clearRoom(room, tiles, width);

    const built = drawBoulderLayout(rng, room, depth, tiles, width);
    const length = built == null ? null : measureBoulderRoom(built);

    if (built == null || length == null) {
      continue;
    }
    if (length >= min && length <= max) {
      return built;
    }

    // Outside the band, the nearest layout is kept for when every try misses
    const gap = length < min ? min - length : length - max;

    if (easiest == null || gap < easiest.gap) {
      easiest = { built, saved: saveRoom(room, tiles, width), gap };
    }
  }
  if (easiest == null) {
    return buildEmptyRoom(room, tiles, width);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/** A layout drawn backwards from its solution, or null when this draw cannot hold a puzzle */
function drawBoulderLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom | null {
  const { entry, exit } = room;
  const kept = findDoorwayGuard(room, width);

  // The cells beside the exit are what shuts it; an entry beside it leaves nothing to shut
  if (measureApart(width, entry, exit) <= 1) {
    return null;
  }

  // The cell beside the exit nearest the room's middle is always shut. Rock covers some of the
  // rim cells beside it, so fewer boulders are needed early on
  const beside = findRoomNeighbours(room, tiles, width, exit);
  const middle = (room.y + (room.h >> 1)) * width + room.x + (room.w >> 1);
  let inward = beside[0][0];

  for (const [cell] of beside) {
    if (measureApart(width, cell, middle) < measureApart(width, inward, middle)) {
      inward = cell;
    }
  }

  const guards: number[] = [inward];
  const others: [number, Direction][] = [];

  for (const [cell, direction] of beside) {
    if (cell !== inward) {
      others.push([cell, direction]);
    }
  }

  // Shields are tried in a random order, as many as the boulder limit needs and some more early on
  let needed = 1 + others.length - BOULDERS_MAX;

  if (others.length === 2 && rng.random() < 0.5) {
    others.reverse();
  }
  for (const [cell, direction] of others) {
    const shield = needed > 0 || rng.random() < (depth < 3 ? 0.8 : 0.3);

    if (shield && placeShield(room, tiles, width, cell, direction)) {
      needed--;
      continue;
    }
    guards.push(cell);
  }
  if (guards.length > BOULDERS_MAX) {
    return null;
  }

  // The goals: holes on the guard cells, or barriers there and switches out in the room
  const goal = rng.random() < 0.6 ? 'pit' : 'switch';
  const layout: BoulderRoom = { goal, pits: [], switches: [], barriers: [] };
  const busy = new Set<number>([...kept, ...guards]);

  if (goal === 'pit') {
    layout.pits = sortCells(guards);
  } else {
    layout.barriers = sortCells(guards);
    for (let tries = 0; tries < 40 && layout.switches.length < guards.length; tries++) {
      const cell = getRoomCell(room, width, rollBelow(rng, room.w * room.h));

      if (
        !busy.has(cell) &&
        isFarFrom(width, cell, guards) &&
        isTile(tiles, cell, FloorTile.Floor)
      ) {
        layout.switches.push(cell);
        busy.add(cell);
      }
    }
    if (layout.switches.length < guards.length) {
      return null;
    }
    layout.switches = sortCells(layout.switches);
  }

  // A few blocks of rock to push round, more deeper down
  const around = new Set<number>(busy);

  for (const cell of busy) {
    for (const [next] of findRoomNeighbours(room, tiles, width, cell)) {
      around.add(next);
    }
  }
  scatterRock(rng, room, tiles, width, 1 + rollBelow(rng, 2 + (depth >> 1)), around);

  // Pull the boulders off their goals, from the solved room
  // A hole in a corner is pulled out of from one cell only, so a walk that misses it walks again
  let pulled: number[] | null = null;

  for (let walks = 0; walks < 30 && pulled == null; walks++) {
    pulled = pullBoulders(rng, room, tiles, width, layout, 40 + depth * 24);
  }

  if (pulled == null) {
    return null;
  }
  for (const cell of layout.pits) {
    tiles[cell] = FloorTile.Pit;
  }
  for (const cell of layout.switches) {
    tiles[cell] = FloorTile.Switch;
  }
  for (const cell of layout.barriers) {
    tiles[cell] = FloorTile.Barrier;
  }
  for (const cell of pulled) {
    tiles[cell] = FloorTile.Boulder;
  }
  return {
    theme: PuzzleTheme.Boulders,
    room,
    tiles,
    width,
    start: { player: entry, extra: { boulders: sortCells(pulled), filled: [] } },
    doors: [],
    extra: layout,
  };
}

/** How many king's moves apart two cells are */
function measureApart(width: number, one: number, two: number): number {
  return Math.max(
    Math.abs((one % width) - (two % width)),
    Math.abs(Math.floor(one / width) - Math.floor(two / width)),
  );
}

/** Whether `cell` is two cells or more from each of `others`, diagonals counted */
function isFarFrom(width: number, cell: number, others: readonly number[]): boolean {
  for (const other of others) {
    if (measureApart(width, cell, other) < 2) {
      return false;
    }
  }
  return true;
}

/**
 * Cover a rim cell beside the exit with a 2x2 block of rock, reaching
 * on along the rim and one cell in. Answers whether it fit
 */
function placeShield(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  cell: number,
  along: Direction,
): boolean {
  const next = stepInRoom(room, width, cell, along);
  const x = cell % width;
  const y = Math.floor(cell / width);
  const across = along === 0 || along === 2 ? 1 : width;
  const inward = getRoomIndex(room, width, cell + across) >= 0 ? across : -across;
  const corners = [cell, next, cell + inward, next + inward];
  let left = x;
  let top = y;

  for (const corner of corners) {
    left = Math.min(left, corner % width);
    top = Math.min(top, Math.floor(corner / width));
  }

  const kept = new Set([
    room.entry,
    room.exit,
    ...findDoorwayGuard({ ...room, exit: room.entry }, width),
  ]);

  return placeRockBlock(room, tiles, width, left, top, kept);
}

/**
 * The walker's pulls, played from the solved room: each boulder starts
 * in its hole or on its switch with the walker at the exit, and a pull
 * is a push undone. Answers where the boulders end up, or null when one
 * never left its goal
 */
function pullBoulders(
  rng: AleaRNG,
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  layout: BoulderRoom,
  moves: number,
): number[] | null {
  const goals = layout.goal === 'pit' ? layout.pits : layout.switches;
  const boulders = [...goals];
  // A boulder still in its hole is under the floor, so the walker crosses it
  const sunk = new Set<number>(layout.goal === 'pit' ? goals : []);
  const enters = (cell: number): boolean => {
    if (cell < 0 || isTile(tiles, cell, FloorTile.Wall)) {
      return false;
    }
    if (layout.pits.includes(cell)) {
      return sunk.has(cell);
    }
    if (boulders.includes(cell)) {
      return false;
    }
    return !(isBarrierShut(layout, boulders) && layout.barriers.includes(cell));
  };
  let player = room.exit;

  const canPull = (direction: Direction): boolean => {
    const behind = stepInRoom(room, width, player, turnBack(direction));

    return (
      behind >= 0 &&
      boulders.includes(behind) &&
      enters(stepInRoom(room, width, player, direction)) &&
      player !== room.entry &&
      player !== room.exit &&
      !layout.pits.includes(player)
    );
  };

  for (let move = 0; move < moves; move++) {
    // A pull is taken most times one is there to take, so the boulders travel
    const pulls: Direction[] = [];

    for (const direction of [0, 1, 2, 3] as const) {
      if (canPull(direction)) {
        pulls.push(direction);
      }
    }

    const pulling = pulls.length > 0 && rng.random() < 0.85;
    const direction = pulling
      ? pulls[rollBelow(rng, pulls.length)]
      : turnDirection(rollBelow(rng, 4), 0);
    const to = stepInRoom(room, width, player, direction);

    if (!enters(to)) {
      continue;
    }

    // The boulder behind follows onto the cell the walker leaves, never a doorway or a hole
    if (pulling) {
      const behind = stepInRoom(room, width, player, turnBack(direction));

      boulders[boulders.indexOf(behind)] = player;
      sunk.delete(behind);
    }
    player = to;
  }

  for (const boulder of boulders) {
    if (goals.includes(boulder)) {
      return null;
    }
  }
  return boulders;
}
