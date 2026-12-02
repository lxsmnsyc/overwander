import { describe, expect, it } from 'vitest';
import { FloorTile } from '../../../src/data/overworld/dungeon-floors';
import { generateFloor, ladderFloor } from '../../../src/overworld/dungeon/floor';
import { getPuzzleThemes } from '../../../src/overworld/dungeon/puzzles/index';
import { checkFloor } from '../../../src/overworld/dungeon/solver';
import { findThinIslands } from '../../../src/overworld/dungeon/walls';

const DEPTHS = 8;
const SEEDS = 30;

/** A theme draws 240 floors, which takes a while */
const TIMEOUT = 180_000;

/** A grid of rock with floor cut into it, from rows of `#` (rock) and `.` (floor) */
function readRows(rows: string[]): { tiles: Uint8Array; width: number; height: number } {
  const width = rows[0].length;
  const tiles = new Uint8Array(width * rows.length);
  for (const [y, row] of rows.entries()) {
    for (let x = 0; x < width; x++) {
      tiles[y * width + x] = row[x] === '#' ? FloorTile.Wall : FloorTile.Floor;
    }
  }
  return { tiles, width, height: rows.length };
}

describe('thin islands of rock', () => {
  it('finds a 2x2 block and a 2-wide strip, not a 3x3 block', () => {
    const { tiles, width, height } = readRows([
      '###########',
      '#.........#',
      '#.##..###.#',
      '#.##..###.#',
      '#.....###.#',
      '#.####....#',
      '#.####....#',
      '#.........#',
      '###########',
    ]);
    const islands = findThinIslands(tiles, width, height);
    expect(islands.map((cells) => cells.length)).toEqual([4, 8]);
  });

  it('leaves rock joined to the edge of the floor alone', () => {
    const { tiles, width, height } = readRows(['#####', '#...#', '##..#', '#####']);
    expect(findThinIslands(tiles, width, height)).toEqual([]);
  });
});

describe('dungeon walls', () => {
  const themes = [null, ...getPuzzleThemes()];

  for (const theme of themes) {
    it(
      `theme ${theme} leaves no wall block under 3x3 and every floor solvable`,
      () => {
        for (let depth = 0; depth < DEPTHS; depth++) {
          for (let seed = 0; seed < SEEDS; seed++) {
            const floor = generateFloor({
              seedKey: `walls:${seed}`,
              floor: depth,
              kind: 1 + (seed % 3),
              theme,
              foes: [
                { tier: 'room', label: 'one' },
                { tier: 'horde', label: 'two' },
                depth === DEPTHS - 1
                  ? { tier: 'boss', label: 'boss' }
                  : { tier: 'guard', label: 'guard' },
              ],
            });
            const where = `theme ${theme} depth ${depth} seed ${seed}`;
            expect(findThinIslands(floor.tiles, floor.width, floor.height), where).toEqual([]);
            expect(checkFloor(floor).ok, where).toBe(true);
          }
        }
      },
      TIMEOUT,
    );
  }

  it('leaves none on a ladder floor', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const floor = ladderFloor({
          seedKey: `walls:${seed}`,
          floor: depth,
          kind: 3,
          theme: null,
          foes: [{ tier: 'guard', label: 'guard' }],
        });
        expect(findThinIslands(floor.tiles, floor.width, floor.height)).toEqual([]);
      }
    }
  });
});
