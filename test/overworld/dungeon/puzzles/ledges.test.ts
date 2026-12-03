import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type LedgeRoom,
  isLedgePuzzle,
  listLedgeMoves,
  measureLedgeRoom,
  readLedgeLips,
  readLedgeRoom,
} from '../../../../src/overworld/dungeon/puzzles/ledges';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { findThinIslands } from '../../../../src/overworld/dungeon/walls';
import { hasPairedWalls } from '../../../../src/overworld/dungeon/solver';
import expectPuzzleContract from './contract';

/** Which side of the room the walker comes in by, and so where the exit lies */
type Way = 'east' | 'west' | 'south' | 'north';

/** A room of its own size, doorways in the middle of opposite sides, set in rock */
function buildSized(
  seed: string,
  depth: number,
  w: number,
  h: number,
  way: Way,
): { built: BuiltRoom; height: number } {
  const width = w + 4;
  const height = h + 4;
  const tiles = new Uint8Array(width * height);
  const middleX = 2 + (w >> 1);
  const middleY = 2 + (h >> 1);
  const west = middleY * width + 2;
  const east = middleY * width + 1 + w;
  const north = 2 * width + middleX;
  const south = (1 + h) * width + middleX;
  const doors = {
    east: [west, east],
    west: [east, west],
    south: [north, south],
    north: [south, north],
  }[way];
  const room = { x: 2, y: 2, w, h, entry: doors[0], exit: doors[1] };

  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return {
    built: getPuzzle(PuzzleTheme.Ledges).build(new AleaRNG(seed), room, depth, tiles, width),
    height,
  };
}

/** Every cell a walker reaches from `from`, through the room's own moves */
function floodRoom(built: BuiltRoom, from: number): Set<number> {
  const reached = new Set([from]);
  const queue = [from];

  for (let head = 0; head < queue.length; head++) {
    for (const next of listLedgeMoves(built, queue[head])) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }
  return reached;
}

/**
 * A 5x6 room by hand, no rock: a row of south lips across the middle, and
 * one east lip beside the doorway row
 */
function buildHandRoom(): BuiltRoom {
  const width = 7;
  const tiles = new Uint8Array(width * 8);
  const lips = new Array<number>(30).fill(-1);

  for (let y = 1; y < 7; y++) {
    tiles.fill(FloorTile.Floor, y * width + 1, y * width + 6);
  }
  // Row 2 of the room: south lips at columns 1 to 3
  for (let x = 1; x <= 3; x++) {
    lips[2 * 5 + x] = 2;
    tiles[(1 + 2) * width + 1 + x] = FloorTile.Ledge;
  }
  // An east lip at column 2 of row 4, with ground either side
  lips[4 * 5 + 2] = 1;
  tiles[(1 + 4) * width + 1 + 2] = FloorTile.Ledge;
  return {
    theme: PuzzleTheme.Ledges,
    room: { x: 1, y: 1, w: 5, h: 6, entry: width + 1, exit: 6 * width + 5 },
    tiles,
    width,
    start: { player: width + 1, extra: null },
    doors: [],
    extra: { lips } satisfies LedgeRoom,
  };
}

describe('the ledge puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Ledges).theme).toBe(PuzzleTheme.Ledges);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Ledges), 40);
  }, 240_000);

  it('hops a lip the way it faces, and never climbs it back or stands on it', () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    const built = buildHandRoom();
    const width = 7;
    // Room cell (2, 1) is the ground above the lip at (2, 2)
    const above = { player: 2 * width + 3, extra: null };
    const hopped = spec.step(built, above, 2).state;

    // South over the lip lands two cells on
    expect(hopped.player).toBe(4 * width + 3);

    // North from the landing is refused at the lip
    expect(spec.step(built, hopped, 0).state).toBe(hopped);

    // Walking along a lip's row from the side is refused: it is never stood on
    const beside = { player: 3 * width + 5, extra: null };

    expect(spec.step(built, beside, 3).state).toBe(beside);

    // An east lip is hopped from the west and shut from the east and the sides
    const west = { player: 5 * width + 2, extra: null };
    const over = spec.step(built, west, 1).state;

    expect(over.player).toBe(5 * width + 4);
    expect(spec.step(built, over, 3).state).toBe(over);
    expect(spec.step(built, { player: 4 * width + 3, extra: null }, 2).state.player).toBe(
      4 * width + 3,
    );
  });

  it('is a puzzle in every room: the exit needs a lip, the straight way drops short, the way loops, nothing strands, no lip faces north', () => {
    const shapes = [
      [11, 7, 'east'],
      [11, 7, 'west'],
      [9, 9, 'south'],
      [10, 8, 'north'],
    ] as const;

    for (const [w, h, way] of shapes) {
      for (let depth = 0; depth < 8; depth++) {
        for (let seed = 0; seed < 30; seed++) {
          const where = `${w}x${h} ${way} depth ${depth} seed ${seed}`;
          const { built, height } = buildSized(`ledge:${seed}`, depth, w, h, way);
          const measure = measureLedgeRoom(built);
          const moves = getPuzzle(PuzzleTheme.Ledges).solve(built);
          const { entry, exit } = built.room;

          // Solvable, and the solver's way is the measured one
          expect(measure, where).not.toBeNull();
          expect(moves?.length, where).toBe(measure?.length);

          // The brief: a lip must be hopped, the straight way drops short, the way loops and
          // comes down a lip, and no cell strands
          expect(measure?.forced, where).toBe(true);
          expect(measure?.tempting, where).toBeGreaterThanOrEqual(1);
          expect(measure?.loop, where).toBeGreaterThanOrEqual(3);
          expect(measure?.dropsAfterLoop, where).toBe(true);
          expect(measure?.open, where).toBe(true);
          expect(measure !== null && isLedgePuzzle(measure), where).toBe(true);

          // No cell the walker reaches can strand them: each still reaches the exit
          for (const cell of floodRoom(built, entry)) {
            expect(floodRoom(built, cell).has(exit), `${where} cell ${cell}`).toBe(true);
          }

          // No lip faces north, and the rock is whole
          for (const facing of readLedgeRoom(built).lips) {
            expect(facing, where).not.toBe(0);
          }
          expect(hasPairedWalls(built.tiles, built.width, height), where).toBe(true);
          expect(findThinIslands(built.tiles, built.width, height), where).toEqual([]);
        }
      }
    }
  }, 600_000);

  it('builds a room whose exit lies north from east and west lips alone', () => {
    let lips = 0;

    for (let seed = 0; seed < 30; seed++) {
      const { built } = buildSized(`ledge:${seed}`, 3, 9, 9, 'north');

      for (const facing of readLedgeRoom(built).lips) {
        lips += facing >= 0 ? 1 : 0;
        expect([-1, 1, 3]).toContain(facing);
      }
    }
    expect(lips).toBeGreaterThan(0);
  });

  it('gives the board each lip of a floor and the way it faces', () => {
    const floor = generateFloor({
      seedKey: 'ledge-ground',
      floor: 1,
      kind: DungeonKind.VictoryRoad,
      theme: PuzzleTheme.Ledges,
      foes: [{ tier: 'guard', label: 'guard' }],
    });
    const lips = readLedgeLips(floor);

    expect(floor.puzzles.length).toBeGreaterThan(0);
    expect(lips.size).toBeGreaterThan(0);
    for (const [cell, facing] of lips) {
      expect(floor.tiles[cell]).toBe(FloorTile.Ledge);
      expect(facing).not.toBe(0);
    }
  });

  it('keeps every room of real Victory Road floors inside its band, with lips in it', () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    // A broken theme sends floors to the plain maze, which has no puzzle rooms to check
    let puzzled = 0;

    for (let depth = 0; depth < 3; depth++) {
      for (let seed = 0; seed < 30; seed++) {
        const floor = generateFloor({
          seedKey: `ledges-band:${seed}`,
          floor: depth,
          kind: DungeonKind.VictoryRoad,
          theme: PuzzleTheme.Ledges,
          foes: [
            { tier: 'room', label: 'ace' },
            { tier: 'guard', label: 'guard' },
          ],
        });
        const [min, max] = spec.band(depth);

        puzzled += floor.puzzles.length > 0 ? 1 : 0;
        for (const puzzle of floor.puzzles) {
          const moves = spec.solve(puzzle.built);
          const where = `depth ${depth} seed ${seed} room ${puzzle.room}`;

          expect(moves, where).not.toBeNull();
          expect(moves?.length, where).toBeGreaterThanOrEqual(min);
          expect(moves?.length, where).toBeLessThanOrEqual(max);
          expect(
            readLedgeRoom(puzzle.built).lips.some((facing) => facing >= 0),
            where,
          ).toBe(true);
        }
      }
    }
    // About 1 floor in 40 falls back to the maze; 90 floors are drawn
    expect(puzzled).toBeGreaterThanOrEqual(85);
  }, 300_000);
});
