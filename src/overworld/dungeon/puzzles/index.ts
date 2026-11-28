import type AleaRNG from '../../../core/alea';
import type { Direction, FloorTile } from '../../../data/overworld/dungeon-floors';
import type { FloorDoor, Rect } from '../floor';

export const enum PuzzleTheme {
  Plain = 0,
  Ice = 1,
  Boulders = 2,
  Gates = 3,
  Pads = 4,
  Conveyors = 5,
  Barriers = 6,
  Cracked = 7,
  Dark = 8,
  Ledges = 9,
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
    PUZZLES.set(spec.theme, spec);
  }
}

export function registerPuzzle(spec: PuzzleRoomSpec): void {
  loadThemes();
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
