import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../src/core/alea';
import { placeRoom } from '../../../src/overworld/dungeon/layout';
import type { Rect } from '../../../src/overworld/dungeon/floor';

describe('placeRoom with an anchor', () => {
  it('keeps the room inside its leaf with a block of margin and draws the same random numbers when whole blocks', () => {
    for (let seed = 0; seed < 300; seed++) {
      const leaf: Rect = { x: seed % 7, y: seed % 5, w: 5 + (seed % 5), h: 5 + (seed % 4) };
      const anchor = { x: (seed * 3) % 25, y: (seed * 7) % 25 };
      const role = seed % 2 === 0 ? 'puzzle' : 'branch';
      const fine = seed % 3 !== 0;
      const plain = new AleaRNG(`layout:${seed}`);
      const anchored = new AleaRNG(`layout:${seed}`);

      placeRoom(plain, leaf, role, fine);
      const { blocks, cells } = placeRoom(anchored, leaf, role, fine, undefined, anchor);

      expect(blocks.x, `seed ${seed}`).toBeGreaterThanOrEqual(leaf.x + 1);
      expect(blocks.y, `seed ${seed}`).toBeGreaterThanOrEqual(leaf.y + 1);
      expect(blocks.x + blocks.w, `seed ${seed}`).toBeLessThanOrEqual(leaf.x + leaf.w - 1);
      expect(blocks.y + blocks.h, `seed ${seed}`).toBeLessThanOrEqual(leaf.y + leaf.h - 1);
      expect(cells.x, `seed ${seed}`).toBeGreaterThanOrEqual(blocks.x * 2);
      expect(cells.x + cells.w, `seed ${seed}`).toBeLessThanOrEqual((blocks.x + blocks.w) * 2);
      // A trimmed line draws one more number only when the size is odd, which an anchor changes, so whole-block rooms compare
      if (!fine) {
        expect(anchored.random(), `seed ${seed}`).toBe(plain.random());
      }
    }
  });
});
