import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../src/core/alea';
import {
  drawDensePath,
  drawList,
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
