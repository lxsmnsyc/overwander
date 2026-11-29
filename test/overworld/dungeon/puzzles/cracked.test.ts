import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { FloorTile, generateFloor, isTile } from '../../../../src/overworld/dungeon/floor';
import { getRoomCell } from '../../../../src/overworld/dungeon/grid-search';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type CrackedState,
  hasCrackedTrap,
  hasFallen,
  readCrackedState,
} from '../../../../src/overworld/dungeon/puzzles/cracked';
import {
  type BuiltRoom,
  type PuzzleState,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { readCrackedPixel } from '../../../../src/canvas/dungeon/painters/cracked';
import expectPuzzleContract from './contract';

const WIDTH = 7;

/** A 5x3 room by hand with one cracked tile at (3, 2), the doorways at either end of row 2 */
function buildHandRoom(): BuiltRoom {
  const tiles = new Uint8Array(WIDTH * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * WIDTH + 1, y * WIDTH + 6);
  }
  tiles[2 * WIDTH + 3] = FloorTile.Cracked;
  return {
    theme: PuzzleTheme.Cracked,
    room: { x: 1, y: 1, w: 5, h: 3, entry: 2 * WIDTH + 1, exit: 2 * WIDTH + 5 },
    tiles,
    width: WIDTH,
    start: { player: 2 * WIDTH + 1, extra: { broken: [], fell: false } satisfies CrackedState },
    doors: [],
    extra: null,
  };
}

describe('the cracked puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Cracked).theme).toBe(PuzzleTheme.Cracked);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Cracked));
  }, 120_000);

  it('holds a tile once: it breaks as the walker steps off it and drops them on a second step', () => {
    const spec = getPuzzle(PuzzleTheme.Cracked);
    const built = buildHandRoom();
    const crack = 2 * WIDTH + 3;
    let state: PuzzleState = { player: 2 * WIDTH + 2, extra: built.start.extra };

    // Onto the tile it holds, and nothing is broken while the walker stands on it
    const onto = spec.step(built, state, 1);

    expect(onto.state.player).toBe(crack);
    expect(readCrackedState(onto.state).broken).toEqual([]);
    expect(onto.changed).toEqual([]);

    // Off it, the tile breaks
    const off = spec.step(built, onto.state, 1);

    state = off.state;
    expect(off.changed).toEqual([crack]);
    expect(readCrackedState(state).broken).toEqual([crack]);
    expect(hasFallen(state)).toBe(false);

    // Back onto it, the walker falls, and goes no further
    const back = spec.step(built, state, 3);

    expect(back.state.player).toBe(crack);
    expect(hasFallen(back.state)).toBe(true);
    expect(spec.step(built, back.state, 3).state).toBe(back.state);
  });

  it('is crossed once on the way through and the solution never falls', () => {
    const spec = getPuzzle(PuzzleTheme.Cracked);
    const built = buildHandRoom();
    const moves = spec.solve(built);

    expect(moves).toEqual([1, 1, 1, 1]);

    let state = built.start;

    for (const move of moves ?? []) {
      state = spec.step(built, state, move).state;
      expect(hasFallen(state)).toBe(false);
    }
    expect(state.player).toBe(built.room.exit);
  });

  it('finds a trap only where a step cannot be walked back', () => {
    const built = buildHandRoom();
    const { tiles } = built;

    // A sound corridor between the doorways, rock above and below: nothing can go wrong
    for (let x = 1; x <= 5; x++) {
      tiles[WIDTH + x] = FloorTile.Wall;
      tiles[3 * WIDTH + x] = FloorTile.Wall;
      tiles[2 * WIDTH + x] = FloorTile.Floor;
    }
    expect(hasCrackedTrap(built)).toBe(false);

    // Cracked, the only trap is a step out and back to the doorway, which is no mistake to count
    tiles.fill(FloorTile.Cracked, 2 * WIDTH + 2, 2 * WIDTH + 5);
    expect(hasCrackedTrap(built)).toBe(false);

    // A one-cell pocket above the middle tile: three steps in, the way back is a fall
    tiles[WIDTH + 3] = FloorTile.Cracked;
    expect(hasCrackedTrap(built)).toBe(true);
  });

  it('draws every room with a decision: a trap, a short way through and few sound cells', () => {
    const spec = getPuzzle(PuzzleTheme.Cracked);
    const width = 15;

    for (let depth = 0; depth < 8; depth++) {
      const [min, max] = spec.band(depth);

      for (let seed = 0; seed < 200; seed++) {
        const tiles = new Uint8Array(width * 13);
        const room = { x: 2, y: 2, w: 11, h: 7, entry: 5 * width + 2, exit: 5 * width + 12 };

        for (let y = room.y; y < room.y + room.h; y++) {
          tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
        }

        const built = spec.build(
          new AleaRNG(`cracked:${depth}:${seed}`),
          room,
          depth,
          tiles,
          width,
        );
        const where = `depth ${depth} seed ${seed}`;
        const moves = spec.solve(built);
        let cracks = 0;
        let sound = 0;

        for (let index = 0; index < room.w * room.h; index++) {
          const cell = getRoomCell(room, width, index);

          cracks += isTile(tiles, cell, FloorTile.Cracked) ? 1 : 0;
          sound += isTile(tiles, cell, FloorTile.Floor) ? 1 : 0;
        }

        // (a) The exit is reached without falling, along a way inside the band
        expect(moves?.length, where).toBeGreaterThanOrEqual(min);
        expect(moves?.length, where).toBeLessThanOrEqual(max);

        let state = built.start;

        for (const move of moves ?? []) {
          state = spec.step(built, state, move).state;
          expect(hasFallen(state), where).toBe(false);
        }
        expect(state.player, where).toBe(room.exit);

        // (b) A wrong turn costs a fall
        expect(hasCrackedTrap(built), where).toBe(true);

        // Sound floor is the two doorways and at most two islands
        expect(sound, where).toBeLessThanOrEqual(4);
        expect(cracks, where).toBeGreaterThan(10);
      }
    }
  }, 120_000);

  it('draws lair floors with cracked rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `cracked-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Lair,
        theme: PuzzleTheme.Cracked,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(getPuzzle(PuzzleTheme.Cracked).solve(puzzle.built)).not.toBeNull();
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a whole slab solid and a broken one with a clear surround', () => {
    expect(readCrackedPixel(false, 8, 8)[3]).toBeGreaterThan(200);
    expect(readCrackedPixel(true, 8, 8)[3]).toBe(255);
    expect(readCrackedPixel(true, 0, 0)[3]).toBe(0);
  });
});
