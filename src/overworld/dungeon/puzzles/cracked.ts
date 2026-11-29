import type AleaRNG from '../../../core/alea';
import { type Direction, FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import {
  clearRoom,
  expandSteps,
  findDoorwayGuard,
  getRoomCell,
  getRoomIndex,
  readDirections,
  restoreRoom,
  rollBelow,
  saveRoom,
  scatterRock,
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
} from './index';

/**
 * Cracked floor, after the Sky Pillar. Nearly every open cell of the room
 * is cracked floor: a tile holds the walker once, breaks as they step off
 * it, and a second step onto it drops them to the floor below. Only the
 * two doorways and a couple of single cells are sound, with 2x2 rock
 * between, so a wrong turn into a pocket or a loop cannot be walked back.
 *
 * A layout is kept when the exit is reachable from the entry without
 * falling, when it holds a trap (a state the walker can reach without
 * falling, from which the exit can no longer be reached without falling)
 * and when its shortest way is in the depth's band. The trap is looked
 * for by a search over the walker's cell and the set of broken tiles,
 * which stops at a cap of states: a layout that shows no trap by then is
 * drawn again.
 *
 * Falling is a state of the room, not a move: `step` marks the walker
 * fallen and goes no further, and whoever walks the room reads that with
 * `hasFallen` and asks the run to drop a floor. The solver is a plain
 * shortest walk over cells, since a shortest way never steps on a cell
 * twice, so the cells it crosses are exactly the tiles it breaks.
 */

/** The walker's own state in a cracked room, kept on `PuzzleState.extra` */
export interface CrackedState {
  /** Cracked tiles the walker has stepped off, as floor cells, sorted */
  broken: number[];
  /** Whether the walker stepped onto a broken tile and fell */
  fell: boolean;
}

/** How many layouts are drawn before the easiest one so far is kept */
const ROOM_TRIES = 80;

/** How many states of the trap search are walked before the layout is drawn again */
const TRAP_CAP = 3000;

/** How many steps from the entry a state is at least, to count as a trap */
const TRAP_STEPS = 3;

/** Most single sound cells a room holds besides its doorways */
const ISLANDS_MAX = 2;

export default function createCrackedPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Cracked,
    build: buildCrackedRoom,
    solve: solveCrackedRoom,
    band: getCrackedBand,
    step: stepCrackedRoom,
    tiles: [FloorTile.Cracked],
  };
}

/** The shortest solution a room may have at a depth: more rock lengthens the way across */
function getCrackedBand(depth: number): [number, number] {
  return [6 + (depth >> 2), 12 + 2 * depth];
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

  // Stepping off a cracked tile breaks it
  if (isTile(tiles, state.player, FloorTile.Cracked) && !broken.includes(state.player)) {
    broken.push(state.player);
    broken.sort((one, two) => one - two);
    changed.push(state.player);
  }

  // Stepping onto a broken tile drops the walker
  const fell = broken.includes(to);

  if (fell) {
    changed.push(to);
  }
  return { state: { player: to, extra: { broken, fell } satisfies CrackedState }, changed };
}

function solveCrackedRoom(built: BuiltRoom): Direction[] | null {
  const { room, tiles, width } = built;
  const entry = getRoomIndex(room, width, built.start.player);
  const exit = getRoomIndex(room, width, room.exit);
  const found = searchGrid({
    start: entry,
    expand: (index) =>
      expandSteps(index, (from, direction) => {
        const to = stepInRoom(room, width, getRoomCell(room, width, from), direction);

        return to < 0 || isTile(tiles, to, FloorTile.Wall) ? from : getRoomIndex(room, width, to);
      }),
    isGoal: (index) => index === exit,
  });

  return found?.length == null ? null : readDirections(found.path);
}

/**
 * Whether the room holds a trap: a state the walker reaches without
 * falling, at least 3 steps from the entry and not on the entry doorway, from which the exit cannot be reached without falling. From a
 * state the exit is reachable exactly when open cells (not rock, not
 * broken) join the walker's cell to it. Answers false when the search
 * passes its cap of states without finding one
 */
export function hasCrackedTrap(built: BuiltRoom): boolean {
  const { room, width } = built;
  const size = room.w * room.h;
  const exit = getRoomIndex(room, width, room.exit);
  const seen = new Set<string>([readCrackedKey(built.start)]);
  const queue: PuzzleState[] = [built.start];
  // Steps from the entry to each queued state, so a state close to it is not counted
  const steps: number[] = [0];

  for (let head = 0; head < queue.length; head++) {
    const state = queue[head];
    const held = readCrackedState(state);

    // A real trap is 3 steps in and off the entry doorway: a step out and back is no mistake
    if (
      steps[head] >= TRAP_STEPS &&
      state.player !== room.entry &&
      !isExitOpen(built, getRoomIndex(room, width, state.player), exit, size, held.broken)
    ) {
      return true;
    }
    for (const direction of [0, 1, 2, 3] as const) {
      const next = stepCrackedRoom(built, state, direction).state;

      if (next.player === state.player || hasFallen(next)) {
        continue;
      }

      const key = readCrackedKey(next);

      if (!seen.has(key)) {
        if (seen.size >= TRAP_CAP) {
          return false;
        }
        seen.add(key);
        queue.push(next);
        steps.push(steps[head] + 1);
      }
    }
  }
  return false;
}

function readCrackedKey(state: PuzzleState): string {
  return `${state.player}|${readCrackedState(state).broken.join(',')}`;
}

/** Whether open cells join a room index to the exit, the broken tiles shut */
function isExitOpen(
  built: BuiltRoom,
  from: number,
  exit: number,
  size: number,
  broken: readonly number[],
): boolean {
  const { room, tiles, width } = built;
  const shut = new Uint8Array(size);

  for (const cell of broken) {
    shut[getRoomIndex(room, width, cell)] = 1;
  }

  const queue = [from];

  shut[from] = 1;
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head];

    if (index === exit) {
      return true;
    }

    const cell = getRoomCell(room, width, index);

    for (const direction of [0, 1, 2, 3] as const) {
      const to = stepInRoom(room, width, cell, direction);
      const next = to < 0 ? -1 : getRoomIndex(room, width, to);

      if (next >= 0 && shut[next] === 0 && !isTile(tiles, to, FloorTile.Wall)) {
        shut[next] = 1;
        queue.push(next);
      }
    }
  }
  return false;
}

function buildCrackedRoom(
  rng: AleaRNG,
  room: PuzzleRoom,
  depth: number,
  tiles: Uint8Array,
  width: number,
): BuiltRoom {
  const [min, max] = getCrackedBand(depth);
  // The nearest layout so far, one with a trap before one without
  let easiest: { built: BuiltRoom; saved: Uint8Array; gap: number; trap: boolean } | null = null;

  for (let tries = 0; tries < ROOM_TRIES; tries++) {
    const built = drawCrackedLayout(rng, room, tiles, width, 3 + depth + rollBelow(rng, 3));
    const length = solveCrackedRoom(built)?.length;

    if (length == null) {
      continue;
    }

    const trap = hasCrackedTrap(built);
    const gap = length < min ? min - length : Math.max(0, length - max);

    if (trap && gap === 0) {
      return built;
    }
    if (
      easiest == null ||
      (trap && !easiest.trap) ||
      (trap === easiest.trap && gap < easiest.gap)
    ) {
      easiest = { built, saved: saveRoom(room, tiles, width), gap, trap };
    }
  }
  // No try gave an exit that can be reached at all (rock shut it in each time): a room with no
  // rock always has the exit reachable without falling, so the contract's solvability holds.
  // Otherwise the layout kept is the nearest one, a trap before none, never an unsolvable one
  if (easiest == null) {
    return drawCrackedLayout(rng, room, tiles, width, 0);
  }
  restoreRoom(room, tiles, width, easiest.saved);
  return easiest.built;
}

/**
 * One layout: 2x2 rock off the doorways, a few single sound cells, and
 * every other open cell cracked
 */
function drawCrackedLayout(
  rng: AleaRNG,
  room: PuzzleRoom,
  tiles: Uint8Array,
  width: number,
  rocks: number,
): BuiltRoom {
  clearRoom(room, tiles, width);
  scatterRock(rng, room, tiles, width, rocks, findDoorwayGuard(room, width));

  const open: number[] = [];

  for (let index = 0; index < room.w * room.h; index++) {
    const cell = getRoomCell(room, width, index);

    if (isTile(tiles, cell, FloorTile.Floor) && cell !== room.entry && cell !== room.exit) {
      open.push(cell);
    }
  }

  // The islands are drawn out of the open cells, and the rest crack
  const islands = new Set<number>();

  for (let count = rollBelow(rng, ISLANDS_MAX + 1); count > 0 && open.length > 0; count--) {
    islands.add(open[rollBelow(rng, open.length)]);
  }
  for (const cell of open) {
    if (!islands.has(cell)) {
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
    extra: null,
  };
}
