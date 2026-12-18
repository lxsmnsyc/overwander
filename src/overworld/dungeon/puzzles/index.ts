import type AleaRNG from '../../../core/alea';
import {
  type Direction,
  type FloorTile,
  PUZZLE_ROOM,
  getFloorShape,
} from '../../../data/overworld/dungeon-floors';
import type { FloorDoor, Rect } from '../floor';
import type { RoomSize } from '../layout';

export const enum PuzzleTheme {
  Plain = 0,
  Ice = 1,
  Boulders = 2,
  // 3 was Gates, rotating gates, dropped
  Pads = 4,
  Conveyors = 5,
  Barriers = 6,
  Cracked = 7,
  Dark = 8,
  Ledges = 9,
  Stones = 10,
  Clues = 11,
  Currents = 12,
} // append-only

/** Where the walker stands and the theme's own state, serialisable. */
export interface PuzzleState {
  player: number;
  extra: unknown;
}

/** A puzzle room's rectangle and the cells inside it at its two doorways, as floor cells. */
export interface PuzzleRoom extends Rect {
  entry: number;
  exit: number;
}

/** A puzzle room after its theme filled it. `tiles` is the whole floor's grid. */
export interface BuiltRoom {
  theme: PuzzleTheme;
  room: PuzzleRoom;
  tiles: Uint8Array;
  width: number;
  start: PuzzleState;
  doors: FloorDoor[];
  extra: unknown;
}

/** Where one move ends, and the cells whose look changed on the way. */
export interface PuzzleStep {
  state: PuzzleState;
  changed: number[];
}

export interface PuzzleRoomSpec {
  theme: PuzzleTheme;
  /** Fills a room's rectangle of the floor with tiles and returns the doors it adds. */
  build(rng: AleaRNG, room: PuzzleRoom, depth: number, tiles: Uint8Array, width: number): BuiltRoom;
  /** The fewest moves from the doorway to the exit door, or null when unsolvable. Its length is the difficulty. */
  solve(built: BuiltRoom): Direction[] | null;
  /** The target band for a floor depth, in solution length. */
  band(depth: number): [min: number, max: number];
  /** One step of the walker, pure: where a move from `state` ends and what changed. */
  step(built: BuiltRoom, state: PuzzleState, direction: Direction): PuzzleStep;
  /** Tiles this theme draws in code, for the board's registry. */
  tiles: FloorTile[];
  /**
   * The theme's room size in cells, [min width, max width, min height, max height].
   * Left out, `PUZZLE_ROOM`. A theme with its own size gets one puzzle room per floor,
   * on the main path, in a leaf the layout keeps whole for it.
   */
  size?: RoomSize;
  /**
   * The floor cells where the room holds a pickup, which the floor makes into stashes the
   * walker opens by facing them, as a stash in a dead end is
   */
  stashes?(built: BuiltRoom): number[];
  /**
   * Present on a floor-level theme: the floor is laid out as the theme's wing, sealed
   * rooms joined only by its moves, in place of rooms joined by corridors. `solve`,
   * `step` and `band` then work on the built wing.
   */
  wing?: PuzzleWingSpec;
}

/** What a room of a wing holds: its theme leaves the room's `keep` cells as plain floor. */
export type WingRole = 'entry' | 'exit' | 'puzzle' | 'stash' | 'fight';

/** A sealed room of a wing, as floor cells. */
export interface WingRoom extends Rect {
  /** The room's id in `Floor.rooms`. */
  id: number;
  role: WingRole;
  /** Cells the theme leaves as plain floor, and the walker must reach: the entry, the stairs, a stash, a foe. */
  keep: number[];
}

/**
 * The floor as a floor-level theme receives it: rooms with rock between them and no corridors.
 * The rectangle is the whole floor; `entry` is the floor's entry, `exit` the stairs, or where
 * the boss stands on the last floor.
 */
export interface PuzzleWing extends PuzzleRoom {
  rooms: WingRoom[];
}

export interface PuzzleWingSpec {
  /** How many `puzzle` rooms the theme wants beyond the entry, the exit and the dead ends, at a depth. */
  rooms(depth: number): number;
  /**
   * How many dead ends (stash and fight rooms together) the theme wants at a depth. The floor adds
   * stash rooms to the room fights until it has that many, trainer ends or not. Left out, the
   * floor's own count.
   */
  deadEnds?(depth: number): number;
  /**
   * Fills the wing's rooms and joins them with the theme's moves, so the walk from `entry` reaches
   * `exit` and every `keep` cell only through them. The built room's `room` is the wing.
   */
  build(rng: AleaRNG, wing: PuzzleWing, depth: number, tiles: Uint8Array, width: number): BuiltRoom;
}

/** A theme's room size, its own or `PUZZLE_ROOM`. */
export function getPuzzleSize(spec: PuzzleRoomSpec): RoomSize {
  return spec.size ?? PUZZLE_ROOM;
}

/** Whether a built room is a floor-level theme's wing. */
export function isWing(room: PuzzleRoom): room is PuzzleWing {
  return 'rooms' in room;
}

/**
 * Each `puzzles/*.ts` file default-exports a function that returns its spec. The registry calls
 * them on first use rather than at import, because a theme file imports this one.
 */
const THEMES = import.meta.glob<{ default: () => PuzzleRoomSpec }>(['./*.ts', '!./index.ts'], {
  eager: true,
});

const PUZZLES = new Map<PuzzleTheme, PuzzleRoomSpec>();
let loaded = false;

function loadThemes(): void {
  if (loaded) {
    return;
  }
  loaded = true;
  for (const theme of Object.values(THEMES)) {
    const spec = theme.default();
    assertPuzzleSize(spec);
    PUZZLES.set(spec.theme, spec);
  }
}

/**
 * Throws when a theme's size cannot fit the first floor: its largest room,
 * in whole blocks with a block of rock each side, must fit the floor's
 * blocks, so 56 by 44 cells at most. A floor that cannot hold a theme's
 * rooms falls back to the maze, so this says so at once instead.
 */
function assertPuzzleSize(spec: PuzzleRoomSpec): void {
  if (!spec.size) {
    return;
  }
  const [minW, maxW, minH, maxH] = spec.size;
  const [blockWidth, blockHeight] = getFloorShape(0).blocks;
  const fits = Math.ceil(maxW / 2) + 2 <= blockWidth && Math.ceil(maxH / 2) + 2 <= blockHeight;
  if (minW > maxW || minH > maxH || minW < 1 || minH < 1 || !fits) {
    throw new Error(`Puzzle theme ${spec.theme} has a size the floor cannot hold`);
  }
}

export function registerPuzzle(spec: PuzzleRoomSpec): void {
  loadThemes();
  assertPuzzleSize(spec);
  PUZZLES.set(spec.theme, spec);
}

export function getPuzzle(theme: PuzzleTheme): PuzzleRoomSpec {
  loadThemes();
  const spec = PUZZLES.get(theme);
  if (!spec) {
    throw new Error(`No puzzle theme ${theme} is registered`);
  }
  return spec;
}

export function hasPuzzle(theme: PuzzleTheme): boolean {
  loadThemes();
  return PUZZLES.has(theme);
}

/** Every registered theme, Plain included, lowest first */
export function getPuzzleThemes(): PuzzleTheme[] {
  loadThemes();
  return [...PUZZLES.keys()].sort((one, two) => one - two);
}

/**
 * A breadth-first search over every state a room can be in, from its start to its exit,
 * through the theme's own `step`. `key` names a state; a search past `cap` states gives up.
 */
export function searchRoom(
  built: BuiltRoom,
  step: PuzzleRoomSpec['step'],
  key: (state: PuzzleState) => string,
  cap = 200_000,
): Direction[] | null {
  interface Visit {
    state: PuzzleState;
    from: Visit | null;
    move: Direction;
  }
  const exit = built.room.exit;
  const first: Visit = { state: built.start, from: null, move: 0 };
  const seen = new Set<string>([key(built.start)]);
  let frontier: Visit[] = [first];

  while (frontier.length > 0) {
    // Each layer is one move further from the start, so the first visit at the exit is a shortest one
    const next: Visit[] = [];
    for (const visit of frontier) {
      if (visit.state.player === exit) {
        const moves: Direction[] = [];
        for (let at = visit; at.from; at = at.from) {
          moves.push(at.move);
        }
        return moves.reverse();
      }
      for (const move of [0, 1, 2, 3] as const) {
        const { state } = step(built, visit.state, move);
        const name = key(state);
        if (seen.has(name)) {
          continue;
        }
        seen.add(name);
        if (seen.size > cap) {
          return null;
        }
        next.push({ state, from: visit, move });
      }
    }
    frontier = next;
  }
  return null;
}
