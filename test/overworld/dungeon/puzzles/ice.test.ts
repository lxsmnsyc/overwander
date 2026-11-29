import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { LAIR_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
  getPuzzleThemes,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { readIcePixel } from '../../../../src/canvas/dungeon/painters/ice';
import expectPuzzleContract from './contract';

/**
 * A 6x3 room by hand, rows 1 to 3 and columns 1 to 6 of an 8-wide floor:
 * ice everywhere but the two doorways on row 2, with one rock at (4, 2)
 */
function buildHandRoom(): BuiltRoom {
  const width = 8;
  const tiles = new Uint8Array(width * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Ice, y * width + 1, y * width + 7);
  }
  tiles[2 * width + 1] = FloorTile.Floor;
  tiles[2 * width + 6] = FloorTile.Floor;
  tiles[2 * width + 4] = FloorTile.Wall;
  return {
    theme: PuzzleTheme.Ice,
    room: { x: 1, y: 1, w: 6, h: 3, entry: 2 * width + 1, exit: 2 * width + 6 },
    tiles,
    width,
    start: { player: 2 * width + 1, extra: null },
    doors: [],
    extra: null,
  };
}

describe('the ice puzzle theme', () => {
  it('is registered by the glob, and the lairs list it with the cracked and dark themes', () => {
    expect(getPuzzle(PuzzleTheme.Ice).theme).toBe(PuzzleTheme.Ice);
    expect(LAIR_THEMES).toEqual([PuzzleTheme.Ice, PuzzleTheme.Cracked, PuzzleTheme.Dark]);
    for (const theme of LAIR_THEMES) {
      expect(getPuzzleThemes()).toContain(theme);
    }
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Ice));
  }, 120_000);

  it('slides until a rock or the rim and stops on a bare doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);
    const built = buildHandRoom();
    const width = 8;
    const walk = (player: number, direction: 0 | 1 | 2 | 3): number =>
      spec.step(built, { player, extra: null }, direction).state.player;

    // East from the entry slides to the rock's west side, and the rock stops it there
    expect(walk(2 * width + 1, 1)).toBe(2 * width + 3);
    expect(walk(2 * width + 3, 1)).toBe(2 * width + 3);
    // South slides to the rim, east along the rim slides to its end
    expect(walk(2 * width + 3, 2)).toBe(3 * width + 3);
    expect(walk(3 * width + 3, 1)).toBe(3 * width + 6);
    // North onto the exit, which is not ice, stops there
    expect(walk(3 * width + 6, 0)).toBe(2 * width + 6);
    // The rim stops a slide, and a move off it stays put
    expect(walk(2 * width + 1, 3)).toBe(2 * width + 1);
  });

  it('solves the hand room through the slides', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);
    const built = buildHandRoom();
    // Up the west rim, along the north rim, and down onto the exit
    expect(spec.solve(built)).toEqual([0, 1, 2]);
  });

  it('keeps ice rooms in their band over 200 seeds at each depth, with ice and rocks in them', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);
    const width = 15;

    for (let depth = 0; depth < 8; depth++) {
      const [min, max] = spec.band(depth);
      let iced = 0;

      for (let seed = 0; seed < 200; seed++) {
        const tiles = new Uint8Array(width * 13);
        const room = { x: 2, y: 2, w: 11, h: 7, entry: 5 * width + 2, exit: 5 * width + 12 };

        for (let y = room.y; y < room.y + room.h; y++) {
          tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
        }

        const built = spec.build(new AleaRNG(`ice:${depth}:${seed}`), room, depth, tiles, width);
        const length = spec.solve(built)?.length;

        expect(length, `depth ${depth} seed ${seed}`).toBeGreaterThanOrEqual(min);
        expect(length, `depth ${depth} seed ${seed}`).toBeLessThanOrEqual(max);
        iced += tiles.includes(FloorTile.Ice) && tiles.includes(FloorTile.Wall) ? 1 : 0;
      }
      expect(iced).toBeGreaterThan(190);
    }
  }, 120_000);

  it('draws lair floors with ice rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `ice-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Lair,
        theme: PuzzleTheme.Ice,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Ice);
        expect(getPuzzle(PuzzleTheme.Ice).solve(puzzle.built)).not.toBeNull();
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a pane of ice, every pixel of it solid enough to show', () => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        expect(readIcePixel(x, y)[3]).toBeGreaterThan(150);
      }
    }
  });
});
