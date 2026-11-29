import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../../src/data/index';
import { Moves } from '../../../../src/data/ids/moves';
import { Species } from '../../../../src/data/ids/species';
import { getLearnableMoves } from '../../../../src/data/species';
import {
  BLOCK_MOVES,
  canClearBlock,
  getBlockMove,
  isBlockKind,
  readClearableBlocks,
} from '../../../../src/overworld/dungeon/doors/index';
import {
  type Floor,
  type FloorDoor,
  type FloorDoorKind,
  type FloorRequest,
  FloorTile,
  generateFloor,
  isTile,
  moveCell,
  turnBack,
} from '../../../../src/overworld/dungeon/floor';
import { PuzzleTheme } from '../../../../src/overworld/dungeon/puzzles/index';
import { getFloorGoal, walkFloor } from '../../../../src/overworld/dungeon/solver';
import { createFloorWalk, stepFloor } from '../../../../src/game/dungeon/rules';

const SEEDS = 500;
const DEPTHS = 8;
const HIDEOUT = 1;
const CANDIDATES = [
  Species.Rattata,
  Species.Pikachu,
  Species.Machop,
  Species.Geodude,
  Species.Abra,
  Species.Magikarp,
  Species.Bulbasaur,
  Species.Caterpie,
];

function learns(species: Species, move: Moves): boolean {
  return new Set(getLearnableMoves(species)).has(move);
}

/** A candidate that can learn the move, and one that cannot, read off the data */
function pickLearner(move: Moves): { yes: Species; no: Species } {
  let yes: Species | null = null;
  let no: Species | null = null;

  for (const species of CANDIDATES) {
    if (learns(species, move)) {
      yes ??= species;
    } else {
      no ??= species;
    }
  }
  if (yes == null || no == null) {
    throw new Error(`no species with and without move ${move} among the candidates`);
  }
  return { yes, no };
}

function getRequest(depth: number, seed: number): FloorRequest {
  return {
    seedKey: `doors:${seed}`,
    floor: depth,
    kind: HIDEOUT,
    theme: seed % 4 === 0 ? null : PuzzleTheme.Plain,
    foes: [
      { tier: 'room', label: 'one' },
      { tier: 'room', label: 'two' },
      { tier: 'room', label: 'three' },
      { tier: 'guard', label: 'guard' },
    ],
    branchEnds: seed % 7 === 0 ? 'trainers' : undefined,
  };
}

/** The floor with its keys taken away, so no lock ever opens */
function withoutKeys(floor: Floor): Floor {
  return { ...floor, doors: floor.doors.filter((door) => door.kind !== 'key') };
}

function findPair(floor: Floor, door: FloorDoor): FloorDoor | undefined {
  return floor.doors.find((other) => other.id === door.pair);
}

describe('block moves', () => {
  beforeAll(() => {
    registerGameData();
  });

  it('names the move of each block kind', () => {
    expect(BLOCK_MOVES).toEqual([Moves.Cut, Moves.RockSmash, Moves.Surf]);
    expect(getBlockMove('cut')).toBe(Moves.Cut);
    expect(getBlockMove('smash')).toBe(Moves.RockSmash);
    expect(getBlockMove('surf')).toBe(Moves.Surf);
    expect(isBlockKind('cut')).toBe(true);
    expect(isBlockKind('lock')).toBe(false);
  });

  it('opens a block for a party that can learn the move, known or not', () => {
    for (const move of BLOCK_MOVES) {
      const { yes, no } = pickLearner(move);

      expect(canClearBlock([yes], move)).toBe(true);
      expect(canClearBlock([no, yes], move)).toBe(true);
      expect(canClearBlock([no], move)).toBe(false);
      expect(canClearBlock([], move)).toBe(false);
    }
  });

  it('reads the kinds a party clears', () => {
    const cutter = pickLearner(Moves.Cut);
    const kinds = readClearableBlocks([cutter.yes]);

    expect(kinds.has('cut')).toBe(true);
    expect(readClearableBlocks([])).toEqual(new Set());
  });
});

describe('doors on generated floors', () => {
  const floors: Floor[] = [];

  beforeAll(() => {
    registerGameData();
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        floors.push(generateFloor(getRequest(depth, seed)));
      }
    }
  }, 600_000);

  it('puts blocks and locks only on side branches, and plans some of each', () => {
    const seen = new Map<string, number>();

    for (const floor of floors) {
      for (const door of floor.doors) {
        if (door.kind !== 'lock' && !isBlockKind(door.kind)) {
          continue;
        }
        seen.set(door.kind, (seen.get(door.kind) ?? 0) + 1);
        expect(floor.rooms[door.room].role).toBe('branch');
        for (const cell of door.cells) {
          expect(
            isTile(floor.tiles, cell, door.kind === 'lock' ? FloorTile.Door : FloorTile.Block),
          ).toBe(true);
        }
      }
    }
    for (const kind of ['lock', 'cut', 'smash', 'surf']) {
      expect(seen.get(kind) ?? 0).toBeGreaterThan(0);
    }
  });

  it('never needs a block or a lock on the way to the goal, so a party with no learner finishes', () => {
    for (const floor of floors) {
      const distances = walkFloor(withoutKeys(floor));

      expect(distances[getFloorGoal(floor)]).toBeGreaterThanOrEqual(0);
    }
  });

  it('lays every key on a cell reached before its lock, and opens the lock with it', () => {
    let locks = 0;

    for (const floor of floors) {
      const closed = walkFloor(withoutKeys(floor));
      const opened = walkFloor(floor);

      for (const door of floor.doors) {
        if (door.kind === 'key') {
          const lock = findPair(floor, door);

          expect(lock?.kind).toBe('lock');
          expect(lock?.pair).toBe(door.id);
          expect(closed[door.cells[0]]).toBeGreaterThanOrEqual(0);
          // No lock stands between the entry and the key
          expect(lock?.cells.every((cell) => closed[cell] < 0)).toBe(true);
        } else if (door.kind === 'lock') {
          locks++;
          expect(findPair(floor, door)?.kind).toBe('key');
          expect(opened[door.cells[0]]).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(locks).toBeGreaterThan(0);
  });

  it('walks through a block only for the party that clears it, and picks a key up on the cell', () => {
    const tried = new Set<string>();

    for (const floor of floors) {
      for (const door of floor.doors) {
        if (door.kind !== 'lock' && !isBlockKind(door.kind)) {
          continue;
        }
        if (tried.has(door.kind)) {
          continue;
        }
        tried.add(door.kind);
        expectDoorStep(floor, door);
      }
      if (tried.size === 4) {
        break;
      }
    }
    expect(tried.size).toBe(4);
  });
});

/** A step onto the door's cell from open floor: refused while shut, taken once opened */
function expectDoorStep(floor: Floor, door: FloorDoor): void {
  const shut = { beaten: new Set<string>(), fieldMoves: new Set<FloorDoorKind>() };
  const target = door.cells[0];
  let from = -1;
  let direction: 0 | 1 | 2 | 3 = 0;

  for (const way of [0, 1, 2, 3] as const) {
    const near = moveCell(target, way, floor.width);

    if (
      isTile(floor.tiles, near, FloorTile.Floor) &&
      !floor.doors.some((d) => d.cells.includes(near))
    ) {
      from = near;
      direction = turnBack(way);
      break;
    }
  }
  expect(from).toBeGreaterThanOrEqual(0);

  const walk = { ...createFloorWalk(floor), cell: from };

  expect(stepFloor(walk, direction, shut).moved).toBe(false);
  if (door.kind === 'lock') {
    const keyed = { ...walk, keys: new Set([door.id]) };

    expect(stepFloor(keyed, direction, shut).walk.cell).toBe(target);
    return;
  }

  const cleared = { ...shut, fieldMoves: new Set<FloorDoorKind>([door.kind]) };

  expect(stepFloor(walk, direction, cleared).walk.cell).toBe(target);
}
