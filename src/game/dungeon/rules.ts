import {
  type Direction,
  FloorTile,
  isTile,
  moveCell,
  turnBack,
} from '../../data/overworld/dungeon-floors';
import { readArrival } from '../../overworld/dungeon/grid-search';
import type {
  Floor,
  FloorDoor,
  FloorDoorKind,
  FloorFoe,
  FloorPuzzle,
  FloorStash,
} from '../../overworld/dungeon/floor';
import {
  type PuzzleRoomSpec,
  type PuzzleState,
  PuzzleTheme,
  getPuzzle,
  hasPuzzle,
  isWing,
} from '../../overworld/dungeon/puzzles/index';

/**
 * Walking a dungeon floor, as pure rules: where a step lands, what it
 * opens and who it brings out. The store in `store.ts` holds the
 * answer; nothing here reads the clock or the server
 */

/** The puzzle room the walker stands in, and the state its theme keeps */
export interface InPuzzle {
  /** The room's index in `floor.puzzles` */
  index: number;
  state: PuzzleState;
}

/** Where the walker is on a floor, and what this visit has opened */
export interface FloorWalk {
  floor: Floor;
  cell: number;
  facing: Direction;
  /**
   * The cell the walker last stood on before `cell`: where a following
   * partner walks to. Set by each step that moves them, left alone by a
   * turn in place or a refused step, and the cell behind the entry (or the
   * entry itself where that is rock) on a new floor
   */
  behind: number;
  /** Null outside puzzle rooms */
  puzzle: InPuzzle | null;
  /**
   * The state of each room the walker has left, by room index, kept for
   * this visit to the floor so a room walked back into stands as it was
   * left. A fresh floor walk keeps none, so leaving the floor by the
   * stairs and returning starts every room afresh
   */
  kept: ReadonlyMap<number, PuzzleState>;
  /** Lock ids whose key this visit picked up */
  keys: ReadonlySet<string>;
}

/** What a floor's foes and doors are doing, which the store reads off the server's answers */
export interface FloorOpenings {
  /** Foe ids the server says are beaten */
  beaten: ReadonlySet<string>;
  /** The field-move blocks the party can clear */
  fieldMoves: ReadonlySet<FloorDoorKind>;
}

export interface FloorStep {
  walk: FloorWalk;
  /** Whether the walker stands on another cell */
  moved: boolean;
  /** Cells whose look the step changed, from the puzzle's own step */
  changed: number[];
  /** A horde walked into: the step is held and the horde engages */
  contact: FloorFoe | null;
}

/** Tiles a walker cannot step onto outside a puzzle room */
const SOLID = new Set<number>([
  FloorTile.Wall,
  FloorTile.Pit,
  FloorTile.Hole,
  FloorTile.Boulder,
  FloorTile.Barrier,
  FloorTile.Pillar,
]);

/** Tiles a following partner is not stood on: the solid ones, and gates, doors and blocks */
const NO_STANDING = new Set<number>([...SOLID, FloorTile.Gate, FloorTile.Door, FloorTile.Block]);

/** Tiles a foe cannot see through; a door or block is opaque only while shut */
const OPAQUE = new Set<number>([
  FloorTile.Wall,
  FloorTile.Boulder,
  FloorTile.Barrier,
  FloorTile.Gate,
]);

const NOTHING_OPEN: FloorOpenings = { beaten: new Set(), fieldMoves: new Set() };

const NO_KEYS: ReadonlySet<string> = new Set();

/**
 * A walker standing at the floor's entry, facing up the floor. On a
 * floor-level theme's floor the entry lies inside the wing, so the walk
 * starts inside that puzzle with its theme's starting state
 */
export function createFloorWalk(floor: Floor): FloorWalk {
  const index = findPuzzleAt(floor, floor.entry);
  const puzzle: InPuzzle | null =
    index < 0
      ? null
      : { index, state: { player: floor.entry, extra: floor.puzzles[index].built.start.extra } };

  return {
    floor,
    cell: floor.entry,
    facing: 0,
    behind: findCellBehind(floor, floor.entry, 0),
    puzzle,
    kept: new Map(),
    keys: new Set(),
  };
}

/**
 * The state of the room at `index` as this visit has left it: the walker's
 * own while they stand in it, the one kept when they left, or null for a
 * room never walked (which its theme reads as built)
 */
export function readRoomState(
  walk: Pick<FloorWalk, 'puzzle' | 'kept'>,
  index: number,
): PuzzleState | null {
  if (walk.puzzle?.index === index) {
    return walk.puzzle.state;
  }
  return walk.kept.get(index) ?? null;
}

/** Whether the puzzle at `index` is a floor-level theme's wing, which covers the whole floor */
export function isWingAt(floor: Floor, index: number): boolean {
  // Read by index, never `at`: -1 means no puzzle here, not the last one
  const puzzle = index >= 0 ? floor.puzzles[index] : undefined;

  return puzzle != null && isWing(puzzle.built.room);
}

/**
 * The cell a walker facing `facing` has behind them, for a partner to
 * stand on: their own cell where that one is off the grid, rock, a pit,
 * a boulder, a barrier, a gate, a door or block, in a puzzle room, or
 * taken by a foe, a stash or the stairs. Inside a wing, which covers the
 * whole floor, plain floor behind the walker will do
 */
function findCellBehind(floor: Floor, cell: number, facing: Direction): number {
  const behind = findNextCell(floor, cell, turnBack(facing));

  if (behind < 0) {
    return cell;
  }

  const puzzle = findPuzzleAt(floor, behind);
  const wingFloor = isWingAt(floor, puzzle) && isTile(floor.tiles, behind, FloorTile.Floor);

  if (puzzle >= 0 && !wingFloor) {
    return cell;
  }

  const shut = NO_STANDING.has(floor.tiles[behind]);
  const taken =
    findFoeAt(floor, behind) != null ||
    findStashAt(floor, behind) != null ||
    behind === floor.stairs;

  return shut || taken ? cell : behind;
}

/** The cell one step from `cell`, or -1 off the grid or across a row's end */
export function findNextCell(floor: Floor, cell: number, direction: Direction): number {
  const to = moveCell(cell, direction, floor.width);

  if (to < 0 || to >= floor.width * floor.height) {
    return -1;
  }
  if (
    (direction === 1 || direction === 3) &&
    Math.floor(to / floor.width) !== Math.floor(cell / floor.width)
  ) {
    return -1;
  }
  return to;
}

/** The puzzle room whose rectangle holds `cell`, by index, or -1 */
export function findPuzzleAt(floor: Floor, cell: number): number {
  const x = cell % floor.width;
  const y = Math.floor(cell / floor.width);

  for (const [index, puzzle] of floor.puzzles.entries()) {
    const { room } = puzzle.built;

    if (x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h) {
      return index;
    }
  }
  return -1;
}

/** The door covering `cell`, or null */
export function findDoorAt(floor: Floor, cell: number): FloorDoor | null {
  for (const door of floor.doors) {
    if (door.cells.includes(cell)) {
      return door;
    }
  }
  return null;
}

/** The foe standing on `cell`, or null */
export function findFoeAt(floor: Floor, cell: number): FloorFoe | null {
  for (const foe of floor.foes) {
    if (foe.cell === cell) {
      return foe;
    }
  }
  return null;
}

/** The stash on `cell`, or null */
export function findStashAt(floor: Floor, cell: number): FloorStash | null {
  for (const stash of floor.stashes) {
    if (stash.cell === cell) {
      return stash;
    }
  }
  return null;
}

/** The theme that walks a room; one not registered yet was built as a Plain room */
function getRoomSpec(puzzle: FloorPuzzle): PuzzleRoomSpec {
  return getPuzzle(hasPuzzle(puzzle.theme) ? puzzle.theme : PuzzleTheme.Plain);
}

/**
 * Whether a `Door` or `Block` cell is open: a lock once its key is
 * picked up, a seal once the foe it waits on is beaten, a field-move block
 * once the party can clear it. Any other
 * cell is not a door and counts as open
 */
function isDoorOpen(
  floor: Floor,
  cell: number,
  keys: ReadonlySet<string>,
  openings: FloorOpenings,
): boolean {
  if (!isTile(floor.tiles, cell, FloorTile.Door) && !isTile(floor.tiles, cell, FloorTile.Block)) {
    return true;
  }

  const door = findDoorAt(floor, cell);

  if (door == null) {
    return false;
  }
  if (door.kind === 'seal') {
    return door.pair != null && openings.beaten.has(door.pair);
  }
  return door.kind === 'lock' ? keys.has(door.id) : openings.fieldMoves.has(door.kind);
}

/**
 * Whether a walker may stand on `to` outside a puzzle room. A ledge room's
 * lips are hopped inside the room by its own `step`, never stood on, so
 * outside one a ledge tile does not occur. A foe stands in the way until the server says it is beaten
 */
function canStand(walk: FloorWalk, to: number, openings: FloorOpenings): boolean {
  const { floor } = walk;

  if (to < 0 || SOLID.has(floor.tiles[to]) || !isDoorOpen(floor, to, walk.keys, openings)) {
    return false;
  }

  const foe = findFoeAt(floor, to);

  return foe == null || openings.beaten.has(foe.id);
}

/** A walker moved to `cell` outside a puzzle room, picking up a key there */
function standOn(walk: FloorWalk, cell: number, facing: Direction): FloorWalk {
  const door = findDoorAt(walk.floor, cell);
  let keys = walk.keys;

  if (door?.kind === 'key' && door.pair != null && !keys.has(door.pair)) {
    keys = new Set(keys).add(door.pair);
  }
  return { ...walk, cell, facing, puzzle: null, keys };
}

/** One step inside a puzzle room, through its theme; a doorway leads back out */
function stepInPuzzle(
  walk: FloorWalk,
  inside: InPuzzle,
  direction: Direction,
  openings: FloorOpenings,
): FloorStep {
  const puzzle = walk.floor.puzzles[inside.index];
  const step = getRoomSpec(puzzle).step(puzzle.built, inside.state, direction);
  const turned = { ...walk, facing: direction };

  // A foe still standing where the move would land holds it; a horde, a room fight or a guard engages
  const target = step.state.player;
  const foe = target === inside.state.player ? null : findFoeAt(walk.floor, target);

  if (foe != null && !openings.beaten.has(foe.id)) {
    const engages = foe.tier === 'horde' || foe.tier === 'room' || foe.tier === 'guard';

    return { walk: turned, moved: false, changed: [], contact: engages ? foe : null };
  }

  // The theme moved the walker or the room: the room keeps the new state
  if (step.state.player !== inside.state.player || step.changed.length > 0) {
    // A jump (a pad, a belt) says which way the walker faces on landing
    const arrival = readArrival(step.state.extra);

    return {
      walk: {
        ...turned,
        facing: arrival?.facing ?? direction,
        cell: step.state.player,
        puzzle: { index: inside.index, state: step.state },
      },
      moved: step.state.player !== inside.state.player,
      changed: step.changed,
      contact: null,
    };
  }

  // A doorway cell steps out onto the corridor, and the room is kept
  const { room } = puzzle.built;
  const at = inside.state.player;
  const to = findNextCell(walk.floor, at, direction);
  const doorway = at === room.entry || at === room.exit;

  if (
    doorway &&
    to >= 0 &&
    findPuzzleAt(walk.floor, to) !== inside.index &&
    canStand(walk, to, openings)
  ) {
    // The room is kept as it stands, for the walker to come back to
    const kept = new Map(walk.kept).set(inside.index, inside.state);

    return {
      walk: standOn({ ...turned, kept }, to, direction),
      moved: true,
      changed: [],
      contact: null,
    };
  }
  return { walk: turned, moved: false, changed: [], contact: null };
}

/**
 * One step of the walker. Outside a puzzle room it goes through the
 * floor's own rules: rock, doors and foes. Inside one it
 * defers to the theme's `step`. A room left is kept for the visit, so
 * walking back into it finds it as it was left
 */
export function stepFloor(
  walk: FloorWalk,
  direction: Direction,
  openings: FloorOpenings,
): FloorStep {
  const step = stepWalker(walk, direction, openings);

  // The cell left is where a follower goes, and only a step that moved leaves one.
  // A jump (a pad, a belt) names the cell beside the landing instead
  if (!step.moved) {
    return step;
  }

  const arrival = walk.puzzle == null ? null : readArrival(step.walk.puzzle?.state.extra);

  return { ...step, walk: { ...step.walk, behind: arrival?.behind ?? walk.cell } };
}

function stepWalker(walk: FloorWalk, direction: Direction, openings: FloorOpenings): FloorStep {
  if (walk.puzzle != null) {
    return stepInPuzzle(walk, walk.puzzle, direction, openings);
  }

  // A walker found inside a wing without its state (the wing covers the whole floor) walks it afresh
  const { floor } = walk;
  const here = findPuzzleAt(floor, walk.cell);

  if (isWingAt(floor, here)) {
    const state: PuzzleState = { player: walk.cell, extra: floor.puzzles[here].built.start.extra };

    return stepInPuzzle(walk, { index: here, state }, direction, openings);
  }

  const turned = { ...walk, facing: direction };
  const held: FloorStep = { walk: turned, moved: false, changed: [], contact: null };
  const to = findNextCell(floor, walk.cell, direction);

  if (to < 0) {
    return held;
  }

  // A puzzle room is walked into only at its two doorways
  const index = findPuzzleAt(floor, to);

  if (index >= 0) {
    const { built } = floor.puzzles[index];

    if (to !== built.room.entry && to !== built.room.exit) {
      return held;
    }

    // A room walked before stands as it was left; the walker is at the doorway they came in by
    const state: PuzzleState = {
      player: to,
      extra: walk.kept.get(index)?.extra ?? built.start.extra,
    };

    return {
      walk: { ...turned, cell: to, puzzle: { index, state } },
      moved: true,
      changed: [],
      contact: null,
    };
  }

  // A horde is walked into rather than spotted: the step is held and it engages.
  // So is a stairs guard that sees nobody, a lair's wild horde before the stairs
  const foe = findFoeAt(floor, to);

  if (
    foe != null &&
    (foe.tier === 'horde' || (foe.tier === 'guard' && foe.sight === 0)) &&
    !openings.beaten.has(foe.id)
  ) {
    return { ...held, contact: foe };
  }

  if (!canStand(walk, to, openings)) {
    return held;
  }
  return { walk: standOn(turned, to, direction), moved: true, changed: [], contact: null };
}

/**
 * The foes that see `cell`: each looks straight ahead along its facing
 * for `sight` cells, and rock and shut doors and blocks cut the line. A beaten
 * foe sees nobody, and a horde (sight 0) never does
 */
export function findFoesSeeing(
  floor: Floor,
  cell: number,
  openings: FloorOpenings = NOTHING_OPEN,
  keys: ReadonlySet<string> = NO_KEYS,
): FloorFoe[] {
  const seeing: FloorFoe[] = [];

  for (const foe of floor.foes) {
    if (foe.sight <= 0 || openings.beaten.has(foe.id)) {
      continue;
    }

    let at = foe.cell;

    for (let looked = 0; looked < foe.sight; looked++) {
      at = findNextCell(floor, at, foe.facing);
      if (at < 0 || OPAQUE.has(floor.tiles[at]) || !isDoorOpen(floor, at, keys, openings)) {
        break;
      }
      if (at === cell || isBesideLine(floor, at, cell, foe)) {
        seeing.push(foe);
        break;
      }
    }
  }
  return seeing;
}

/**
 * Whether `cell` lies within a wide foe's reach of one cell of its line of
 * sight: on the same row (or column, for a foe looking east or west) and no
 * more than `wide` cells from it. Rock between is not checked, since a wide
 * foe stands in an open hall
 */
function isBesideLine(floor: Floor, at: number, cell: number, foe: FloorFoe): boolean {
  if (foe.wide == null) {
    return false;
  }

  const across = foe.facing === 0 || foe.facing === 2;
  const same = across
    ? Math.floor(at / floor.width) === Math.floor(cell / floor.width)
    : at % floor.width === cell % floor.width;
  const apart = across
    ? Math.abs((at % floor.width) - (cell % floor.width))
    : Math.abs(Math.floor(at / floor.width) - Math.floor(cell / floor.width));

  return same && apart <= foe.wide;
}

/** Whether every foe of `tier` on the floor is beaten; true when there is none */
export function isTierBeaten(
  floor: Floor,
  tier: FloorFoe['tier'],
  beaten: ReadonlySet<string>,
): boolean {
  for (const foe of floor.foes) {
    if (foe.tier === tier && !beaten.has(foe.id)) {
      return false;
    }
  }
  return true;
}

/** Whether the floor's bosses stand at all, which is what a clear needs */
export function hasBoss(floor: Floor): boolean {
  for (const foe of floor.foes) {
    if (foe.tier === 'boss') {
      return true;
    }
  }
  return false;
}
