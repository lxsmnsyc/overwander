import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import { clearRoom, getRoomCell, hasKeys, rollBelow, stepInRoom } from '../grid-search';
import { canCoverBetween, drawDensePath, drawMaskedPath, getDenseStraight } from '../puzzle-tree';
import {
  type BuiltRoom,
  type PuzzleRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleStep,
  PuzzleTheme,
  searchRoom,
} from './index';

/**
 * Thin ice, after Sootopolis Gym (the theme keeps its id, `Cracked`). Every
 * open cell of the room but the exit doorway is thin ice: it holds the
 * walker once and cracks as they step off it, and a step onto a cracked
 * tile drops them to the floor below. The exit doorway stays shut until
 * every tile has cracked.
 *
 * A room is a list. A dense path is drawn through the cells of a rectangle
 * of the room, from the entry (the head) to the exit (the tail), each cell
 * once, and every cell off the path is rock. The path packs its cells side
 * by side and turns often, so the open cells touch along many edges and the
 * walker can step across to a cell further down the list. Such a turn is a
 * wrong one when it strands a tile: the cells left behind can then no longer
 * be walked in one go. A path with too few such turns, or one that runs in a
 * long straight line, is drawn again.
 *
 * Falling is a state of the room, not a move: `step` marks the walker
 * fallen and goes no further, and whoever walks the room reads that with
 * `hasFallen` and asks the run to drop a floor. A fall is also the way out
 * of a stranded state: every state after the first move has a cracked tile
 * beside it (the one the walker came from), so a state is never shut in
 * without one.
 */

/** The walker's own state in a thin ice room, kept on `PuzzleState.extra` */
export interface CrackedState {
  /** Tiles the walker has stepped off, as floor cells, sorted */
  broken: number[];
  /** Whether the walker stepped onto a broken tile and fell */
  fell: boolean;
}

/** What a built room keeps on `BuiltRoom.extra` */
export interface ThinIce {
  /** The drawn list as floor cells, the entry first and the exit last */
  path: number[];
  /** How many tiles must crack before the exit opens */
  total: number;
}

/** Room size in cells. The walker's states grow with the room, so it stays about 10 across */
const SIZE = [9, 13, 9, 13] as const;

/** Paths drawn for one rectangle before another is tried */
const PATH_TRIES = 12;

/** Wrong turns a drawn list must hold */
const STRANDS_MIN = 3;

/** How much longer a straight run may be on a shallow floor */
const SHALLOW_SLACK = 1;

/** Floors above this depth get the slack */
const SHALLOW_DEPTH = 4;

/** The share of a patch laid as rock before its path is drawn, from and to */
const ROCK_MIN = 0.1;
const ROCK_MAX = 0.3;

/** Blocks of rock tried to reach the share, and masks drawn for a patch before it is left whole */
const ROCK_TRIES = 80;
const ROCK_PATH_TRIES = 24;

/** Most cells a room may cut away to fit a path between its doorways */
const CUTS_MAX = 2;

export default function createCrackedPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Cracked,
    build: buildCrackedRoom,
    solve: solveCrackedRoom,
    band: getCrackedBand,
    step: stepCrackedRoom,
    tiles: [FloorTile.Cracked],
    size: SIZE,
  };
}

/**
 * The moves of a solution, one onto each cell of the list but the entry,
 * whatever the depth: from the smallest room with its rows cut to the largest
 */
function getCrackedBand(): [number, number] {
  const [minW, maxW, minH, maxH] = SIZE;
  const least = Math.min((minW - 2) * minH, minW * (minH - 2), (minW - 1) * (minH - 1));

  // Up to a third of the cells may be rock, a block more or less
  return [Math.floor(least * 0.6) - 1, maxW * maxH - 1];
}

function isCrackedState(value: unknown): value is CrackedState {
  return (
    typeof value === 'object' &&
    value != null &&
    'broken' in value &&
    Array.isArray(value.broken) &&
    'fell' in value &&
    typeof value.fell === 'boolean'
  );
}

/** What a walker's state holds: the tiles broken and whether they fell; a state not yet stepped holds none */
export function readCrackedState(state: PuzzleState | null): CrackedState {
  if (state != null && isCrackedState(state.extra)) {
    return state.extra;
  }
  return { broken: [], fell: false };
}

/** Whether the walker fell through a broken tile, and the run is to drop a floor */
export function hasFallen(state: PuzzleState): boolean {
  return readCrackedState(state).fell;
}

/** The list a room was drawn from, or null for a room laid by hand */
export function readThinIce(built: BuiltRoom): ThinIce | null {
  const { extra } = built;

  if (
    hasKeys(extra, ['path', 'total']) &&
    Array.isArray(extra.path) &&
    typeof extra.total === 'number'
  ) {
    const path: number[] = [];

    for (const cell of extra.path) {
      if (typeof cell === 'number') {
        path.push(cell);
      }
    }
    return { path, total: extra.total };
  }
  return null;
}

/** How many thin ice tiles the room holds: all must crack before the exit opens */
export function countThinIce(built: BuiltRoom): number {
  const kept = readThinIce(built);

  if (kept != null) {
    return kept.total;
  }

  const { room, tiles, width } = built;
  let total = 0;

  for (let index = 0; index < room.w * room.h; index++) {
    total += isTile(tiles, getRoomCell(room, width, index), FloorTile.Cracked) ? 1 : 0;
  }
  return total;
}

/**
 * Whether the exit doorway is open once `broken` tiles have cracked: every thin ice tile has.
 * Counting is enough because every broken cell is a path tile: the walker breaks a tile only by
 * stepping off it, and only thin ice tiles break, each once.
 */
export function isExitOpen(built: BuiltRoom, broken: readonly number[]): boolean {
  return broken.length >= countThinIce(built);
}

function stepCrackedRoom(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep {
  const { room, tiles, width } = built;
  const held = readCrackedState(state);
  const to = stepInRoom(room, width, state.player, direction);

  // A fallen walker goes no further, and rock and the rim stop a move
  if (held.fell || to < 0 || isTile(tiles, to, FloorTile.Wall)) {
    return { state, changed: [] };
  }

  const changed: number[] = [];
  const broken = [...held.broken];

  // Stepping off a thin ice tile breaks it
  if (isTile(tiles, state.player, FloorTile.Cracked) && !broken.includes(state.player)) {
    broken.push(state.player);
    broken.sort(compareCells);
    changed.push(state.player);
  }

  // The exit stays shut until every tile has cracked, the one just left included
  if (to === room.exit) {
    if (!isExitOpen(built, broken)) {
      return { state, changed: [] };
    }
    if (broken.length > held.broken.length) {
      changed.push(to);
    }
  }

  // Stepping onto a broken tile drops the walker
  const fell = broken.includes(to);

  if (fell) {
    changed.push(to);
  }
  return { state: { player: to, extra: { broken, fell } satisfies CrackedState }, changed };
}

function compareCells(one: number, two: number): number {
  return one - two;
}

/** The direction of one step from a cell to the cell beside it */
function readStep(from: number, to: number, width: number): Direction | null {
  switch (to - from) {
    case -width:
      return 0;
    case 1:
      return 1;
    case width:
      return 2;
    case -1:
      return 3;
    default:
      return null;
  }
}

/**
 * The moves along the drawn list, or for a room laid by hand a search over
 * the walker's cell and its broken tiles, which gives up past a cap
 */
function solveCrackedRoom(built: BuiltRoom): Direction[] | null {
  const kept = readThinIce(built);
  const { room, width } = built;

  if (kept != null && kept.path[0] === room.entry && kept.path.at(-1) === room.exit) {
    const moves: Direction[] = [];

    for (let at = 1; at < kept.path.length; at++) {
      const move = readStep(kept.path[at - 1], kept.path[at], width);

      if (move == null) {
        return null;
      }
      moves.push(move);
    }
    return moves;
  }
  return searchRoom(built, stepCrackedRoom, readCrackedKey, 60_000);
}

function readCrackedKey(state: PuzzleState): string {
  const held = readCrackedState(state);

  return `${state.player}|${held.fell ? 'f' : ''}${held.broken.join(',')}`;
}

/** The cells beside a floor cell, ones that wrap past a row's end left out */
function listBeside(cell: number, width: number): number[] {
  const beside = [cell - width, cell + width];

  if (cell % width > 0) {
    beside.push(cell - 1);
  }
  if (cell % width < width - 1) {
    beside.push(cell + 1);
  }
  return beside;
}

/**
 * The turns off the list that strand a tile, as `[from, to]` places along
 * it: the walker has crossed the list up to the cell at `from`, steps to the
 * cell at `to` further down it (not the exit, which is shut), and the cells
 * left can no longer be walked in one go. Stops once `limit` are found.
 *
 * Stranded is proved, never searched for, by what the cells left must look
 * like to be walked once, ending on the exit: they join in one piece, and a
 * cell with one neighbour left (the exit aside) is where the walk begins,
 * which is beside the walker and is one cell only. A turn that no proof
 * catches is not counted, so a count is a floor.
 */
export function findStrandingTurns(
  path: readonly number[],
  width: number,
  limit = Infinity,
): [from: number, to: number][] {
  const places = new Map<number, number>();

  for (const [at, cell] of path.entries()) {
    places.set(cell, at);
  }

  const turns: [number, number][] = [];
  const exit = path.length - 1;

  for (let from = 0; from < path.length - 2; from++) {
    for (const cell of listBeside(path[from], width)) {
      const to = places.get(cell);

      if (to != null && to > from + 1 && to < exit && isStranded(path, places, width, from, to)) {
        turns.push([from, to]);
        if (turns.length >= limit) {
          return turns;
        }
      }
    }
  }
  return turns;
}

/** Whether the cells left after a walker crossed the list up to `from` and turned to `to` cannot be walked once, ending on the exit */
function isStranded(
  path: readonly number[],
  places: ReadonlyMap<number, number>,
  width: number,
  from: number,
  to: number,
): boolean {
  const exit = path.length - 1;
  // Which places along the list are left, and the left ones each has beside it
  const left = new Uint8Array(path.length);
  const near: number[][] = [];
  let first = -1;
  let count = 0;

  for (let at = from + 1; at < path.length; at++) {
    left[at] = at === to ? 0 : 1;
  }
  for (let at = 0; at < path.length; at++) {
    near.push([]);
    if (left[at] === 0) {
      continue;
    }
    first = first < 0 ? at : first;
    count++;
    for (const cell of listBeside(path[at], width)) {
      const other = places.get(cell);

      if (other != null && left[other] === 1) {
        near[at].push(other);
      }
    }
  }

  // The cells left must join in one piece
  const seen = new Set<number>([first]);
  const queue = [first];

  for (let head = 0; head < queue.length; head++) {
    for (const other of near[queue[head]]) {
      if (!seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    }
  }
  if (seen.size < count) {
    return true;
  }

  // A cell with one neighbour left, the exit aside, is where the walk begins: beside the walker, and only one
  const walker = new Set(listBeside(path[to], width));
  let dead = 0;

  for (let at = 0; at < path.length; at++) {
    if (left[at] === 0 || at === exit || near[at].length > 1) {
      continue;
    }
    dead++;
    if (count > 1 && (!walker.has(path[at]) || dead > 1)) {
      return true;
    }
  }
  return false;
}

/** A rectangle of a room, in room cells */
interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether a patch holds a room cell */
function isInPatch(patch: Patch, spot: { x: number; y: number }): boolean {
  return (
    spot.x >= patch.x &&
    spot.y >= patch.y &&
    spot.x < patch.x + patch.w &&
    spot.y < patch.y + patch.h
  );
}

/** A room cell's place counted inside a patch, row by row */
function readPatchIndex(patch: Patch, spot: { x: number; y: number }): number {
  return (spot.y - patch.y) * patch.w + spot.x - patch.x;
}

/** A floor cell as a place in its room */
function readRoomSpot(room: PuzzleRoom, width: number, cell: number): { x: number; y: number } {
  return { x: (cell % width) - room.x, y: Math.floor(cell / width) - room.y };
}

/**
 * The rectangles of a room that hold both doorways and that a path can
 * cover from one to the other, grouped by how many rows and columns they
 * cut away: the whole room first, then one cut, then two. The cut cells
 * become rock, which the rock round the room pairs
 */
function listPatches(room: PuzzleRoom, width: number): Patch[][] {
  const entry = readRoomSpot(room, width, room.entry);
  const exit = readRoomSpot(room, width, room.exit);
  const groups: Patch[][] = [];

  for (let cuts = 0; cuts <= CUTS_MAX; cuts++) {
    groups.push([]);
  }
  for (let top = 0; top <= CUTS_MAX; top++) {
    for (let bottom = 0; top + bottom <= CUTS_MAX; bottom++) {
      for (let left = 0; top + bottom + left <= CUTS_MAX; left++) {
        for (let right = 0; top + bottom + left + right <= CUTS_MAX; right++) {
          const patch = { x: left, y: top, w: room.w - left - right, h: room.h - top - bottom };

          if (
            isInPatch(patch, entry) &&
            isInPatch(patch, exit) &&
            canCoverBetween(
              patch.w,
              patch.h,
              readPatchIndex(patch, entry),
              readPatchIndex(patch, exit),
            )
          ) {
            groups[top + bottom + left + right].push(patch);
          }
        }
      }
    }
  }
  return groups;
}

/**
 * The cells of a patch a path may cover: all of them, less 2x2 blocks of
 * rock laid at random until `share` of the patch is rock, never on a
 * doorway. Blocks may touch or overlap, so the rock comes out as pillars,
 * notches and ragged edges. Rock in 2x2 blocks keeps the floor's
 * paired-wall rule
 */
function drawOpenCells(
  rng: AleaRNG,
  patch: Patch,
  keep: readonly number[],
  share: number,
): Uint8Array {
  const open = new Uint8Array(patch.w * patch.h).fill(1);
  const target = Math.floor(patch.w * patch.h * share);
  let rock = 0;

  for (let tries = 0; tries < ROCK_TRIES && rock < target; tries++) {
    const x = rollBelow(rng, patch.w - 1);
    const y = rollBelow(rng, patch.h - 1);
    const block = [
      y * patch.w + x,
      y * patch.w + x + 1,
      (y + 1) * patch.w + x,
      (y + 1) * patch.w + x + 1,
    ];

    if (holdsAny(keep, block)) {
      continue;
    }
    for (const cell of block) {
      rock += open[cell];
      open[cell] = 0;
    }
  }
  return open;
}

/** Whether any of `cells` is one of `keep` */
function holdsAny(keep: readonly number[], cells: readonly number[]): boolean {
  for (const cell of cells) {
    if (keep.includes(cell)) {
      return true;
    }
  }
  return false;
}

/**
 * A path through a patch as floor cells, or null when none was drawn.
 * With a `share` of rock the path covers only the cells left open
 */
function drawPatchPath(
  rng: AleaRNG,
  room: PuzzleRoom,
  width: number,
  patch: Patch,
  straight: number,
  share: number,
): number[] | null {
  const start = readPatchIndex(patch, readRoomSpot(room, width, room.entry));
  const end = readPatchIndex(patch, readRoomSpot(room, width, room.exit));
  const drawn =
    share > 0
      ? drawMaskedPath(
          rng,
          patch.w,
          patch.h,
          drawOpenCells(rng, patch, [start, end], share),
          start,
          end,
          {
            straight,
          },
        )
      : drawDensePath(rng, patch.w, patch.h, start, end, { straight });

  if (drawn == null) {
    return null;
  }

  const cells: number[] = [];

  for (const local of drawn) {
    const x = room.x + patch.x + (local % patch.w);
    const y = room.y + patch.y + Math.floor(local / patch.w);

    cells.push(y * width + x);
  }
  return cells;
}

/** The share of a patch to lay as rock so the room as a whole, cut cells counted, is 10 to 30% rock */
function drawRockShare(rng: AleaRNG, room: PuzzleRoom, patch: Patch): number {
  const cells = patch.w * patch.h;
  const whole = room.w * room.h;
  const target = whole * (ROCK_MIN + rng.random() * (ROCK_MAX - ROCK_MIN));

  // A little rock is always laid, so the path is drawn over a mask
  return Math.max(0.01, (target - (whole - cells)) / cells);
}

/**
 * The list of a room: a dense path with at least `STRANDS_MIN` turns that
 * strand a tile. The first pass leaves 10 to 30% of the room as rock, laid
 * as 2x2 blocks before the path is drawn round them; the second covers the
 * whole patch; the third also allows long straight runs. Each runs through
 * the whole room if a path can run in it and through the fewest cut cells
 * otherwise. When no path holds enough turns the best one drawn is kept,
 * and when none could be drawn at all, the way across.
 */
function drawThinList(rng: AleaRNG, room: PuzzleRoom, depth: number, width: number): number[] {
  const slack = depth < SHALLOW_DEPTH ? SHALLOW_SLACK : 0;

  for (const pass of [0, 1, 2]) {
    const best: { path: number[] | null; turns: number } = { path: null, turns: -1 };

    for (const group of listPatches(room, width)) {
      // A shuffled walk through the group, so the cut is not always the same
      for (let at = group.length - 1; at > 0; at--) {
        const other = rollBelow(rng, at + 1);

        [group[at], group[other]] = [group[other], group[at]];
      }
      for (const patch of group) {
        const dense = getDenseStraight(patch.w, patch.h) + slack;
        const straight = pass === 2 ? patch.w * patch.h : dense;

        for (let tries = 0; tries < (pass === 0 ? ROCK_PATH_TRIES : PATH_TRIES); tries++) {
          const share = pass === 0 ? drawRockShare(rng, room, patch) : 0;
          const path = drawPatchPath(rng, room, width, patch, straight, share);

          if (path == null) {
            continue;
          }

          const turns = findStrandingTurns(path, width, STRANDS_MIN).length;

          if (turns >= STRANDS_MIN) {
            return path;
          }
          if (turns > best.turns) {
            best.path = path;
            best.turns = turns;
          }
        }
      }
      if (best.path != null) {
        return best.path;
      }
    }
  }
  return drawFallbackList(room, width);
}

/** The way across along the room's rows and columns, for a room no dense path could be drawn in */
function drawFallbackList(room: PuzzleRoom, width: number): number[] {
  const path = [room.entry];
  let cell = room.entry;

  while (cell !== room.exit) {
    const across = Math.sign((room.exit % width) - (cell % width));
    const down = Math.sign(Math.floor(room.exit / width) - Math.floor(cell / width));

    cell += across === 0 ? down * width : across;
    path.push(cell);
  }
  return path;
}

function buildCrackedRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const path = drawThinList(rng, room, depth, width);
  const onPath = new Set(path);

  // The list is thin ice but for the exit doorway, and every other cell is rock
  clearRoom(room, tiles, width);
  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (!onPath.has(cell)) {
      tiles[cell] = FloorTile.Wall;
    } else if (cell !== room.exit) {
      tiles[cell] = FloorTile.Cracked;
    }
  }
  return {
    theme: PuzzleTheme.Cracked,
    room,
    tiles,
    width,
    start: {
      player: room.entry,
      extra: { broken: [], fell: false } satisfies CrackedState,
    },
    doors: [],
    extra: { path, total: path.length - 1 } satisfies ThinIce,
  };
}
