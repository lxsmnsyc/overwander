import { describe, expect, it } from 'vitest';
import { type Direction, FloorTile, isTile } from '../../../src/data/overworld/dungeon-floors';
import { DungeonKind } from '../../../src/model/dungeon-record';
import {
  type FloorOpenings,
  type FloorWalk,
  createFloorWalk,
  findNextCell,
  findPuzzleAt,
  isWingAt,
  readRoomState,
  stepFloor,
} from '../../../src/game/dungeon/rules';
import { type Floor, generateFloor } from '../../../src/overworld/dungeon/floor';
import {
  PuzzleTheme,
  getPuzzle,
  getPuzzleThemes,
} from '../../../src/overworld/dungeon/puzzles/index';

const WAYS: Direction[] = [0, 1, 2, 3];
const SEEDS = 4;
const DEPTHS = [0, 2, 4, 6];
const STATE_CAP = 40_000;

/**
 * Themes whose rooms cannot be walked back without moving a piece, built or kept: belts and
 * currents carry the walker on, thin ice breaks, a ledge drops one way, a gate turns when
 * touched. Their back walk is not asked for; the room is still kept, which is asserted
 */
const ONE_WAY = new Set<PuzzleTheme>([
  PuzzleTheme.Gates,
  PuzzleTheme.Conveyors,
  PuzzleTheme.Cracked,
  PuzzleTheme.Ledges,
  PuzzleTheme.Currents,
]);

function drawFloor(theme: PuzzleTheme, seed: number, depth: number): Floor {
  return generateFloor({
    seedKey: `kept-${theme}-${seed}`,
    floor: depth,
    kind: DungeonKind.Lair,
    theme,
    foes: [{ tier: 'guard', label: 'guard' }],
  });
}

function openAll(floor: Floor): FloorOpenings {
  const beaten = new Set<string>();

  for (const foe of floor.foes) {
    beaten.add(foe.id);
  }
  return { beaten, fieldMoves: new Set() };
}

/** The cell outside a doorway of room `index`, where the corridor meets it, or -1 */
function findOutside(floor: Floor, index: number, doorway: number): number {
  for (const way of WAYS) {
    const next = findNextCell(floor, doorway, way);

    if (
      next >= 0 &&
      findPuzzleAt(floor, next) !== index &&
      !isTile(floor.tiles, next, FloorTile.Wall)
    ) {
      return next;
    }
  }
  return -1;
}

/** Name a walk by where it stands and what its room holds, for the search */
function nameWalk(walk: FloorWalk): string {
  return `${walk.cell}|${walk.puzzle == null ? '' : JSON.stringify(walk.puzzle.state.extra)}`;
}

/** The way from a walk to a cell outside the room, by every state the room can be in, or null */
function walkOutTo(
  start: FloorWalk,
  goal: number,
  openings: FloorOpenings,
  untouched = false,
): FloorWalk | null {
  const held = start.puzzle == null ? '' : JSON.stringify(start.puzzle.state.extra);
  const seen = new Set([nameWalk(start)]);
  let frontier: FloorWalk[] = [start];

  while (frontier.length > 0 && seen.size < STATE_CAP) {
    const next: FloorWalk[] = [];

    for (const walk of frontier) {
      if (walk.puzzle == null && walk.cell === goal) {
        return walk;
      }
      for (const way of WAYS) {
        const step = stepFloor(walk, way, openings);
        const name = nameWalk(step.walk);

        // A walk that only passes through leaves every piece where it was
        if (untouched && step.walk.puzzle != null && name.split('|')[1] !== held) {
          continue;
        }
        if (seen.has(name)) {
          continue;
        }
        seen.add(name);
        next.push(step.walk);
      }
    }
    frontier = next;
  }
  return null;
}

/** Step from outside into a doorway, whichever way the corridor meets it */
function enterDoorway(from: FloorWalk, doorway: number, openings: FloorOpenings): FloorWalk {
  for (const way of WAYS) {
    const step = stepFloor(from, way, openings);

    if (step.moved && step.walk.cell === doorway) {
      return step.walk;
    }
  }
  throw new Error(`no way into doorway ${doorway}`);
}

/** What one room's round trip found: a fault, and whether the room has no way back that moves nothing */
interface RoundTrip {
  fault: string | null;
  /** Whether the room had no way back that moves nothing */
  oneWay: boolean;
}

/** Forward by the theme's solution, back in at the exit and out at the entry, forward again */
function walkRoundTrip(floor: Floor, index: number): RoundTrip {
  const openings = openAll(floor);
  const { built, theme } = floor.puzzles[index];
  const { entry, exit } = built.room;
  const before = findOutside(floor, index, entry);
  const after = findOutside(floor, index, exit);
  const moves = getPuzzle(theme).solve(built);

  if (isWingAt(floor, index) || before < 0 || after < 0 || moves == null) {
    return { fault: null, oneWay: false };
  }

  // Forward along the theme's own solution, out of the exit
  let walk = enterDoorway({ ...createFloorWalk(floor), cell: before }, entry, openings);

  for (const move of moves) {
    walk = stepFloor(walk, move, openings).walk;
  }

  const out = walkOutTo(walk, after, openings);

  if (out == null) {
    return { fault: 'solution does not leave by the exit', oneWay: false };
  }

  // Back in at the exit: the room stands as it was left
  const inside = enterDoorway(out, exit, openings);

  expect(inside.puzzle?.state.extra).toEqual(readRoomState(out, index)?.extra);

  const back = walkOutTo(inside, before, openings, true);

  if (back == null) {
    // Keeping a room must not have closed a way back the room as built had
    const fresh = enterDoorway({ ...createFloorWalk(floor), cell: after }, exit, openings);
    const was = walkOutTo(fresh, before, openings, true) != null;

    return {
      fault: was ? 'reversible as built, not as kept' : null,
      oneWay: true,
    };
  }

  // Forward again to the exit
  const again = walkOutTo(enterDoorway(back, entry, openings), after, openings);

  return { fault: again == null ? 'no way forward again' : null, oneWay: false };
}

describe('puzzle rooms keep their state while the player stays on the floor', () => {
  for (const theme of getPuzzleThemes()) {
    it(`theme ${theme}: forward, back through the room, forward again`, () => {
      const failures: string[] = [];
      const oneWay: string[] = [];

      for (let seed = 0; seed < SEEDS; seed++) {
        for (const depth of DEPTHS) {
          const floor = drawFloor(theme, seed, depth);

          for (let index = 0; index < floor.puzzles.length; index++) {
            const trip = walkRoundTrip(floor, index);
            const name = `seed ${seed} depth ${depth} room ${index}`;

            if (trip.fault != null) {
              failures.push(`${name}: ${trip.fault}`);
            }
            if (trip.oneWay) {
              oneWay.push(name);
            }
          }
        }
      }
      if (!ONE_WAY.has(theme)) {
        expect(oneWay).toEqual([]);
      }
      expect(failures).toEqual([]);
    });
  }

  it('keeps a room as left, and starts it afresh on a new visit to the floor', () => {
    let checked = 0;

    for (const theme of getPuzzleThemes()) {
      for (let depth = 0; depth < 4; depth++) {
        const floor = drawFloor(theme, 0, depth);
        const openings = openAll(floor);

        for (const [index, puzzle] of floor.puzzles.entries()) {
          const { built } = puzzle;
          const before = findOutside(floor, index, built.room.entry);
          const moves = getPuzzle(puzzle.theme).solve(built);

          if (isWingAt(floor, index) || before < 0 || moves == null || moves.length === 0) {
            continue;
          }

          let walk = enterDoorway(
            { ...createFloorWalk(floor), cell: before },
            built.room.entry,
            openings,
          );

          // Step as far as the first move that changes the room, then go back out
          for (const move of moves) {
            walk = stepFloor(walk, move, openings).walk;
          }
          const out = walkOutTo(walk, findOutside(floor, index, built.room.exit), openings);

          if (out == null) {
            continue;
          }

          const left = readRoomState(out, index);

          expect(left).not.toBeNull();

          // The same visit: the room stands as it was left
          const same = enterDoorway(out, built.room.exit, openings);

          expect(same.puzzle?.state.extra).toEqual(left?.extra);

          // A new visit: the floor walk keeps nothing and the room is as built
          const fresh = createFloorWalk(floor);

          expect(fresh.kept.size).toBe(0);
          expect(readRoomState(fresh, index)).toBeNull();

          const entered = enterDoorway({ ...fresh, cell: before }, built.room.entry, openings);

          expect(entered.puzzle?.state.extra).toEqual(built.start.extra);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
