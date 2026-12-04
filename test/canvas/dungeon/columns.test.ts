import { describe, expect, it } from 'vitest';
import { findColumnSolid } from '../../../src/canvas/dungeon/painters/columns';

const PALETTE = { shaft: [232, 226, 214], trim: [200, 60, 60] } as const;

describe('a hall column', () => {
  it('runs from the floor to the top of the face it stands against', () => {
    const solid = findColumnSolid('east', PALETTE, { x: 3, y: 4, base: 20, tall: 5 });
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;

    for (const face of solid.faces) {
      for (const [, height] of face.points) {
        low = Math.min(low, height);
        high = Math.max(high, height);
      }
    }
    expect(solid).toMatchObject({ x: 3, y: 4, base: 20 });
    expect(low).toBe(0);
    expect(high).toBe(10);
  });

  it('stands out of the face on its own side, into the floor', () => {
    for (const [side, inFloor] of [
      ['east', (across: number, _down: number) => across > 1],
      ['west', (across: number, _down: number) => across < 0],
      ['south', (_across: number, down: number) => down > 1],
    ] as const) {
      const solid = findColumnSolid(side, PALETTE, { x: 0, y: 0, base: 0, tall: 3 });
      let clear = 0;
      let all = 0;

      for (const face of solid.faces) {
        for (const [across, , down] of face.points) {
          all++;
          clear += inFloor(across, down) ? 1 : 0;
        }
      }
      // More of it stands clear of the wall than inside it
      expect(clear / all, side).toBeGreaterThan(0.5);
    }
  });
});
