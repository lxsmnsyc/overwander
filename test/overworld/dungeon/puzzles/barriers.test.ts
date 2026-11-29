import { describe, expect, it } from 'vitest';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { SEARCH_CAP } from '../../../../src/overworld/dungeon/grid-search';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  BARRIERS_REGRET,
  isBarrierShut,
  isSwitchFlipped,
  readBarrierState,
  settleBarrierState,
} from '../../../../src/overworld/dungeon/puzzles/barriers';
import {
  readBarrierPixel,
  readTogglePixel,
} from '../../../../src/canvas/dungeon/painters/barriers';
import expectPuzzleContract from './contract';
import { drawTestRoom, enterFromExit, walkRoom } from './pads-walk';

const WIDTH = 9;

/**
 * A 7x3 room by hand, rows 1 to 3 and columns 1 to 7 of a 9-wide floor, the doorways on row 2.
 * Column 4 is a wall of B barriers, rows 1 to 3, and a switch stands at (3, 1). A starts open, so B
 * is shut until the switch is stepped on
 */
function buildHandRoom(): BuiltRoom {
  const tiles = new Uint8Array(WIDTH * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * WIDTH + 1, y * WIDTH + 8);
    tiles[y * WIDTH + 4] = FloorTile.BarrierB;
  }
  tiles[WIDTH + 3] = FloorTile.Toggle;
  // An A barrier on the exit side, shut once the switch is flipped
  tiles[WIDTH + 6] = FloorTile.BarrierA;
  return {
    theme: PuzzleTheme.Barriers,
    room: { x: 1, y: 1, w: 7, h: 3, entry: 2 * WIDTH + 1, exit: 2 * WIDTH + 7 },
    tiles,
    width: WIDTH,
    start: { player: 2 * WIDTH + 1, extra: { open: 0 } },
    doors: [],
    extra: null,
  };
}

describe('the barriers puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Barriers).theme).toBe(PuzzleTheme.Barriers);
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Barriers));
  }, 120_000);

  it('shuts the set that is not open and flips the sets on a switch', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);
    const built = buildHandRoom();
    const beside = { player: 2 * WIDTH + 3, extra: { open: 0 } };

    // The B barrier at (4, 2) is shut: the step goes nowhere, and the state is the one handed in
    expect(spec.step(built, beside, 1).state).toBe(beside);

    // Onto the switch at (3, 1): B opens and A shuts, and the look of every barrier changes
    const onto = spec.step(built, { player: 2 * WIDTH + 3, extra: { open: 0 } }, 0);

    expect(onto.state.player).toBe(WIDTH + 3);
    expect(readBarrierState(onto.state).open).toBe(1);
    expect(onto.changed).toContain(WIDTH + 4);
    expect(onto.changed).toContain(WIDTH + 6);
    expect(isBarrierShut(built.tiles, WIDTH + 6, 1)).toBe(true);

    // With B open the way through column 4 is free
    expect(
      spec.step(built, { player: 2 * WIDTH + 3, extra: onto.state.extra }, 1).state.player,
    ).toBe(2 * WIDTH + 4);
  });

  it('solves the hand room by the switch, and the solution replays to the exit', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);
    const built = buildHandRoom();
    const moves = spec.solve(built);

    expect(moves).not.toBeNull();
    expect(isSwitchFlipped(built)).toBe(true);

    let state = built.start;

    for (const move of moves ?? []) {
      state = spec.step(built, state, move).state;
    }
    expect(state.player).toBe(built.room.exit);
  });

  it('moves a walker standing in a barrier that shuts to the doorway, never stuck', () => {
    const built = buildHandRoom();
    // A walker on the A barrier at (6, 1) when A shuts (B open): put back on the doorway
    const inside = { player: WIDTH + 6, extra: { open: 1 } };
    const settled = settleBarrierState(built, inside);

    expect(settled.player).toBe(built.room.entry);
    expect(readBarrierState(settled).open).toBe(1);
    // A walker on open ground is left where it stands
    expect(settleBarrierState(built, { player: 2 * WIDTH + 3, extra: { open: 1 } }).player).toBe(
      2 * WIDTH + 3,
    );
  });

  it('draws every room with a decision: a switch to flip, a wrong flip that costs steps, no trap', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);

    for (let depth = 0; depth < 8; depth++) {
      const [min, max] = spec.band(depth);

      for (let seed = 0; seed < 200; seed++) {
        const built = drawTestRoom(spec, depth, seed, 'barriers');
        const where = `depth ${depth} seed ${seed}`;
        const walked = walkRoom(spec, built, built.start);
        const back = walkRoom(spec, built, enterFromExit(built));

        // (a) The shortest way is inside the band and flips a switch, within the state cap
        expect(walked.length, where).toBeGreaterThanOrEqual(min);
        expect(walked.length, where).toBeLessThanOrEqual(max);
        expect(spec.solve(built)?.length, where).toBe(walked.length);
        expect(isSwitchFlipped(built), where).toBe(true);
        expect(walked.states, where).toBeLessThan(SEARCH_CAP);

        // (b) A move that costs steps: a switch flipped at the wrong time
        expect(walked.regret, where).toBeGreaterThanOrEqual(BARRIERS_REGRET);

        // (c) From either doorway, no state leaves the walker without a way out
        expect(walked.trapped, where).toBe(0);
        expect(back.trapped, where).toBe(0);
      }
    }
  }, 240_000);

  it('draws hideout floors with barrier rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `barriers-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Hideout,
        theme: PuzzleTheme.Barriers,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Barriers);
        expect(getPuzzle(PuzzleTheme.Barriers).solve(puzzle.built)).not.toBeNull();
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a shut barrier solid, an open one as an outline and a switch round', () => {
    expect(readBarrierPixel('a', 'shut', 8, 8)[3]).toBe(255);
    expect(readBarrierPixel('a', 'open', 8, 8)[3]).toBe(0);
    expect(readBarrierPixel('a', 'open', 0, 8)[3]).toBeGreaterThan(0);
    expect(readBarrierPixel('a', 'shut', 4, 4)).not.toEqual(readBarrierPixel('b', 'shut', 4, 4));
    expect(readTogglePixel(8, 8)[3]).toBe(255);
    expect(readTogglePixel(0, 0)[3]).toBe(0);
  });
});
