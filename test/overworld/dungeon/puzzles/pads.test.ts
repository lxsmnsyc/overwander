import { describe, expect, it } from 'vitest';
import { HIDEOUT_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import { FloorTile, generateFloor, isTile } from '../../../../src/overworld/dungeon/floor';
import { createFloorWalk, stepFloor } from '../../../../src/game/dungeon/rules';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
  getPuzzleThemes,
  isWing,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { readPadLinks } from '../../../../src/overworld/dungeon/puzzles/pads';
import { readPadPixel } from '../../../../src/canvas/dungeon/painters/pads';
import { cellAt, puzzleFixture } from '../../../game/dungeon/floors';
import expectPuzzleContract, { expectWingContract } from './contract';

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

  it('keeps the puzzle contract for its room-level build', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Pads));
  }, 120_000);

  it('keeps the wing contract: the floor is the wing, every kept cell is reached, no state is cut off', () => {
    expectWingContract(getPuzzle(PuzzleTheme.Pads), 200);
  }, 900_000);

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

  it('joins its rooms as a tree: one pad pair into the stairs room, dead ends off the way', () => {
    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < 200; seed++) {
        const floor = generateFloor({
          seedKey: `pads-tree:${seed}`,
          floor: depth,
          kind: 1,
          theme: PuzzleTheme.Pads,
          foes: [
            { tier: 'room', label: 'one' },
            { tier: 'horde', label: 'two' },
            depth === 7 ? { tier: 'boss', label: 'boss' } : { tier: 'guard', label: 'guard' },
          ],
          branchEnds: seed % 3 === 0 ? 'trainers' : undefined,
        });
        const where = `depth ${depth} seed ${seed}`;
        const { built } = floor.puzzles[0];
        const wing = built.room;

        expect(isWing(wing), where).toBe(true);
        if (!isWing(wing)) {
          continue;
        }

        // Which room each pad stands in, and the rooms each pair joins
        const roomAt = new Map<number, number>();

        for (const room of wing.rooms) {
          for (let y = room.y; y < room.y + room.h; y++) {
            for (let x = room.x; x < room.x + room.w; x++) {
              roomAt.set(y * floor.width + x, room.id);
            }
          }
        }

        const table = readPadLinks(built);
        const edges = new Set<string>();
        const degree = new Map<number, number>();

        for (const [pad, to] of table) {
          const one = roomAt.get(pad) ?? -1;
          const two = roomAt.get(to) ?? -1;

          expect(one, where).not.toBe(two);
          expect(table.get(to), where).toBe(pad);
          if (one < two) {
            edges.add(`${one}:${two}`);
            degree.set(one, (degree.get(one) ?? 0) + 1);
            degree.set(two, (degree.get(two) ?? 0) + 1);
          }
        }

        // A tree: one fewer pair than rooms, and the stairs room has a single pad
        expect(edges.size, where).toBe(wing.rooms.length - 1);
        expect(degree.get(1), where).toBe(1);

        // At least two dead ends off the way, each a stash or foe room or a room that leads back
        let deadEnds = 0;

        for (const room of wing.rooms) {
          deadEnds += room.id > 1 && degree.get(room.id) === 1 ? 1 : 0;
        }
        expect(deadEnds, where).toBeGreaterThanOrEqual(2);

        // The pads of a room stand apart and the way uses at least 3 pads from depth 3
        const moves = getPuzzle(PuzzleTheme.Pads).solve(built) ?? [];
        let state = built.start;
        let used = 0;

        for (const move of moves) {
          const next = getPuzzle(PuzzleTheme.Pads).step(built, state, move).state;

          used += table.has(stepCell(state.player, move, floor.width)) ? 1 : 0;
          state = next;
        }
        expect(state.player, where).toBe(wing.exit);
        expect(used, where).toBeGreaterThanOrEqual(depth >= 3 ? 3 : 1);
        for (const pad of table.keys()) {
          for (const other of table.keys()) {
            const apart =
              Math.abs((pad % floor.width) - (other % floor.width)) +
              Math.abs(Math.floor(pad / floor.width) - Math.floor(other / floor.width));

            if (pad !== other && roomAt.get(pad) === roomAt.get(other)) {
              expect(apart, where).toBeGreaterThan(1);
            }
          }
        }
      }
    }
  }, 600_000);
});

/** The cell one move from a cell of the floor */
function stepCell(cell: number, move: number, width: number): number {
  return cell + [-width, 1, width, -1][move];
}
