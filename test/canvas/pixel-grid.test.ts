import { afterEach, describe, expect, it } from 'vitest';
import {
  boardView,
  fitPicture,
  setBoardFlat,
  setBoardScreen,
} from '../../src/canvas/overworld/board';
import { CELL, SPRITE_STANDS, pictureWidth } from '../../src/canvas/overworld/metrics';
import {
  IDENTITY_GRID,
  bufferSize,
  createPixelGrid,
  getBattleGrid,
  getBoardGrid,
  snapToGrid,
} from '../../src/canvas/pixel-grid';

const SCALES = [0.5, 1, 2.5];
const RATIOS = [1, 2];

afterEach(() => {
  setBoardFlat(false);
  setBoardScreen(1280, 800);
});

describe('createPixelGrid', () => {
  it('answers the identity grid for a sprite pixel that has not laid out', () => {
    for (const pixel of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(createPixelGrid(pixel, { x: 10, y: 10 }, 2)).toBe(IDENTITY_GRID);
    }
  });

  it('is never finer than one device pixel and keeps a fractional size', () => {
    expect(createPixelGrid(0.2, { x: 0, y: 0 }, 1).size).toBe(1);
    expect(createPixelGrid(2.75, { x: 0, y: 0 }, 2).size).toBe(5.5);
  });

  it('brings the origin into [0, size), negative origins too', () => {
    const grid = createPixelGrid(3, { x: -7, y: 22 }, 2);

    expect(grid.size).toBe(6);
    expect(grid.originX).toBeCloseTo(4);
    expect(grid.originY).toBeCloseTo(2);
  });
});

describe('getBattleGrid', () => {
  it('scales the front pixel by the stage and the ratio, at three scales and two ratios', () => {
    for (const scale of SCALES) {
      for (const ratio of RATIOS) {
        const grid = getBattleGrid(3, { scale, offsetX: 13, offsetY: -9 }, ratio);
        const size = Math.max(1, 3 * scale * ratio);

        expect(grid.size).toBeCloseTo(size);
        expect(grid.originX).toBeGreaterThanOrEqual(0);
        expect(grid.originX).toBeLessThan(grid.size);
        expect(grid.originY).toBeGreaterThanOrEqual(0);
        expect(grid.originY).toBeLessThan(grid.size);
        // A texel edge lands on the stage's own origin
        expect((13 * ratio - grid.originX) / grid.size).toBeCloseTo(
          Math.round((13 * ratio - grid.originX) / grid.size),
        );
      }
    }
  });
});

describe('getBoardGrid', () => {
  it('sizes a texel as one sheet pixel of a size-1 species on the middle row, laid back and flat', () => {
    for (const [width, height, mode] of [
      [1280, 800, '3d'],
      [800, 1280, '2d'],
    ] as const) {
      setBoardScreen(width, height);
      expect(boardView().mode).toBe(mode);

      const placed = fitPicture(width, height);

      for (const ratio of RATIOS) {
        const grid = getBoardGrid(placed.width, { x: width / 2, y: height / 2 }, ratio);
        const magnify = placed.width / pictureWidth();

        expect(grid.size).toBeCloseTo(Math.max(1, ((CELL * magnify) / SPRITE_STANDS) * ratio));
        expect(grid.originX).toBeLessThan(grid.size);
      }
    }
  });

  it('follows the flat board setting on a wide screen', () => {
    setBoardScreen(1280, 800);
    const laidBack = getBoardGrid(fitPicture(1280, 800).width, { x: 0, y: 0 }, 1);

    setBoardFlat(true);
    setBoardScreen(1280, 800);
    expect(boardView().mode).toBe('2d');
    const flat = getBoardGrid(fitPicture(1280, 800).width, { x: 0, y: 0 }, 1);

    expect(flat.size).toBeGreaterThan(0);
    expect(laidBack.size).toBeGreaterThan(0);
  });
});

describe('snapToGrid and bufferSize', () => {
  const grid = createPixelGrid(2.5, { x: 3.3, y: 1.1 }, 2);

  it('snaps to a texel centre, and a centre snaps to itself', () => {
    for (const [x, y] of [
      [0, 0],
      [17.2, 40.9],
      [-12, 5],
    ]) {
      const [cx, cy] = snapToGrid(grid, x, y);

      expect(Math.abs(cx - x)).toBeLessThanOrEqual(grid.size / 2 + 1e-9);
      expect(Math.abs(cy - y)).toBeLessThanOrEqual(grid.size / 2 + 1e-9);
      expect(snapToGrid(grid, cx, cy)).toEqual([cx, cy]);
    }
  });

  it('covers an area with the fewest texels', () => {
    for (const [width, height] of [
      [100, 60],
      [5, 5],
      [1, 1],
    ]) {
      const buffer = bufferSize(grid, width, height);

      expect(buffer.width * grid.size).toBeGreaterThanOrEqual(width);
      expect((buffer.width - 1) * grid.size).toBeLessThan(width);
      expect(buffer.height * grid.size).toBeGreaterThanOrEqual(height);
      expect((buffer.height - 1) * grid.size).toBeLessThan(height);
    }
    expect(bufferSize(IDENTITY_GRID, 7, 3)).toEqual({ width: 7, height: 3 });
  });
});
