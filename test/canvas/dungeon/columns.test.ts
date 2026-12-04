import { describe, expect, it } from 'vitest';
import { findColumnSolid } from '../../../src/canvas/dungeon/painters/columns';

const PALETTE = { shaft: [232, 226, 214], trim: [200, 60, 60] } as const;

/** The lowest and highest point of a solid, and how far it reaches across and down */
function readBounds(faces: readonly { points: readonly (readonly [number, number, number])[] }[]): {
  low: number;
  high: number;
  west: number;
  east: number;
  south: number;
} {
  const bounds = {
    low: Infinity,
    high: -Infinity,
    west: Infinity,
    east: -Infinity,
    south: -Infinity,
  };

  for (const face of faces) {
    for (const [across, height, down] of face.points) {
      bounds.low = Math.min(bounds.low, height);
      bounds.high = Math.max(bounds.high, height);
      bounds.west = Math.min(bounds.west, across);
      bounds.east = Math.max(bounds.east, across);
      bounds.south = Math.max(bounds.south, down);
    }
  }
  return bounds;
}

describe('a colonnade column', () => {
  it('stands free inside its own cell, from the floor up', () => {
    const solid = findColumnSolid(PALETTE, { x: 3, y: 4, base: 20, beam: 0 });
    const bounds = readBounds(solid.faces);

    expect(solid).toMatchObject({ x: 3, y: 4, base: 20 });
    expect(bounds.low).toBe(0);
    expect(bounds.high).toBeGreaterThan(0);
    expect(bounds.west).toBeGreaterThan(0);
    expect(bounds.east).toBeLessThan(1);
    expect(bounds.south).toBeLessThan(1);
  });

  it('runs its architrave to the next column of its line', () => {
    const lone = readBounds(findColumnSolid(PALETTE, { x: 0, y: 0, base: 0, beam: 0 }).faces);
    const joined = readBounds(findColumnSolid(PALETTE, { x: 0, y: 0, base: 0, beam: 2 }).faces);

    expect(joined.south).toBe(2.5);
    expect(joined.high).toBeGreaterThan(lone.high);
  });
});
