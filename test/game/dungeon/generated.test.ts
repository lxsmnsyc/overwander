import { describe, expect, it } from 'vitest';
import type { Direction } from '../../../src/data/overworld/dungeon-floors';
import { DungeonKind } from '../../../src/model/dungeon-record';
import {
  type FloorOpenings,
  type FloorWalk,
  createFloorWalk,
  stepFloor,
} from '../../../src/game/dungeon/rules';
import { type Floor, generateFloor } from '../../../src/overworld/dungeon/floor';
import { PuzzleTheme, getPuzzle } from '../../../src/overworld/dungeon/puzzles/index';
import { getFloorGoal } from '../../../src/overworld/dungeon/solver';

const SEEDS = 50;
const DEPTHS = 8;
const WAYS: Direction[] = [0, 1, 2, 3];

function drawFloor(seed: number, depth: number): Floor {
  return generateFloor({
    seedKey: `walk-${seed}`,
    floor: depth,
    kind: seed % 2 === 0 ? DungeonKind.Hideout : DungeonKind.Lair,
    theme: seed % 5 === 0 ? null : PuzzleTheme.Plain,
    foes: [
      { tier: 'room', label: 'trainer' },
      { tier: 'horde', label: 'horde' },
      depth === DEPTHS - 1 ? { tier: 'boss', label: 'boss' } : { tier: 'guard', label: 'guard' },
    ],
  });
}

function getKey(walk: FloorWalk): string {
  return `${walk.cell}|${[...walk.keys].sort().join(',')}`;
}

/** A walk just through a puzzle room's doorway, carried to its exit by the theme's own solution */
function crossPuzzle(walk: FloorWalk, openings: FloorOpenings): FloorWalk | null {
  if (walk.puzzle == null) {
    return walk;
  }

  const { built, theme } = walk.floor.puzzles[walk.puzzle.index];

  // Entered from the exit side: this search only crosses rooms forward
  if (walk.cell !== built.room.entry) {
    return null;
  }

  const moves = getPuzzle(theme).solve(built);

  if (moves == null) {
    return null;
  }

  let at = walk;

  for (const move of moves) {
    at = stepFloor(at, move, openings).walk;
  }
  return at.cell === built.room.exit ? at : null;
}

/** Whether the walker reaches the floor's goal from its entry, every foe beaten and no field move */
function reachesGoal(floor: Floor): boolean {
  const beaten = new Set<string>();

  for (const foe of floor.foes) {
    beaten.add(foe.id);
  }

  const openings: FloorOpenings = { beaten, fieldMoves: new Set() };
  const goal = getFloorGoal(floor);
  const start = createFloorWalk(floor);
  const seen = new Set([getKey(start)]);
  const queue = [start];

  for (let index = 0; index < queue.length; index++) {
    const walk = queue[index];

    if (walk.cell === goal && walk.puzzle == null) {
      return true;
    }
    for (const way of WAYS) {
      const step = stepFloor(walk, way, openings);

      // Inside a crossed room only a step back out onto the corridor counts
      if (!step.moved || (walk.puzzle != null && step.walk.puzzle != null)) {
        continue;
      }

      const next = crossPuzzle(step.walk, openings);

      if (next == null || seen.has(getKey(next))) {
        continue;
      }
      seen.add(getKey(next));
      queue.push(next);
    }
  }
  return false;
}

describe('walking generated floors', () => {
  it('reaches the goal of every floor through stepFloor', () => {
    const missed: string[] = [];

    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        if (!reachesGoal(drawFloor(seed, depth))) {
          missed.push(`walk-${seed}:${depth}`);
        }
      }
    }
    expect(missed).toEqual([]);
  });
});
