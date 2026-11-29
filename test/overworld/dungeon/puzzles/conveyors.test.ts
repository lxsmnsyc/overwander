import { describe, expect, it } from 'vitest';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { SEARCH_CAP } from '../../../../src/overworld/dungeon/grid-search';
import { createFloorWalk, stepFloor } from '../../../../src/game/dungeon/rules';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  CONVEYORS_REGRET,
  hasSpinners,
  isLaneRidden,
  readArrowDirection,
  readSpinnerFacing,
  readSpinnerTurns,
} from '../../../../src/overworld/dungeon/puzzles/conveyors';
import {
  readArrowPixel,
  readSpinnerPixel,
} from '../../../../src/canvas/dungeon/painters/conveyors';
import { cellAt, puzzleFixture } from '../../../game/dungeon/floors';
import expectPuzzleContract from './contract';
import { drawTestRoom, enterFromExit, walkRoom } from './pads-walk';

const WIDTH = 9;

/**
 * A 7x3 room by hand, rows 1 to 3 and columns 1 to 7 of a 9-wide floor, the doorways on row 2.
 * A lane of three east arrows runs along row 2 from column 2, and a lane of two north arrows runs
 * up column 6 from row 3: rock at (6, 1) ends the north lane on its last arrow
 */
function buildHandRoom(): BuiltRoom {
  const tiles = new Uint8Array(WIDTH * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * WIDTH + 1, y * WIDTH + 8);
  }
  const east = [2 * WIDTH + 2, 2 * WIDTH + 3, 2 * WIDTH + 4];
  const north = [3 * WIDTH + 6, 2 * WIDTH + 6];

  for (const cell of [...east, ...north]) {
    tiles[cell] = FloorTile.Arrow;
  }
  tiles[WIDTH + 6] = FloorTile.Wall;

  const arrows = [...east.flatMap((cell) => [cell, 1]), ...north.flatMap((cell) => [cell, 0])];

  return {
    theme: PuzzleTheme.Conveyors,
    room: { x: 1, y: 1, w: 7, h: 3, entry: 2 * WIDTH + 1, exit: 2 * WIDTH + 7 },
    tiles,
    width: WIDTH,
    start: { player: 2 * WIDTH + 1, extra: null },
    doors: [],
    extra: { arrows },
  };
}

/** A 5x3 room, rows 1 to 3 and columns 1 to 5 of a 7-wide floor, with a spinner at (3, 2) that starts pointing north */
function buildSpinnerRoom(): BuiltRoom {
  const width = 7;
  const tiles = new Uint8Array(width * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * width + 1, y * width + 6);
  }
  tiles[2 * width + 3] = FloorTile.Spinner;
  return {
    theme: PuzzleTheme.Conveyors,
    room: { x: 1, y: 1, w: 5, h: 3, entry: 2 * width + 1, exit: 2 * width + 5 },
    tiles,
    width,
    start: { player: 2 * width + 1, extra: { turns: 0 } },
    doors: [],
    extra: { arrows: [], spinners: [2 * width + 3, 3] },
  };
}

describe('the conveyors puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Conveyors).theme).toBe(PuzzleTheme.Conveyors);
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Conveyors));
  }, 120_000);

  it('carries the walker along the lane until it ends', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = buildHandRoom();
    const lane = spec.step(built, built.start, 1);

    // Onto the east lane: carried past its last arrow to the plain floor after it
    expect(lane.state.player).toBe(2 * WIDTH + 5);
    expect(readArrowDirection(built, 2 * WIDTH + 3)).toBe(1);
    expect(readArrowDirection(built, 2 * WIDTH + 1)).toBeNull();

    // From the side, a step onto the north lane carries the walker up it, and the rock at (6, 1)
    // leaves them on its last arrow
    const south = spec.step(built, lane.state, 2).state;
    const joined = spec.step(built, south, 1).state;

    expect(south.player).toBe(3 * WIDTH + 5);
    expect(joined.player).toBe(2 * WIDTH + 6);
    expect(spec.step(built, joined, 0).state).toBe(joined);
  });

  it('solves the hand room around the lane that ends at the rock', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = buildHandRoom();
    const moves = spec.solve(built);

    expect(moves).not.toBeNull();

    let state = built.start;

    for (const move of moves ?? []) {
      state = spec.step(built, state, move).state;
    }
    expect(state.player).toBe(built.room.exit);
  });

  it('draws every room with a decision: a lane to ride, one that costs steps, and no trap, and spinners in some', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    let spun = 0;

    for (let depth = 0; depth < 8; depth++) {
      const [min, max] = spec.band(depth);

      for (let seed = 0; seed < 200; seed++) {
        const built = drawTestRoom(spec, depth, seed, 'conveyors');
        const where = `depth ${depth} seed ${seed}`;
        const walked = walkRoom(spec, built, built.start);
        const back = walkRoom(spec, built, enterFromExit(built));

        // (a) The shortest way is inside the band and rides a lane, within the state cap
        expect(walked.length, where).toBeGreaterThanOrEqual(min);
        expect(walked.length, where).toBeLessThanOrEqual(max);
        expect(spec.solve(built)?.length, where).toBe(walked.length);
        expect(isLaneRidden(built), where).toBe(true);
        expect(walked.states, where).toBeLessThan(SEARCH_CAP);

        // (b) A lane that carries the walker away costs steps
        expect(walked.regret, where).toBeGreaterThanOrEqual(CONVEYORS_REGRET);

        // (c) No lane traps the walker without a way back to a doorway
        expect(walked.trapped, where).toBe(0);
        expect(back.trapped, where).toBe(0);
        spun += hasSpinners(built) ? 1 : 0;
      }
    }
    expect(spun).toBeGreaterThan(100);
  }, 240_000);

  it('sends the walker two ways from one spinner on two visits', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = buildSpinnerRoom();
    const spinner = 2 * 7 + 3;
    const from = { player: 2 * 7 + 2, extra: { turns: 0 } };

    // Pointing west, the first visit turns it to north and carries the walker up one cell
    const first = spec.step(built, from, 1);

    expect(readSpinnerFacing(built, spinner, 0)).toBe(3);
    expect(first.state.player).toBe(7 + 3);
    expect(first.changed).toEqual([spinner]);
    expect(readSpinnerFacing(built, spinner, readSpinnerTurns(first.state))).toBe(0);

    // Back to the cell before it: the second visit turns it east and carries the walker on to the exit side
    const second = spec.step(built, { player: 2 * 7 + 2, extra: first.state.extra }, 1);

    expect(second.state.player).toBe(2 * 7 + 4);
    expect(second.state.player).not.toBe(first.state.player);
    expect(hasSpinners(built)).toBe(true);
  });

  it('hands a ride to the walk: the walker faces along the lane and a follower takes its last cell', () => {
    const floor = puzzleFixture();
    const [puzzle] = floor.puzzles;
    const { room } = puzzle.built;
    const lane = [cellAt(14, 4), cellAt(15, 4)];

    for (const cell of lane) {
      floor.tiles[cell] = FloorTile.Arrow;
    }

    const built: BuiltRoom = {
      ...puzzle.built,
      theme: PuzzleTheme.Conveyors,
      tiles: floor.tiles,
      start: { player: room.entry, extra: null },
      extra: { arrows: lane.flatMap((cell) => [cell, 1]) },
    };
    const here = {
      ...createFloorWalk(floor),
      cell: room.entry,
      puzzle: { index: 0, state: built.start },
      floor: { ...floor, puzzles: [{ ...puzzle, theme: PuzzleTheme.Conveyors, built }] },
    };
    const step = stepFloor(here, 1, { beaten: new Set(), fieldMoves: new Set() });

    // Carried over both arrows to the plain floor after them
    expect(step.walk.cell).toBe(cellAt(16, 4));
    expect(step.walk.facing).toBe(1);
    expect(step.walk.behind).toBe(cellAt(15, 4));
  });

  it('draws hideout floors with conveyor rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `conveyors-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Hideout,
        theme: PuzzleTheme.Conveyors,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Conveyors);
        expect(getPuzzle(PuzzleTheme.Conveyors).solve(puzzle.built)).not.toBeNull();
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a spinner turned to its way', () => {
    expect(readSpinnerPixel(0, 8, 4)[0]).toBe(244);
    expect(readSpinnerPixel(1, 11, 8)[0]).toBe(244);
    expect(readSpinnerPixel(0, 0, 0)[3]).toBe(0);
  });

  it('paints the arrow turned to its way, on a solid plate', () => {
    // The head's tip points to the way: its row or column holds an amber pixel near the rim
    expect(readArrowPixel(0, 8, 3)[0]).toBe(250);
    expect(readArrowPixel(1, 12, 8)[0]).toBe(250);
    expect(readArrowPixel(2, 8, 12)[0]).toBe(250);
    expect(readArrowPixel(3, 3, 8)[0]).toBe(250);
    expect(readArrowPixel(0, 1, 1)[0]).toBeLessThan(100);
  });
});
