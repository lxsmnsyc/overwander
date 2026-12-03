import { describe, expect, it } from 'vitest';
import drawTileQuad, {
  findCornerDiagonal,
  grownQuad,
  tileCorners,
} from '../../../src/canvas/overworld/tile-quad';
import type { ProjectedPoint } from '../../../src/canvas/overworld/board';

/**
 * The corners a ground tile is laid on. Both the batched layer and the
 * 2D fallback read them from here, so a board drawn either way puts its
 * tiles in the same places.
 */

/** A cell as the tilt leaves it: the far edge shorter than the near one */
const CELL: ProjectedPoint[] = [
  { x: 2, y: 0, scale: 1 },
  { x: 8, y: 0, scale: 1 },
  { x: 10, y: 10, scale: 1 },
  { x: 0, y: 10, scale: 1 },
];

describe('the corners a tile hangs from', () => {
  it('walks the corner round with the camera', () => {
    expect(tileCorners(CELL, 0).map((corner) => corner.x)).toEqual([2, 8, 10, 0]);
    expect(tileCorners(CELL, 1).map((corner) => corner.x)).toEqual([0, 2, 8, 10]);
    // A full turn is where it started
    expect(tileCorners(CELL, 4)).toEqual(tileCorners(CELL, 0));
  });

  it('takes a turn from either direction', () => {
    expect(tileCorners(CELL, -1)).toEqual(tileCorners(CELL, 3));
  });

  it('grows the quad outward from every corner, keeping the tilt', () => {
    const grown = grownQuad(CELL);

    // Each corner moves away from the middle rather than along one axis
    expect(grown[0].x).toBeLessThan(CELL[0].x);
    expect(grown[0].y).toBeLessThan(CELL[0].y);
    expect(grown[2].x).toBeGreaterThan(CELL[2].x);
    expect(grown[2].y).toBeGreaterThan(CELL[2].y);

    // The far edge is still shorter than the near one: a tile grown
    // into a parallelogram would not sit on the grid drawn under it
    const near = grown[1].x - grown[0].x;
    const far = grown[2].x - grown[3].x;

    expect(near).toBeLessThan(far);
  });

  it('grows by a hair rather than by a cell', () => {
    const grown = grownQuad(CELL);

    expect(Math.abs(grown[0].x - CELL[0].x)).toBeLessThan(0.5);
  });
});

/** Any image: the recorder never reads it */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const SHEET = {} as CanvasImageSource;

/** A context that records what a tile was drawn with */
function recorder(): { context: CanvasRenderingContext2D; draws: number[][]; clips: number } {
  const state = { draws: [] as number[][], clips: 0, matrix: [1, 0, 0, 1, 0, 0] };
  const fake = {
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    clip: () => {
      state.clips += 1;
    },
    transform: (...matrix: number[]) => {
      state.matrix = matrix;
    },
    drawImage: () => {
      state.draws.push([...state.matrix]);
    },
  };

  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    context: fake as unknown as CanvasRenderingContext2D,
    draws: state.draws,
    get clips() {
      return state.clips;
    },
  };
}

/** Where a transform puts a point of the tile */
function mapped(matrix: number[], u: number, v: number): [number, number] {
  return [matrix[0] * u + matrix[2] * v + matrix[4], matrix[1] * u + matrix[3] * v + matrix[5]];
}

describe('drawing a tile on a quad the canvas cannot take whole', () => {
  it('draws a cell on the usual tilt in one piece', () => {
    const { context, draws } = recorder();

    drawTileQuad(context, SHEET, { x: 0, y: 0 }, 16, [
      { x: 0, y: 0, scale: 1 },
      { x: 10, y: 0, scale: 1 },
      { x: 10.4, y: 10, scale: 1 },
      { x: 0, y: 10, scale: 1 },
    ]);
    expect(draws).toHaveLength(1);
  });

  it('draws a cell with one corner sunk as two triangles that reach all four corners', () => {
    // The far corner drops 12 pixels, as the lowest ground meeting it does at a wall's corner
    const corners: ProjectedPoint[] = [
      { x: 0, y: 0, scale: 1 },
      { x: 10, y: 0, scale: 1 },
      { x: 10, y: 22, scale: 1 },
      { x: 0, y: 10, scale: 1 },
    ];
    const recorded = recorder();

    drawTileQuad(recorded.context, SHEET, { x: 0, y: 0 }, 16, corners);
    expect(recorded.draws).toHaveLength(2);
    expect(recorded.clips).toBe(2);

    const [first, second] = recorded.draws;
    const near = (a: [number, number], x: number, y: number): boolean =>
      Math.abs(a[0] - x) < 1e-6 && Math.abs(a[1] - y) < 1e-6;

    expect(near(mapped(first, 0, 0), 0, 0)).toBe(true);
    expect(near(mapped(first, 1, 0), 10, 0)).toBe(true);
    expect(near(mapped(first, 0, 1), 0, 10)).toBe(true);
    expect(near(mapped(second, 1, 0), 10, 0)).toBe(true);
    expect(near(mapped(second, 1, 1), 10, 22)).toBe(true);
    expect(near(mapped(second, 0, 1), 0, 10)).toBe(true);
  });
});

describe('the diagonal a wall corner cell is split along', () => {
  it('runs through the corner that stands apart, so both halves slope', () => {
    // Corners: far left, far right, near right, near left. False splits far left to near right
    // An outside corner: only the far left stands high
    expect(findCornerDiagonal(2, 0, 0, 0)).toBe(false);
    // An inside corner: only the near right lies low
    expect(findCornerDiagonal(2, 2, 0, 2)).toBe(false);
    // The same corners the other way round
    expect(findCornerDiagonal(0, 2, 0, 0)).toBe(true);
    expect(findCornerDiagonal(2, 2, 2, 0)).toBe(true);
  });

  it('keeps the diagonal of the nearest heights everywhere else', () => {
    // A straight slope falling south: either diagonal is one plane, the old rule picks it
    expect(findCornerDiagonal(2, 2, 0, 0)).toBe(false);
    expect(findCornerDiagonal(0, 0, 0, 0)).toBe(false);
  });
});
