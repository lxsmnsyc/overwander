import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../src/core/alea';
import { getFloorShape } from '../../../src/data/overworld/dungeon-floors';
import { BlockGrid, routeCorridor } from '../../../src/overworld/dungeon/corridors';
import { findNeighbours, partitionFloor } from '../../../src/overworld/dungeon/layout';
import { type PathPlan, planFloor } from '../../../src/overworld/dungeon/plan';

const DEPTHS = 8;
const SEEDS = 300;

/** The main path's length the strategy asks for: 4 to 6 early, 8 to 10 deeper, 6 to 8 between. */
function getPathBand(depth: number): [number, number] {
  if (depth < 2) {
    return [4, 6];
  }
  return depth < 4 ? [6, 8] : [8, 10];
}

function drawPlan(depth: number, seed: number): PathPlan | null {
  const rng = new AleaRNG(`plan:${depth}:${seed}`);
  const shape = getFloorShape(depth);
  const leaves = partitionFloor(rng, shape.blocks[0], shape.blocks[1]);
  return planFloor(rng, leaves, findNeighbours(leaves), {
    shape,
    puzzles: true,
    branchPuzzle: depth >= 2,
    trainers: 2,
  });
}

/** Loops in a plan: a direct corridor between two path rooms, or a detour room off the path. */
function countPlanLoops(plan: PathPlan): number {
  // A detour's two links start one from a path room and one from the detour: count the first
  let loops = 0;
  for (const link of plan.links) {
    if (link.kind === 'loop' && link.a < plan.path.length) {
      loops++;
    }
  }
  return loops;
}

describe('the path plan', () => {
  it('keeps the main path in its depth band, gates on it, the guard last, one or two loops', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      const [min, max] = getPathBand(depth);
      let plans = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const plan = drawPlan(depth, seed);
        if (!plan) {
          continue;
        }
        plans++;
        expect(plan.path.length).toBeGreaterThanOrEqual(min);
        expect(plan.path.length).toBeLessThanOrEqual(max);
        expect(plan.rooms[plan.path[0]].role).toBe('entry');
        expect(plan.rooms[plan.path[plan.path.length - 1]].role).toBe('guard');
        let gates = 0;
        for (const room of plan.path) {
          gates += plan.rooms[room].gate ? 1 : 0;
        }
        expect(gates).toBeGreaterThanOrEqual(1);
        const loops = countPlanLoops(plan);
        expect(loops).toBeGreaterThanOrEqual(1);
        expect(loops).toBeLessThanOrEqual(2);

        // Locks and field-move blocks close branch links only
        for (const link of plan.links) {
          if (link.door) {
            expect(link.kind).toBe('branch');
          }
        }
      }
      expect(plans).toBeGreaterThan(SEEDS / 4);
    }
  });
});

describe('corridor routes', () => {
  /** Bends along a route of blocks. */
  function countBends(route: number[]): number {
    let bends = 0;
    for (let index = 2; index < route.length; index++) {
      const one = route[index - 1] - route[index - 2];
      const two = route[index] - route[index - 1];
      bends += one === two ? 0 : 1;
    }
    return bends;
  }

  it('bends far more when wandering than when straight', () => {
    const width = 30;
    const height = 20;
    const rooms = [
      { blocks: { x: 1, y: 2, w: 3, h: 3 }, cells: { x: 2, y: 4, w: 6, h: 6 } },
      { blocks: { x: 24, y: 14, w: 3, h: 3 }, cells: { x: 48, y: 28, w: 6, h: 6 } },
    ];
    let straight = 0;
    let wandering = 0;
    for (let seed = 0; seed < 100; seed++) {
      const one = routeCorridor(
        new AleaRNG(`route:${seed}`),
        new BlockGrid(width, height, rooms),
        0,
        1,
        'straight',
      );
      const two = routeCorridor(
        new AleaRNG(`route:${seed}`),
        new BlockGrid(width, height, rooms),
        0,
        1,
        'wandering',
      );
      expect(one).not.toBeNull();
      expect(two).not.toBeNull();
      straight += countBends(one ?? []);
      wandering += countBends(two ?? []);
    }
    // A straight corridor between rooms on two rows takes an L or a Z: at most two bends
    expect(straight).toBeLessThanOrEqual(200);
    expect(wandering).toBeGreaterThan(straight * 2);
  });
});
