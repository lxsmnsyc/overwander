import { describe, expect, it } from 'vitest';
import {
  type Floor,
  type FloorRequest,
  FloorTile,
  type FoeSpec,
  type Rect,
  generateFloor,
  isTile,
  ladderFloor,
  moveCell,
} from '../../../src/overworld/dungeon/floor';
import { PuzzleTheme } from '../../../src/overworld/dungeon/puzzles/index';
import {
  checkFloor,
  getFloorGoal,
  hasPairedWalls,
  walkFloor,
} from '../../../src/overworld/dungeon/solver';
import { corridorFixture, ladderFixture } from '../../dungeon/fixture-floors';

const SEEDS = 500;
const DEPTHS = 8;
const HIDEOUT = 1;
const LAIR = 2;

function getFoes(depth: number, seed: number): FoeSpec[] {
  // A lair's fights are hordes, a hideout's are grunts; the last of a run is the boss
  const tier = seed % 2 === 0 ? 'horde' : 'room';
  const foes: FoeSpec[] = [
    { tier, label: 'one' },
    { tier, label: 'two' },
    { tier, label: 'three' },
  ];
  foes.push(
    depth === DEPTHS - 1 ? { tier: 'boss', label: 'boss' } : { tier: 'guard', label: 'guard' },
  );
  return foes;
}

function getRequest(depth: number, seed: number): FloorRequest {
  return {
    seedKey: `contract:${seed}`,
    floor: depth,
    kind: seed % 2 === 0 ? LAIR : HIDEOUT,
    theme: seed % 5 === 0 ? null : PuzzleTheme.Plain,
    foes: getFoes(depth, seed),
  };
}

/** The floor as text, byte for byte, so two floors compare equal only when they are the same. */
function describeFloor(floor: Floor): string {
  return JSON.stringify(floor, (key, value: unknown) => {
    if (value instanceof Uint8Array) {
      return key === 'tiles' ? Buffer.from(value).toString('base64') : value;
    }
    return value;
  });
}

/** Every cell a foe's line of sight covers, with each foe that sees it. */
function getSightCells(floor: Floor): Map<number, Set<string>> {
  const covered = new Map<number, Set<string>>();
  for (const foe of floor.foes) {
    let cell = foe.cell;
    for (let step = 0; step < foe.sight; step++) {
      cell = moveCell(cell, foe.facing, floor.width);
      const seers = covered.get(cell) ?? new Set<string>();
      seers.add(foe.id);
      covered.set(cell, seers);
    }
  }
  return covered;
}

function isInRect(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

/** A puzzle room's ring of cells just outside its rectangle holds two open cells: one beside the entry, one beside the exit. */
function expectPuzzleDoorways(floor: Floor): void {
  const { width } = floor;
  for (const puzzle of floor.puzzles) {
    const { room } = puzzle.built;
    const open: number[] = [];
    for (let y = room.y - 1; y <= room.y + room.h; y++) {
      for (let x = room.x - 1; x <= room.x + room.w; x++) {
        const beside =
          isInRect(room, x - 1, y) ||
          isInRect(room, x + 1, y) ||
          isInRect(room, x, y - 1) ||
          isInRect(room, x, y + 1);
        const isOpen = !isTile(floor.tiles, y * width + x, FloorTile.Wall);
        if (!isInRect(room, x, y) && beside && isOpen) {
          open.push(y * width + x);
        }
      }
    }
    expect(open).toHaveLength(2);
    const doors = new Set<number>([room.entry, room.exit]);
    for (const cell of open) {
      let next = 0;
      for (const step of [1, -1, width, -width]) {
        next += doors.has(cell + step) ? 1 : 0;
      }
      expect(next).toBe(1);
    }
  }
}

/** Loops in the room graph: corridors never touch, so each is one open region outside the rooms. */
function countLoops(floor: Floor): number {
  const { tiles, width } = floor;
  const inRoom = new Uint8Array(tiles.length);
  for (const room of floor.rooms) {
    for (let y = room.y; y < room.y + room.h; y++) {
      inRoom.fill(1, y * width + room.x, y * width + room.x + room.w);
    }
  }
  const seen = new Uint8Array(tiles.length);
  let corridors = 0;
  for (let start = 0; start < tiles.length; start++) {
    if (isTile(tiles, start, FloorTile.Wall) || inRoom[start] || seen[start]) {
      continue;
    }
    corridors++;
    seen[start] = 1;
    const stack = [start];
    for (let cell = stack.pop(); cell !== undefined; cell = stack.pop()) {
      for (const step of [1, -1, width, -width]) {
        const next = cell + step;
        const wraps = Math.abs((next % width) - (cell % width)) > 1;
        if (next < 0 || next >= tiles.length || wraps || seen[next] || inRoom[next]) {
          continue;
        }
        if (!isTile(tiles, next, FloorTile.Wall)) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
  }
  return corridors - (floor.rooms.length - 1);
}

function expectFloorRules(floor: Floor): void {
  // The walk reaches the stairs with every door at its default, puzzles included
  expect(checkFloor(floor).ok).toBe(true);
  expect(hasPairedWalls(floor.tiles, floor.width, floor.height)).toBe(true);
  expect(floor.tiles[floor.entry]).toBe(FloorTile.Floor);
  expect(floor.tiles[getFloorGoal(floor)]).toBe(FloorTile.Floor);

  // Foe ids are unique, at most two room fights stand beside the guard
  const ids = new Set<string>();
  let fights = 0;
  for (const foe of floor.foes) {
    expect(ids.has(foe.id)).toBe(false);
    ids.add(foe.id);
    if (foe.tier === 'room' || foe.tier === 'horde') {
      fights++;
    }
    if (foe.tier === 'horde') {
      expect(foe.sight).toBe(0);
    }
    expect(floor.tiles[foe.cell]).toBe(FloorTile.Floor);
  }
  expect(fights).toBeLessThanOrEqual(2);

  // No foe stands in another's sight, and none sees the main path's first cell
  const covered = getSightCells(floor);
  expect(covered.has(floor.entry)).toBe(false);
  for (const foe of floor.foes) {
    expect(covered.has(foe.cell)).toBe(false);
  }
  for (const [cell] of covered) {
    expect(floor.tiles[cell]).toBe(FloorTile.Floor);
  }

  // Every key lies where the walk reaches it, and so does each lock it opens
  const reach = walkFloor(floor);
  for (const door of floor.doors) {
    if (door.kind === 'key' || door.kind === 'lock') {
      expect(reach[door.cells[0]]).toBeGreaterThanOrEqual(0);
    }
  }
  expectPuzzleDoorways(floor);
}

describe('the floor generator', () => {
  it(`passes checkFloor for ${SEEDS} seeds at each depth`, () => {
    let mazes = 0;
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const floor = generateFloor(getRequest(depth, seed));
        expectFloorRules(floor);
        if (floor.rooms.length === 1) {
          mazes++;
        } else {
          // One or two loops, so going back is not always through a dead end
          const loops = countLoops(floor);
          expect(loops).toBeGreaterThanOrEqual(1);
          expect(loops).toBeLessThanOrEqual(2);
        }
        if (depth === DEPTHS - 1) {
          expect(floor.stairs).toBeNull();
        } else {
          expect(floor.stairs).not.toBeNull();
        }
      }
    }
    // The fallback maze is a last resort, not the usual floor
    expect(mazes).toBeLessThan(DEPTHS * SEEDS * 0.02);
  }, 60_000); // 4000 floors: about 10 s alone, longer when other suites share the machine

  it('gives the same floor byte for byte for the same input', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < 20; seed++) {
        const one = describeFloor(generateFloor(getRequest(depth, seed)));
        expect(describeFloor(generateFloor(getRequest(depth, seed)))).toBe(one);
      }
    }
  });

  it('gives different floors for different seeds and floors', () => {
    const one = describeFloor(generateFloor(getRequest(0, 1)));
    expect(describeFloor(generateFloor(getRequest(0, 3)))).not.toBe(one);
    expect(describeFloor(generateFloor(getRequest(1, 1)))).not.toBe(one);
  });

  it('plans the floor: a main path, gate puzzles, a guard room and side branches', () => {
    let branches = 0;
    let gates = 0;
    let doors = 0;
    for (let seed = 1; seed < 100; seed += 2) {
      const floor = generateFloor({ ...getRequest(4, seed), theme: PuzzleTheme.Plain });
      let path = 0;
      for (const room of floor.rooms) {
        if (room.role !== 'branch') {
          path++;
        }
        branches += room.role === 'branch' ? 1 : 0;
        expect(room.w).toBeGreaterThanOrEqual(5);
        expect(room.h).toBeGreaterThanOrEqual(5);
        expect(room.w).toBeLessThanOrEqual(11);
        expect(room.h).toBeLessThanOrEqual(9);
      }
      expect(path).toBeGreaterThanOrEqual(8);
      for (const puzzle of floor.puzzles) {
        gates += puzzle.gate ? 1 : 0;
      }
      doors += floor.doors.length;
      const roles = new Map<string, number>();
      for (const room of floor.rooms) {
        roles.set(room.role, (roles.get(room.role) ?? 0) + 1);
      }
      expect(roles.get('guard')).toBe(1);
      expect(roles.get('entry')).toBe(1);
    }
    expect(branches).toBeGreaterThan(0);
    expect(gates).toBeGreaterThan(0);
    expect(doors).toBeGreaterThan(0);
  });

  it('closes only side branches with locks and field-move blocks', () => {
    for (let seed = 0; seed < 200; seed++) {
      const floor = generateFloor(getRequest(3, seed));
      const kinds = new Map<string, string>();
      for (const door of floor.doors) {
        kinds.set(door.id, door.kind);
      }
      for (const door of floor.doors) {
        if (door.kind !== 'key') {
          expect(floor.rooms[door.room].role).toBe('branch');
        }
        // The lock's key lies on the same floor
        if (door.kind === 'lock') {
          expect(kinds.get(door.pair ?? '')).toBe('key');
        }
      }
    }
  });

  it('never reads Math.random or the clock', () => {
    const random = Math.random;
    const now = Date.now;
    Math.random = () => {
      throw new Error('Math.random');
    };
    Date.now = () => {
      throw new Error('Date.now');
    };
    try {
      for (let seed = 0; seed < 10; seed++) {
        expectFloorRules(generateFloor(getRequest(seed % DEPTHS, seed)));
      }
    } finally {
      Math.random = random;
      Date.now = now;
    }
  });
});

describe('ladder floors and fixtures', () => {
  it('lays a ladder floor as one room with a guard before the stairs', () => {
    const floor = ladderFloor({
      seedKey: 'ladder',
      floor: 3,
      kind: 3,
      theme: null,
      foes: [
        { tier: 'room', label: 'one' },
        { tier: 'room', label: 'two' },
        { tier: 'room', label: 'three' },
        { tier: 'guard', label: 'guard' },
        { tier: 'guard', label: 'second guard' },
      ],
    });
    expectFloorRules(floor);
    expect(floor.rooms).toHaveLength(1);
    // One guard: the second is dropped, as the third room fight is
    expect(floor.foes[0]).toMatchObject({ tier: 'guard', label: 'guard' });
    expect(floor.rooms[0]).toMatchObject({ w: 9, h: 9 });
    expect(floor.foes).toHaveLength(3);
  });

  it('puts the boss on the last ladder floor in place of the stairs', () => {
    const floor = ladderFloor({
      seedKey: 'ladder',
      floor: 7,
      kind: 3,
      theme: null,
      foes: [
        { tier: 'boss', label: 'champion' },
        { tier: 'boss', label: 'second champion' },
      ],
    });
    expectFloorRules(floor);
    expect(floor.stairs).toBeNull();
    expect(floor.foes).toHaveLength(1);
  });

  it('keeps the fixtures to the floor rules', () => {
    const ladder = ladderFixture();
    expectFloorRules(ladder);
    expect(ladder.foes).toMatchObject([{ tier: 'guard' }]);
    const corridor = corridorFixture();
    expectFloorRules(corridor);
    expect(corridor.rooms).toHaveLength(2);
    expect(corridor.foes).toMatchObject([{ tier: 'room' }]);
    expect(corridor.stashes).toHaveLength(1);
  });
});
