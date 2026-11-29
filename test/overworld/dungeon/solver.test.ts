import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../src/core/alea';
import { type Floor, type FloorPuzzle, FloorTile } from '../../../src/overworld/dungeon/floor';
import { PuzzleTheme, getPuzzle } from '../../../src/overworld/dungeon/puzzles/index';
import { checkFloor } from '../../../src/overworld/dungeon/solver';

/**
 * A floor drawn in blocks of 2x2 cells, so its rock is always paired. `#` rock, `.` floor,
 * `E` the entry and `S` the stairs (each at its block's top-left cell), `B` a field-move block,
 * `D` a lock and `K` its key, `P` a gate puzzle room, `i` its entry block (top-left cell) and
 * `o` its exit block (top-right cell).
 */
function drawFloor(rows: string[]): Floor {
  const width = rows[0].length * 2;
  const height = rows.length * 2;
  const tiles = new Uint8Array(width * height);
  const floor: Floor = {
    id: 'drawn:0',
    width,
    height,
    tiles,
    entry: -1,
    stairs: -1,
    rooms: [],
    foes: [],
    stashes: [],
    puzzles: [],
    doors: [],
  };
  const lock: number[] = [];
  const rect = { x: width, y: height, w: 0, h: 0, entry: -1, exit: -1 };
  for (let by = 0; by < rows.length; by++) {
    for (let bx = 0; bx < rows[by].length; bx++) {
      const mark = rows[by][bx];
      const corner = by * 2 * width + bx * 2;
      const cells = [corner, corner + 1, corner + width, corner + width + 1];
      if (mark === '#') {
        continue;
      }
      let tile = FloorTile.Floor;
      if (mark === 'B') {
        tile = FloorTile.Block;
      } else if (mark === 'D') {
        tile = FloorTile.Door;
        lock.push(...cells);
      }
      for (const cell of cells) {
        tiles[cell] = tile;
      }
      if (mark === 'E') {
        floor.entry = corner;
      } else if (mark === 'S') {
        floor.stairs = corner;
      } else if (mark === 'K') {
        floor.doors.push({ id: 'key', kind: 'key', room: 0, cells: [corner], pair: 'lock' });
      }
      if (mark === 'P' || mark === 'i' || mark === 'o') {
        rect.x = Math.min(rect.x, bx * 2);
        rect.y = Math.min(rect.y, by * 2);
        rect.w = Math.max(rect.w, bx * 2 + 2 - rect.x);
        rect.h = Math.max(rect.h, by * 2 + 2 - rect.y);
      }
      if (mark === 'i') {
        rect.entry = corner;
      } else if (mark === 'o') {
        rect.exit = corner + 1;
      }
    }
  }
  if (lock.length > 0) {
    floor.doors.push({ id: 'lock', kind: 'lock', room: 0, cells: lock, pair: 'key' });
  }
  if (rect.entry >= 0) {
    const built = getPuzzle(PuzzleTheme.Plain).build(new AleaRNG('drawn'), rect, 0, tiles, width);
    const puzzle: FloorPuzzle = {
      room: 0,
      theme: PuzzleTheme.Plain,
      gate: true,
      built,
      solved: (state) => state.player === rect.exit,
    };
    floor.puzzles.push(puzzle);
  }
  return floor;
}

describe('checkFloor', () => {
  it('passes a gate puzzle that is the only way on', () => {
    const floor = drawFloor(['###########', '#E..iPo..S#', '###########']);
    expect(checkFloor(floor).ok).toBe(true);
  });

  it('fails a gate puzzle with a corridor round it', () => {
    const floor = drawFloor([
      '###########',
      '#.........#',
      '#.#######.#',
      '#E..iPo..S#',
      '###########',
    ]);
    expect(checkFloor(floor).ok).toBe(false);
  });

  it('passes a lock on the only way when its key lies before it', () => {
    expect(checkFloor(drawFloor(['#########', '#EK.D..S#', '#########'])).ok).toBe(true);
  });

  it('fails a lock on the only way when its key lies behind it', () => {
    expect(checkFloor(drawFloor(['#########', '#E..D.KS#', '#########'])).ok).toBe(false);
  });

  it('fails a field-move block on the main path', () => {
    expect(checkFloor(drawFloor(['#########', '#E.....S#', '#########'])).ok).toBe(true);
    expect(checkFloor(drawFloor(['#########', '#E..B..S#', '#########'])).ok).toBe(false);
  });

  it('fails one rock cell that is not in a 2x2 block of rock', () => {
    const floor = drawFloor(['######', '#E...#', '#...S#', '######']);
    expect(checkFloor(floor).ok).toBe(true);
    floor.tiles[3 * floor.width + 5] = FloorTile.Wall;
    expect(checkFloor(floor).ok).toBe(false);
  });

  it('fails stairs the walk cannot reach', () => {
    expect(checkFloor(drawFloor(['#######', '#E.#.S#', '#######'])).ok).toBe(false);
  });
});
