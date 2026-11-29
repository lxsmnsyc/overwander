import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type LedgeRoom,
  listLedgeMoves,
  readLedgeGround,
  readLedgeRoom,
} from '../../../../src/overworld/dungeon/puzzles/ledges';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import expectPuzzleContract from './contract';

/** A room in rock with its doorways on opposite sides, as the contract test lays one */
function buildRoom(seed: string, depth: number, across: boolean): BuiltRoom {
  const width = 15;
  const tiles = new Uint8Array(width * 13);
  const room = across
    ? { x: 2, y: 2, w: 11, h: 7, entry: 5 * width + 2, exit: 5 * width + 12 }
    : { x: 2, y: 2, w: 9, h: 9, entry: 2 * width + 6, exit: 10 * width + 6 };

  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return getPuzzle(PuzzleTheme.Ledges).build(new AleaRNG(seed), room, depth, tiles, width);
}

/**
 * A 4x6 room by hand: two rows of ground, a ledge row, a trench two rows
 * deep, and a rim row with a ramp at its west end, then ground
 */
function buildHandRoom(): BuiltRoom {
  const width = 6;
  const tiles = new Uint8Array(width * 8);
  const levels: number[] = [];

  for (let y = 1; y < 7; y++) {
    tiles.fill(FloorTile.Floor, y * width + 1, y * width + 5);
  }
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 4; x++) {
      levels.push(y === 2 || y === 3 ? -1 : 0);
    }
  }
  tiles.fill(FloorTile.Ledge, 2 * width + 1, 2 * width + 5);
  tiles.fill(FloorTile.Ledge, 5 * width + 2, 5 * width + 5);
  return {
    theme: PuzzleTheme.Ledges,
    room: { x: 1, y: 1, w: 4, h: 6, entry: width + 1, exit: 6 * width + 4 },
    tiles,
    width,
    start: { player: width + 2, extra: null },
    doors: [],
    extra: { levels, ramps: [5 * width + 1] } satisfies LedgeRoom,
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

describe('the ledge puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Ledges).theme).toBe(PuzzleTheme.Ledges);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Ledges));
  }, 120_000);

  it('drops into a trench, and every cell reached leads to the exit or back to the entry', () => {
    let trenches = 0;

    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < 40; seed++) {
        const built = buildRoom(`ledge:${seed}`, depth, seed % 2 === 0);
        const { entry, exit } = built.room;
        const layout = readLedgeRoom(built);

        trenches += layout.ramps.length > 0 ? 1 : 0;
        for (const cell of floodRoom(built, entry)) {
          const onward = floodRoom(built, cell);

          expect(onward.has(exit) || onward.has(entry), `seed ${seed} cell ${cell}`).toBe(true);
        }
      }
    }
    expect(trenches).toBeGreaterThan(300);
  });

  it('hops a ledge down and never climbs it back', () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    const built = buildHandRoom();
    const width = 6;

    // South from the ground above the ledge lands in the trench, two cells on
    const above = { player: width + 2, extra: null };
    const hopped = spec.step(built, above, 2).state;

    expect(hopped.player).toBe(3 * width + 2);

    // North from the trench is refused at the ledge
    expect(spec.step(built, hopped, 0).state).toBe(hopped);

    // The ramp climbs out of the trench and back down again
    const foot = { player: 4 * width + 1, extra: null };
    const ramp = spec.step(built, foot, 2).state;

    expect(ramp.player).toBe(5 * width + 1);
    expect(spec.step(built, ramp, 0).state.player).toBe(4 * width + 1);

    // A ledge is never stood on: walking along the rim from the ramp is refused
    expect(spec.step(built, ramp, 1).state).toBe(ramp);
  });

  it('gives the board each ledge room cell its level and each ramp', () => {
    const floor = generateFloor({
      seedKey: 'ledge-ground',
      floor: 1,
      kind: DungeonKind.VictoryRoad,
      theme: PuzzleTheme.Ledges,
      foes: [{ tier: 'guard', label: 'guard' }],
    });
    const ground = readLedgeGround(floor);

    expect(floor.puzzles.length).toBeGreaterThan(0);
    expect(ground.levels.size).toBeGreaterThan(0);
    for (const level of ground.levels.values()) {
      expect(level).toBeLessThan(0);
    }
    for (const ramp of ground.ramps) {
      expect(floor.tiles[ramp]).toBe(FloorTile.Floor);
    }
  });

  it('keeps every room of real Victory Road floors inside its band, with its pieces in it', () => {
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
          expect(readLedgeRoom(puzzle.built).ramps.length, where).toBeGreaterThan(0);
        }
      }
    }
    // About 1 floor in 40 falls back to the maze; 90 floors are drawn
    expect(puzzled).toBeGreaterThanOrEqual(85);
  }, 120_000);
});
