import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import type { Floor } from '../floor';
import {
  clearRoom,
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
 * Ledges, after the ledge mazes of Route 111's desert, Route 210 and
 * the Victory Road ledges. The room is one level of open ground with
 * lips set in it. A lip is a one-way edge: stepping into it from the
 * side it faces hops the walker over it onto the ground beyond, and
 * every other way into it is shut. Nothing climbs back over a lip, so
 * a way back is a walk round the end of one.
 *
 * Lips face the way down, the doorway's side toward the exit, or
 * sideways, never back up and never north: a room whose exit lies
 * north is built from east and west lips alone. The layout is searched for, not drawn by
 * hand: segments of lip are set, moved and taken away until the room
 * has the shape of the genre. The straight way from the entry to the
 * exit crosses a lip that drops the walker short of the goal, into
 * ground that costs a long walk round to leave; the real way loops
 * away from the exit and comes down a lip farther along. Every cell
 * the walker can reach still leads to the exit, so no drop strands
 * anybody.
 *
 * No rock is laid, so the room has no thin island for the wall mend.
 */

/** What the room is built with, kept on `BuiltRoom.extra` */
export interface LedgeRoom {
  /** Each room cell by room index: the way its lip faces, or -1 for open ground */
  lips: number[];
}

function isLedgeRoom(value: unknown): value is LedgeRoom {
  return hasKeys(value, ['lips']);
}

/** What a ledge room was built with */
export function readLedgeRoom(built: BuiltRoom): LedgeRoom {
  if (!isLedgeRoom(built.extra)) {
    throw new Error('not a ledge room');
  }
  return built.extra;
}

/** How many layouts are grown from bare ground before the closest is kept */
const ROUNDS = 8;

/** How many changes are tried on one layout */
const STEPS = 1500;

/** What scoreLedgePuzzle gives a room that meets the whole brief */
const FULL_SCORE = 5;

/** How many changes are tried after a layout meets the brief, to tidy it */
const TIDY_STEPS = 200;

/** How much worse a step may be and still be kept now and then */
const SLIP = 0.5;

/** The most lip segments a room holds */
const MAX_SEGMENTS = 5;

/** The most bands of rock a room holds */
const MAX_BANDS = 3;

const DIRECTIONS: readonly Direction[] = [0, 1, 2, 3];

const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];

/** A band of rock two cells thick, in room cells, laid from a rim of the room */
interface Band {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A layout under search: bands of rock and the lips set among them */
interface Layout {
  bands: Band[];
  segments: Segment[];
}

/** One run of lip: cells in a line, each facing the same way */
interface Segment {
  /** The way every cell of it faces */
  facing: Direction;
  /** Room indices */
  cells: number[];
}

export default function createLedgePuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Ledges,
    build: buildLedgeRoom,
    solve: solveLedgeRoom,
    band: getLedgeBand,
    step: stepLedgeRoom,
    tiles: [FloorTile.Ledge],
  };
}

function getLedgeBand(depth: number): [number, number] {
  return [6 + (depth >> 1), 80 + 10 * depth];
}

/** A ledge room read once into room-index arrays */
interface LedgeGrid {
  w: number;
  h: number;
  /** The way each cell's lip faces, or -1 */
  lip: Int8Array;
  /** 1 for a cell of rock */
  rock: Uint8Array;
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
    rock: new Uint8Array(room.w * room.h),
  };

  for (let index = 0; index < room.w * room.h; index++) {
    grid.rock[index] = isTile(tiles, getRoomCell(room, width, index), FloorTile.Wall) ? 1 : 0;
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
 * `step` share. Open ground is walked. A lip is never stood on: walking
 * into it the way it faces hops over it, onto the ground beyond, and
 * walking into it any other way goes nowhere. A move that goes nowhere
 * answers the same index
 */
function moveLedges(grid: LedgeGrid, player: number, direction: Direction): number {
  const to = stepGrid(grid, player, direction);

  if (to < 0 || grid.rock[to] === 1) {
    return player;
  }
  if (grid.lip[to] < 0) {
    return to;
  }
  if (grid.lip[to] !== direction) {
    return player;
  }

  const beyond = stepGrid(grid, to, direction);

  return beyond >= 0 && grid.rock[beyond] === 0 && grid.lip[beyond] < 0 ? beyond : player;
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

/**
 * What the board draws of the ledge rooms on a floor: each lip cell
 * and the way it faces, as floor cells
 */
export function readLedgeLips(floor: Floor): Map<number, Direction> {
  const lips = new Map<number, Direction>();

  for (const puzzle of floor.puzzles) {
    if (puzzle.theme !== PuzzleTheme.Ledges || !isLedgeRoom(puzzle.built.extra)) {
      continue;
    }

    const { room, width } = puzzle.built;

    for (const [index, facing] of puzzle.built.extra.lips.entries()) {
      if (facing >= 0) {
        lips.set(getRoomCell(room, width, index), turnDirection(0, facing));
      }
    }
  }
  return lips;
}

function buildFlatRoom(room: PuzzleRoom, tiles: Uint8Array, width: number): BuiltRoom {
  return layLedgeRoom(room, tiles, width, { bands: [], segments: [] });
}

/** The way down in a room: the way from the entry toward the exit along the longer axis, or vertical on a tie */
function readDown(room: PuzzleRoom, width: number): Direction {
  const across = (room.exit % width) - (room.entry % width);
  const down = Math.floor(room.exit / width) - Math.floor(room.entry / width);

  if (Math.abs(down) >= Math.abs(across)) {
    return down >= 0 ? 2 : 0;
  }
  return across > 0 ? 1 : 3;
}

/** What a ledge room is built against */
interface LedgeWorld {
  room: PuzzleRoom;
  entry: number;
  exit: number;
  down: Direction;
  /** Room indices the walker's doorways keep clear: the doorways and the cells round them */
  guard: Set<number>;
}

function readWorld(room: PuzzleRoom, width: number): LedgeWorld {
  const entry = getRoomIndex(room, width, room.entry);
  const exit = getRoomIndex(room, width, room.exit);
  const guard = new Set<number>();

  for (const door of [entry, exit]) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = (door % room.w) + dx;
        const y = Math.floor(door / room.w) + dy;

        if (x >= 0 && y >= 0 && x < room.w && y < room.h) {
          guard.add(y * room.w + x);
        }
      }
    }
  }
  return { room, entry, exit, down: readDown(room, width), guard };
}

function buildLedgeRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getLedgeBand(depth);
  const world = readWorld(room, width);
  let best: { layout: Layout; score: number } | null = null;

  // Layouts are grown from bare ground by setting, moving and taking away bands of rock and
  // segments of lip, a change kept when the room is still fair and no further from the brief.
  // Once it meets the brief the changes go on to take things away, so the room reads as a few
  // long edges
  for (let round = 0; round < ROUNDS * 8 && !(best != null && best.score >= FULL_SCORE); round++) {
    let layout: Layout = { bands: [], segments: [] };
    let peak: { layout: Layout; score: number; cost: number } | null = null;
    let score = -1;
    let cost = Infinity;
    let left = STEPS;

    for (let step = 0; step < left; step++) {
      const next = reshapeLedges(rng, world, layout);

      if (next == null) {
        continue;
      }

      const measure = measureGrid(deriveLedgeGrid(world, next), world);

      if (measure == null || !measure.open || measure.length < min || measure.length > max) {
        continue;
      }

      const gained = scoreLedgePuzzle(measure);
      const spent = countCells(next) + 3 * (next.segments.length + next.bands.length);

      // A step that is no worse is kept; a little worse is kept now and then, to leave a plateau
      const slips = score < FULL_SCORE && gained >= score - SLIP && rollBelow(rng, 8) === 0;

      if (gained > score || (gained === score && (score < FULL_SCORE || spent <= cost)) || slips) {
        if (gained >= FULL_SCORE && score < FULL_SCORE) {
          left = step + TIDY_STEPS;
        }
        layout = next;
        score = gained;
        cost = spent;
        if (peak == null || gained > peak.score || (gained === peak.score && spent <= peak.cost)) {
          peak = { layout, score, cost };
        }
      }
    }
    if (peak != null && (best == null || peak.score > best.score)) {
      best = { layout: peak.layout, score: peak.score };
    }
  }
  if (best == null) {
    return buildFlatRoom(room, tiles, width);
  }
  return layLedgeRoom(room, tiles, width, pruneLayout(world, best.layout, best.score, min, max));
}

/**
 * A layout with every band and segment that the brief does not need
 * taken away, one at a time, so what is left each earns its place
 */
function pruneLayout(
  world: LedgeWorld,
  layout: Layout,
  score: number,
  min: number,
  max: number,
): Layout {
  let kept = layout;

  for (let again = true; again;) {
    again = false;
    for (const part of [...kept.bands, ...kept.segments]) {
      const next: Layout = {
        bands: kept.bands.filter((band) => band !== part),
        segments: kept.segments.filter((segment) => segment !== part),
      };
      const measure = measureGrid(deriveLedgeGrid(world, next), world);

      if (
        measure?.open === true &&
        measure.length >= min &&
        measure.length <= max &&
        scoreLedgePuzzle(measure) >= score &&
        isLayoutFair(world, next)
      ) {
        kept = next;
        again = true;
        break;
      }
    }
  }
  return kept;
}

function countCells(layout: Layout): number {
  let count = 0;

  for (const segment of layout.segments) {
    count += segment.cells.length;
  }
  for (const band of layout.bands) {
    count += (band.w * band.h) >> 1;
  }
  return count;
}

function flattenSegments(room: PuzzleRoom, segments: readonly Segment[]): number[] {
  const lips = new Array<number>(room.w * room.h).fill(-1);

  for (const segment of segments) {
    for (const cell of segment.cells) {
      lips[cell] = segment.facing;
    }
  }
  return lips;
}

function flattenBands(room: PuzzleRoom, bands: readonly Band[]): Uint8Array {
  const rock = new Uint8Array(room.w * room.h);

  for (const band of bands) {
    for (let y = band.y; y < band.y + band.h; y++) {
      for (let x = band.x; x < band.x + band.w; x++) {
        rock[y * room.w + x] = 1;
      }
    }
  }
  return rock;
}

/** What a ledge room asks of the walker, read off its shortest way through */
export interface LedgeMeasure {
  /** Moves on the shortest way from the entry to the exit */
  length: number;
  /** The entry's straight (Manhattan) distance from the exit */
  straight: number;
  /**
   * Drops the straight way offers that cost: a hop from a cell on a straight way (one on a
   * shortest line to the exit that the entry reaches without turning back) that lands no farther from the exit
   * along the way down and at least `SHORT_COST` moves farther from it by the room's rules than the cell it left
   */
  tempting: number;
  /** The most any such drop costs: how many moves farther from the exit it lands than it left */
  shortfall: number;
  /** How far the shortest way strays from the exit: the most its distance climbs over its lowest so far */
  loop: number;
  /** Whether a drop comes after the shortest way has strayed `LOOP_MIN` from the exit */
  dropsAfterLoop: boolean;
  /** Whether the exit is out of reach on foot: some lip must be hopped */
  forced: boolean;
  /** Whether every cell reached from the entry still reaches the exit */
  open: boolean;
}

/** How many moves more a tempting drop's landing must be from the exit than the cell it left */
const SHORT_COST = 4;

/** How far the shortest way strays from the exit before it comes down a lip */
const LOOP_MIN = 3;

/** How many moves longer than the straight way a room's shortest way must be */
const LENGTH_EXTRA = 5;

function measureApart(grid: LedgeGrid, from: number, to: number): number {
  return (
    Math.abs((from % grid.w) - (to % grid.w)) +
    Math.abs(Math.floor(from / grid.w) - Math.floor(to / grid.w))
  );
}

/** How far a cell is from the exit along the room's way down, the cells across it left out */
function measureGap(grid: LedgeGrid, world: LedgeWorld, cell: number): number {
  const vertical = world.down % 2 === 0;
  const at = vertical ? Math.floor(cell / grid.w) : cell % grid.w;
  const goal = vertical ? Math.floor(world.exit / grid.w) : world.exit % grid.w;

  return Math.abs(at - goal);
}

/** A ledge grid read straight from a layout */
function deriveLedgeGrid(world: LedgeWorld, layout: Layout): LedgeGrid {
  const { room } = world;

  return {
    w: room.w,
    h: room.h,
    lip: Int8Array.from(flattenSegments(room, layout.segments)),
    rock: flattenBands(room, layout.bands),
  };
}

/**
 * The room measured against what the mainline ledge mazes ask. Null
 * when the entry cannot reach the exit
 */
function measureGrid(grid: LedgeGrid, world: LedgeWorld): LedgeMeasure | null {
  const { exit, entry } = world;
  const size = grid.w * grid.h;

  // Every cell reached from the entry, by distance, with the cells one move on from each
  // (four slots a cell, -1 for a move that goes nowhere)
  const from = new Int32Array(size).fill(-1);
  const parent = new Int32Array(size).fill(-1);
  const order: number[] = [entry];
  const moves = new Int32Array(size * 4).fill(-1);

  from[entry] = 0;
  for (let head = 0; head < order.length; head++) {
    const cell = order[head];

    for (const direction of DIRECTIONS) {
      const to = moveLedges(grid, cell, direction);

      if (to === cell) {
        continue;
      }
      moves[cell * 4 + direction] = to;
      if (from[to] < 0) {
        from[to] = from[cell] + 1;
        parent[to] = cell;
        order.push(to);
      }
    }
  }
  if (from[exit] < 0) {
    return null;
  }

  // Each reached cell's distance to the exit, over the moves reversed: each cell keeps a
  // linked list of the moves that end on it
  const backHead = new Int32Array(size).fill(-1);
  const backNext = new Int32Array(size * 4).fill(-1);

  for (const cell of order) {
    for (let slot = cell * 4; slot < cell * 4 + 4; slot++) {
      if (moves[slot] >= 0) {
        backNext[slot] = backHead[moves[slot]];
        backHead[moves[slot]] = slot;
      }
    }
  }

  const toExit = new Int32Array(size).fill(-1);
  const queue = [exit];

  toExit[exit] = 0;
  for (let head = 0; head < queue.length; head++) {
    for (let slot = backHead[queue[head]]; slot >= 0; slot = backNext[slot]) {
      const before = slot >> 2;

      if (toExit[before] < 0) {
        toExit[before] = toExit[queue[head]] + 1;
        queue.push(before);
      }
    }
  }

  // No drop may strand anybody: every cell reached leads to the exit
  const open = order.every((cell) => toExit[cell] >= 0);

  // The shortest way, cell by cell
  const route: number[] = [];

  for (let cell = exit; cell >= 0; cell = parent[cell]) {
    route.push(cell);
  }
  route.reverse();

  // How far the way strays: the most its distance to the exit climbs over its lowest so far
  let lowest = Infinity;
  let loop = 0;
  let dropsAfterLoop = false;

  for (let at = 0; at < route.length; at++) {
    const apart = measureApart(grid, route[at], exit);

    lowest = Math.min(lowest, apart);
    loop = Math.max(loop, apart - lowest);
    if (at > 0 && loop >= LOOP_MIN && measureApart(grid, route[at], route[at - 1]) >= 2) {
      dropsAfterLoop = true;
    }
  }

  // The ground the walker reaches without hopping, to say whether the exit needs a lip
  const walked = new Uint8Array(size);
  const walk = [entry];

  walked[entry] = 1;

  for (let head = 0; head < walk.length; head++) {
    for (const direction of DIRECTIONS) {
      const to = stepGrid(grid, walk[head], direction);

      if (to >= 0 && grid.rock[to] === 0 && grid.lip[to] < 0 && walked[to] === 0) {
        walked[to] = 1;
        walk.push(to);
      }
    }
  }

  const straight = measureApart(grid, entry, exit);
  let tempting = 0;
  let shortfall = 0;

  for (const cell of order) {
    // Only a cell the straight way walks over and the entry reaches by it
    if (
      from[cell] !== measureApart(grid, entry, cell) ||
      measureApart(grid, entry, cell) + measureApart(grid, cell, exit) !== straight
    ) {
      continue;
    }
    for (let slot = cell * 4; slot < cell * 4 + 4; slot++) {
      const to = moves[slot];

      if (
        to >= 0 &&
        measureApart(grid, cell, to) >= 2 &&
        measureGap(grid, world, to) <= measureGap(grid, world, cell) &&
        toExit[to] >= toExit[cell]
      ) {
        shortfall = Math.max(shortfall, toExit[to] - toExit[cell]);
        if (toExit[to] >= toExit[cell] + SHORT_COST) {
          tempting++;
        }
      }
    }
  }
  return {
    length: from[exit],
    straight,
    tempting,
    shortfall,
    loop,
    dropsAfterLoop,
    forced: walked[exit] === 0,
    open,
  };
}

/**
 * A built ledge room measured: the shortest way through against the
 * straight distance, the tempting drops, and how far the way loops.
 * Null when it does not solve
 */
export function measureLedgeRoom(built: BuiltRoom): LedgeMeasure | null {
  return measureGrid(getLedgeGrid(built), readWorld(built.room, built.width));
}

/** Whether a measured ledge room is the puzzle the brief asks for */
export function isLedgePuzzle(measure: LedgeMeasure): boolean {
  return (
    measure.open &&
    measure.length >= measure.straight + LENGTH_EXTRA &&
    measure.tempting >= 1 &&
    measure.loop >= LOOP_MIN &&
    measure.dropsAfterLoop &&
    measure.forced
  );
}

/** How much of the brief a room meets: up to 1 each for a way long enough, a tempting drop, a loop and a drop after it */
function scoreLedgePuzzle(measure: LedgeMeasure): number {
  return (
    Math.min((measure.length - measure.straight) / LENGTH_EXTRA, 1) +
    Math.min(measure.shortfall / SHORT_COST, 1) +
    Math.min(measure.loop / LOOP_MIN, 1) +
    (measure.dropsAfterLoop ? 1 : 0) +
    (measure.forced ? 1 : 0)
  );
}

/**
 * A change to a layout: a band of rock or a segment of lip set down,
 * or one of them taken away. Null when the change is not allowed
 */
function reshapeLedges(rng: AleaRNG, world: LedgeWorld, layout: Layout): Layout | null {
  const { room } = world;
  const bands = [...layout.bands];
  const segments = [...layout.segments];
  const roll = rollBelow(rng, 11);

  // A nudge: one part moved a cell or made a cell longer or shorter
  if (roll >= 8 && bands.length + segments.length > 0) {
    const at = rollBelow(rng, bands.length + segments.length);
    const dx = rollBelow(rng, 3) - 1;
    const dy = rollBelow(rng, 3) - 1;
    const grow = rollBelow(rng, 3) - 1;

    if (at < bands.length) {
      const band = bands[at];
      const along = band.w > band.h;

      bands[at] = {
        x: band.x + dx,
        y: band.y + dy,
        w: band.w + (along ? grow : 0),
        h: band.h + (along ? 0 : grow),
      };
      if (
        bands[at].x < 0 ||
        bands[at].y < 0 ||
        bands[at].x + bands[at].w > room.w ||
        bands[at].y + bands[at].h > room.h ||
        bands[at].w < 2 ||
        bands[at].h < 2
      ) {
        return null;
      }
    } else {
      const segment = segments[at - bands.length];
      const first = segment.cells[0];
      const cells: number[] = [];

      for (let step = 0; step < segment.cells.length + grow; step++) {
        const cx = (first % room.w) + dx + (segment.facing % 2 === 0 ? step : 0);
        const cy = Math.floor(first / room.w) + dy + (segment.facing % 2 === 0 ? 0 : step);

        if (cx < 0 || cy < 0 || cx >= room.w || cy >= room.h) {
          return null;
        }
        cells.push(cy * room.w + cx);
      }
      if (cells.length < 2) {
        return null;
      }
      segments[at - bands.length] = { facing: segment.facing, cells };
    }
    return isLayoutFair(world, { bands, segments }) ? { bands, segments } : null;
  }
  if (roll === 0 && bands.length + segments.length > 0) {
    const at = rollBelow(rng, bands.length + segments.length);

    if (at < bands.length) {
      bands.splice(at, 1);
    } else {
      segments.splice(at - bands.length, 1);
    }
    return isLayoutFair(world, { bands, segments }) ? { bands, segments } : null;
  }
  if (roll <= 2) {
    // A band of rock two cells thick, laid from a rim along its length
    if (bands.length >= MAX_BANDS) {
      return null;
    }

    const along = rollBelow(rng, 2) === 0;
    const length = 3 + rollBelow(rng, (along ? room.w : room.h) - 4);
    const near = rollBelow(rng, 2) === 0;

    if (along) {
      bands.push({
        x: near ? 0 : room.w - length,
        y: rollBelow(rng, room.h - 1),
        w: length,
        h: 2,
      });
    } else {
      bands.push({
        x: rollBelow(rng, room.w - 1),
        y: near ? 0 : room.h - length,
        w: 2,
        h: length,
      });
    }
  } else {
    if (segments.length >= MAX_SEGMENTS) {
      return null;
    }

    // A facing: the way down more often than either side, never back and never north,
    // so a room whose exit lies north is built from east and west lips alone
    const facing = pickFacing(rng, world.down);
    // The segment lies across the way it faces
    const along: Direction = facing % 2 === 0 ? 1 : 2;
    const length = 2 + rollBelow(rng, 5);
    const x = rollBelow(rng, room.w);
    const y = rollBelow(rng, room.h);
    const cells: number[] = [];

    for (let at = 0; at < length; at++) {
      const cx = x + STEP_X[along] * at;
      const cy = y + STEP_Y[along] * at;

      if (cx >= room.w || cy >= room.h) {
        break;
      }
      cells.push(cy * room.w + cx);
    }
    if (cells.length < 2) {
      return null;
    }
    segments.push({ facing, cells });
  }
  return isLayoutFair(world, { bands, segments }) ? { bands, segments } : null;
}

/** The facings a room's lips may take, the way down listed twice so it is drawn more often */
function listFacings(down: Direction): Direction[] {
  const facings: Direction[] = [];

  for (const facing of [down, down, turnDirection(down, 1), turnDirection(down, 3)]) {
    if (facing !== 0) {
      facings.push(facing);
    }
  }
  return facings.length === 0 ? [1, 3] : facings;
}

function pickFacing(rng: AleaRNG, down: Direction): Direction {
  const facings = listFacings(down);

  return facings[rollBelow(rng, facings.length)];
}

/**
 * Whether a layout is fair: no rock or lip on a doorway or the cells
 * round one, every lip with open ground to stand on and to land on, and
 * no two lips on one cell
 */
function isLayoutFair(world: LedgeWorld, layout: Layout): boolean {
  const { room } = world;
  const rock = flattenBands(room, layout.bands);
  const taken = new Uint8Array(room.w * room.h);

  // Every band is joined to the rock round the room, so none is an island the wall mend must widen
  for (const band of layout.bands) {
    if (band.x > 0 && band.y > 0 && band.x + band.w < room.w && band.y + band.h < room.h) {
      return false;
    }
  }

  for (const segment of layout.segments) {
    for (const cell of segment.cells) {
      taken[cell]++;
    }
  }
  for (let at = 0; at < rock.length; at++) {
    if (rock[at] === 1 && (world.guard.has(at) || taken[at] > 0)) {
      return false;
    }
  }
  for (const segment of layout.segments) {
    for (const cell of segment.cells) {
      const x = cell % room.w;
      const y = Math.floor(cell / room.w);

      if (world.guard.has(cell) || taken[cell] > 1) {
        return false;
      }
      for (const sign of [-1, 1]) {
        const nx = x + sign * STEP_X[segment.facing];
        const ny = y + sign * STEP_Y[segment.facing];

        if (nx < 0 || ny < 0 || nx >= room.w || ny >= room.h) {
          return false;
        }
        if (rock[ny * room.w + nx] === 1 || taken[ny * room.w + nx] > 0) {
          return false;
        }
      }
    }
  }
  return true;
}

/** A layout laid into the floor: rock and the lip cells are tiles, the rest open floor */
function layLedgeRoom(
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  layout: Layout,
): BuiltRoom {
  clearRoom(room, tiles, width);

  const lips = flattenSegments(room, layout.segments);
  const rock = flattenBands(room, layout.bands);

  for (let index = 0; index < lips.length; index++) {
    if (rock[index] === 1) {
      tiles[getRoomCell(room, width, index)] = FloorTile.Wall;
    } else if (lips[index] >= 0) {
      tiles[getRoomCell(room, width, index)] = FloorTile.Ledge;
    }
  }
  return {
    theme: PuzzleTheme.Ledges,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: { lips } satisfies LedgeRoom,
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
