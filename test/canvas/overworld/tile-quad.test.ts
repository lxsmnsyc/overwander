import { describe, expect, it } from 'vitest';
import findCornerDiagonal from '../../../src/canvas/overworld/tile-quad';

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
