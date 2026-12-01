import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../src/core/alea';
import {
  canCoverOpen,
  drawDensePath,
  drawList,
  drawMaskedPath,
  drawTree,
  getDenseStraight,
  isLeaf,
  measureStraightRun,
} from '../../../src/overworld/dungeon/puzzle-tree';

describe('drawTree', () => {
  it('ends its spine at a leaf and keeps every leaf node childless', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = new AleaRNG(`tree:${seed}`);
      const spine = 2 + (seed % 6);
      const branches = seed % 4;
      const leaves = seed % 5;
      const tree = drawTree(rng, { spine, branches, leaves });
      const count = spine + branches + leaves;

      expect(tree.parent).toHaveLength(count);
      expect(tree.exit).toBe(spine - 1);
      expect(isLeaf(tree, tree.exit)).toBe(true);
      const spineNodes: number[] = [];
      for (let node = 0; node < spine; node++) {
        spineNodes.push(node);
      }
      expect(tree.path).toEqual(spineNodes);
      for (let node = spine + branches; node < count; node++) {
        expect(isLeaf(tree, node)).toBe(true);
      }

      // Every node reaches the root through its parents, so the shape is one tree
      for (let node = 0; node < count; node++) {
        let at = node;
        for (let hops = 0; at !== 0; hops++) {
          expect(hops).toBeLessThan(count);
          at = tree.parent[at];
        }
      }
    }
  });

  it('draws the same tree from the same seed', () => {
    const shape = { spine: 4, branches: 3, leaves: 3 };
    expect(drawTree(new AleaRNG('same'), shape)).toEqual(drawTree(new AleaRNG('same'), shape));
  });

  it('refuses nodes off a spine of one', () => {
    expect(() => drawTree(new AleaRNG('one'), { spine: 1, leaves: 1 })).toThrow();
  });
});

describe('drawList', () => {
  it('visits each node once, in order, ending at the exit', () => {
    const list = drawList(6);
    expect(list.path).toEqual([0, 1, 2, 3, 4, 5]);
    expect(list.exit).toBe(5);
    expect(new Set(list.path).size).toBe(6);
    for (let node = 0; node < 5; node++) {
      expect(list.children[node]).toEqual([node + 1]);
    }
    expect(isLeaf(list, 5)).toBe(true);
  });
});

/**
 * A doorway on the left side and one on the right, near the middle, that
 * the colouring allows: ends of two colours on an even count, both on
 * the corners' colour on an odd one
 */
function pickDoorways(w: number, h: number): [number, number] {
  const middle = h >> 1;
  for (const one of [middle, middle - 1]) {
    for (const two of [middle, middle - 1, middle + 1]) {
      const a = one % 2;
      const b = (w - 1 + two) % 2;
      const fits = (w * h) % 2 === 0 ? a !== b : a === 0 && b === 0;
      if (fits) {
        return [one * w, two * w + w - 1];
      }
    }
  }
  throw new Error('unreachable');
}

describe('drawDensePath', () => {
  it('covers its rectangle once, doorway to doorway, with no long straight run', () => {
    let drawn = 0;
    for (let seed = 0; seed < 60; seed++) {
      const shape = new AleaRNG(`dense:shape:${seed}`);
      const w = 6 + Math.floor(shape.random() * 15);
      const h = 6 + Math.floor(shape.random() * 15);
      const [start, end] = pickDoorways(w, h);
      const path = drawDensePath(new AleaRNG(`dense:${seed}`), w, h, start, end);
      if (!path) {
        continue;
      }
      drawn++;
      expect(path).toHaveLength(w * h);
      expect(new Set(path).size).toBe(w * h);
      expect(path[0]).toBe(start);
      expect(path[path.length - 1]).toBe(end);
      expect(measureStraightRun(path)).toBeLessThanOrEqual(getDenseStraight(w, h));
      for (let at = 1; at < path.length; at++) {
        const dx = Math.abs((path[at] % w) - (path[at - 1] % w));
        const dy = Math.abs(Math.floor(path[at] / w) - Math.floor(path[at - 1] / w));
        expect(dx + dy).toBe(1);
      }
    }
    expect(drawn).toBeGreaterThanOrEqual(57);
  });

  it('returns null when the colouring rules the ends out', () => {
    // On a 4 by 4 grid, two cells of one colour cannot be the ends of a path through all sixteen
    expect(drawDensePath(new AleaRNG('odd'), 4, 4, 0, 2)).toBeNull();
  });

  it('draws the same path from the same seed', () => {
    const one = drawDensePath(new AleaRNG('same'), 10, 8, 0, 78);
    expect(one).not.toBeNull();
    expect(drawDensePath(new AleaRNG('same'), 10, 8, 0, 78)).toEqual(one);
  });
});

describe('drawDensePath', () => {
  it('draws the same path as it did before drawMaskedPath shared its mixing', () => {
    // Taken from the version on batch/overwander
    expect(drawDensePath(new AleaRNG('pin'), 6, 5, 0, 29)).toEqual([
      0, 6, 12, 13, 19, 18, 24, 25, 26, 20, 14, 8, 7, 1, 2, 3, 4, 5, 11, 17, 23, 22, 16, 10, 9, 15,
      21, 27, 28, 29,
    ]);
  });
});

describe('drawMaskedPath', () => {
  // A 6 by 5 grid with a 2x2 pillar at columns 2 and 3, rows 1 and 2
  const w = 6;
  const h = 5;

  function createOpen(): Uint8Array {
    const open = new Uint8Array(w * h).fill(1);

    for (const cell of [8, 9, 14, 15]) {
      open[cell] = 0;
    }
    return open;
  }

  it('covers every open cell once and none of the rest, each step to a cell beside it', () => {
    const open = createOpen();

    for (let seed = 0; seed < 30; seed++) {
      const path = drawMaskedPath(new AleaRNG(`masked:${seed}`), w, h, open, 0, 29, {
        straight: 30,
      });

      expect(path, `seed ${seed}`).not.toBeNull();
      expect(new Set(path).size).toBe(26);
      expect(path?.length).toBe(26);
      expect(path?.[0]).toBe(0);
      expect(path?.at(-1)).toBe(29);
      for (const [at, cell] of (path ?? []).entries()) {
        expect(open[cell]).toBe(1);
        if (at > 0) {
          const from = (path ?? [])[at - 1];
          const across = Math.abs((cell % w) - (from % w));
          const down = Math.abs(Math.floor(cell / w) - Math.floor(from / w));

          expect(across + down).toBe(1);
        }
      }
    }
  });

  it('holds its straight-run limit', () => {
    const path = drawMaskedPath(new AleaRNG('masked:straight'), w, h, createOpen(), 0, 29, {
      straight: 5,
    });

    expect(path).not.toBeNull();
    expect(measureStraightRun(path ?? [])).toBeLessThanOrEqual(5);
  });

  it('draws the same path from the same seed', () => {
    const one = drawMaskedPath(new AleaRNG('masked:same'), w, h, createOpen(), 0, 29);

    expect(drawMaskedPath(new AleaRNG('masked:same'), w, h, createOpen(), 0, 29)).toEqual(one);
  });

  it('answers null for a dead-end cell, a wrong parity and open cells that do not join', () => {
    const open = createOpen();

    expect(canCoverOpen(w, h, open, 0, 29)).toBe(true);

    // The two ends of one colour on an even count
    expect(canCoverOpen(w, h, open, 0, 28)).toBe(false);
    expect(drawMaskedPath(new AleaRNG('masked:parity'), w, h, open, 0, 28)).toBeNull();

    // Rock round cell 7 leaves it one neighbour (cell 6): a dead end that is no doorway
    const dead = createOpen();

    for (const cell of [1, 8, 13]) {
      dead[cell] = 0;
    }
    expect(canCoverOpen(w, h, dead, 0, 29)).toBe(false);
    expect(drawMaskedPath(new AleaRNG('masked:dead'), w, h, dead, 0, 29)).toBeNull();

    // A wall of rock across the grid cuts it in two
    const split = new Uint8Array(w * h).fill(1);

    for (let y = 0; y < h; y++) {
      split[y * w + 3] = 0;
    }
    expect(canCoverOpen(w, h, split, 0, 29)).toBe(false);

    // A doorway on rock is no start
    expect(canCoverOpen(w, h, open, 8, 29)).toBe(false);
  });
});
