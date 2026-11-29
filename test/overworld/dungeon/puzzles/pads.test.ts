import { describe, expect, it } from 'vitest';
import { HIDEOUT_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import { FloorTile, generateFloor, isTile } from '../../../../src/overworld/dungeon/floor';
import { SEARCH_CAP } from '../../../../src/overworld/dungeon/grid-search';
import { createFloorWalk, stepFloor } from '../../../../src/game/dungeon/rules';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
  getPuzzleThemes,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { PADS_REGRET } from '../../../../src/overworld/dungeon/puzzles/pads';
import { readPadPixel } from '../../../../src/canvas/dungeon/painters/pads';
import { cellAt, puzzleFixture } from '../../../game/dungeon/floors';
import expectPuzzleContract from './contract';
import { drawTestRoom, enterFromExit, walkRoom } from './pads-walk';

const WIDTH = 8;

/**
 * A 6x3 room by hand, rows 1 to 3 and columns 1 to 6 of an 8-wide floor: rock down column 4 cuts it
 * in two, with the doorways on row 2. Four pads in a ring: (2, 2) leads to (6, 1), which leads to
 * (3, 3), which leads to (6, 3), which leads back to (2, 2)
 */
function buildHandRoom(): BuiltRoom {
  const tiles = new Uint8Array(WIDTH * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * WIDTH + 1, y * WIDTH + 8 - 1);
    tiles[y * WIDTH + 4] = FloorTile.Wall;
  }
  // The pads: (2, 2) to (6, 1), (6, 1) back to (3, 3), (3, 3) to (6, 3)
  const pads = [2 * WIDTH + 2, WIDTH + 6, 3 * WIDTH + 3, 3 * WIDTH + 6];

  for (const cell of pads) {
    tiles[cell] = FloorTile.Pad;
  }
  return {
    theme: PuzzleTheme.Pads,
    room: { x: 1, y: 1, w: 6, h: 3, entry: 2 * WIDTH + 1, exit: 2 * WIDTH + 6 },
    tiles,
    width: WIDTH,
    start: { player: 2 * WIDTH + 1, extra: null },
    doors: [],
    extra: { links: [pads[0], pads[1], pads[1], pads[2], pads[2], pads[3], pads[3], pads[0]] },
  };
}

describe('the pads puzzle theme', () => {
  it('is registered by the glob, and the hideouts list it with conveyors and barriers', () => {
    expect(getPuzzle(PuzzleTheme.Pads).theme).toBe(PuzzleTheme.Pads);
    expect(HIDEOUT_THEMES).toEqual([PuzzleTheme.Pads, PuzzleTheme.Conveyors, PuzzleTheme.Barriers]);
    for (const theme of HIDEOUT_THEMES) {
      expect(getPuzzleThemes()).toContain(theme);
    }
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Pads));
  }, 120_000);

  it('carries the walker to the far pad on a step onto one, and landing sets nothing off', () => {
    const spec = getPuzzle(PuzzleTheme.Pads);
    const built = buildHandRoom();
    const first = spec.step(built, built.start, 1);

    // Onto the pad at (2, 2): carried to (6, 1)
    expect(first.state.player).toBe(WIDTH + 6);

    // Off the landing pad and back on: that pad leads to (3, 3)
    const off = spec.step(built, first.state, 3);

    expect(off.state.player).toBe(WIDTH + 5);
    expect(spec.step(built, off.state, 1).state.player).toBe(3 * WIDTH + 3);

    // Rock stops a step and leaves the state alone
    const stuck = { player: 3 * WIDTH + 3, extra: null };

    expect(spec.step(built, stuck, 1).state).toBe(stuck);
  });

  it('solves the hand room through its pads and the solution replays to the exit', () => {
    const spec = getPuzzle(PuzzleTheme.Pads);
    const built = buildHandRoom();
    const moves = spec.solve(built);

    expect(moves).not.toBeNull();

    let state = built.start;

    for (const move of moves ?? []) {
      state = spec.step(built, state, move).state;
    }
    expect(state.player).toBe(built.room.exit);
  });

  it('draws every room with a decision: a pad that costs steps, and no trap from either doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Pads);

    for (let depth = 0; depth < 8; depth++) {
      const [min, max] = spec.band(depth);

      for (let seed = 0; seed < 200; seed++) {
        const built = drawTestRoom(spec, depth, seed, 'pads');
        const where = `depth ${depth} seed ${seed}`;
        const walked = walkRoom(spec, built, built.start);
        const back = walkRoom(spec, built, enterFromExit(built));

        // (a) The shortest way is inside the band, and the room's states stay under the cap
        expect(walked.length, where).toBeGreaterThanOrEqual(min);
        expect(walked.length, where).toBeLessThanOrEqual(max);
        expect(spec.solve(built)?.length, where).toBe(walked.length);
        expect(walked.states, where).toBeLessThan(SEARCH_CAP);

        // (b) A wrong pad costs steps
        expect(walked.regret, where).toBeGreaterThanOrEqual(PADS_REGRET);

        // (c) From either doorway, no pad leaves the walker where neither can be reached
        expect(walked.trapped, where).toBe(0);
        expect(back.trapped, where).toBe(0);

        // The islands: the doorways cannot be walked between without a pad
        let pads = 0;

        for (let cell = 0; cell < built.tiles.length; cell++) {
          pads += isTile(built.tiles, cell, FloorTile.Pad) ? 1 : 0;
        }
        expect(pads, where).toBeGreaterThanOrEqual(3);
      }
    }
  }, 240_000);

  it('hands a landing to the walk: the walker faces on and a follower stands beside them', () => {
    const floor = puzzleFixture();
    const [puzzle] = floor.puzzles;
    const room = puzzle.built.room;
    const pads = [cellAt(14, 4), cellAt(16, 6)];

    // A rock column at x = 15 cuts the room, with a pad on each side linked to the other
    for (let y = 2; y <= 6; y++) {
      floor.tiles[cellAt(15, y)] = FloorTile.Wall;
    }
    for (const pad of pads) {
      floor.tiles[pad] = FloorTile.Pad;
    }

    const built: BuiltRoom = {
      ...puzzle.built,
      theme: PuzzleTheme.Pads,
      tiles: floor.tiles,
      start: { player: room.entry, extra: null },
      extra: { links: [pads[0], pads[1], pads[1], pads[0]] },
    };
    const here = {
      ...createFloorWalk(floor),
      cell: room.entry,
      puzzle: { index: 0, state: built.start },
      floor: { ...floor, puzzles: [{ ...puzzle, theme: PuzzleTheme.Pads, built }] },
    };
    const step = stepFloor(here, 1, { beaten: new Set(), fieldMoves: new Set() });

    expect(step.moved).toBe(true);
    expect(step.walk.cell).toBe(cellAt(16, 6));
    expect(step.walk.facing).toBe(1);
    // Behind the landing is the open floor beside it, not the cell the walker left
    expect(step.walk.behind).toBe(cellAt(16, 5));
  });

  it('draws hideout floors with pad rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `pads-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Hideout,
        theme: PuzzleTheme.Pads,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Pads);
        expect(getPuzzle(PuzzleTheme.Pads).solve(puzzle.built)).not.toBeNull();
        expect(isTile(puzzle.built.tiles, puzzle.built.room.entry, FloorTile.Floor)).toBe(true);
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a round pad with a clear surround', () => {
    expect(readPadPixel(8, 8)[3]).toBeGreaterThan(200);
    expect(readPadPixel(0, 0)[3]).toBe(0);
  });
});
