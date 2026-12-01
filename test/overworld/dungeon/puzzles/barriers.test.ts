import { describe, expect, it } from 'vitest';
import {
  type Floor,
  FloorTile,
  generateFloor,
  isTile,
} from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  type PuzzleRoomSpec,
  PuzzleTheme,
  getPuzzle,
  isWing,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  countFlips,
  countWrongPresses,
  isBarrierShut,
  readBarrierCells,
  readBarrierState,
} from '../../../../src/overworld/dungeon/puzzles/barriers';
import {
  readBarrierPixel,
  readButtonPixel,
} from '../../../../src/canvas/dungeon/painters/barriers';
import expectPuzzleContract, { expectWingContract } from './contract';

const WIDTH = 9;

/**
 * A 7x3 room by hand, rows 1 to 3 and columns 1 to 7 of a 9-wide floor, the doorways on row 2.
 * Column 4 is a wall of B barriers, rows 1 to 3, a blue button stands at (3, 1) and a red one at
 * (2, 3). A starts open, so B is shut until the blue button is stepped on
 */
function buildHandRoom(): BuiltRoom {
  const tiles = new Uint8Array(WIDTH * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * WIDTH + 1, y * WIDTH + 8);
    tiles[y * WIDTH + 4] = FloorTile.BarrierB;
  }
  tiles[WIDTH + 3] = FloorTile.ButtonB;
  tiles[3 * WIDTH + 2] = FloorTile.ButtonA;
  // An A barrier on the exit side, shut once the blue button is pressed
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

/** Seeds per depth; the file runs in about three minutes */
const SEEDS = 50;

/** Every floor cell the walker can stand on over all orders of buttons */
function walkCells(spec: PuzzleRoomSpec, built: BuiltRoom): Set<number> {
  const seen = new Set<string>([`${built.start.player}|0`]);
  const cells = new Set<number>([built.start.player]);
  const queue = [built.start];

  for (let head = 0; head < queue.length; head++) {
    for (const move of [0, 1, 2, 3] as const) {
      const { state } = spec.step(built, queue[head], move);
      const key = `${state.player}|${readBarrierState(state).open}`;

      if (!seen.has(key)) {
        seen.add(key);
        cells.add(state.player);
        queue.push(state);
      }
    }
  }
  return cells;
}

/** A wing floor of a seed, as the generator draws it */
function drawWingFloor(depth: number, seed: number): Floor {
  return generateFloor({
    seedKey: `barriers-wing:${seed}`,
    floor: depth,
    kind: seed % 2 === 0 ? DungeonKind.Hideout : DungeonKind.Lair,
    theme: PuzzleTheme.Barriers,
    foes: [
      { tier: 'room', label: 'one' },
      depth === 7 ? { tier: 'boss', label: 'boss' } : { tier: 'guard', label: 'guard' },
    ],
  });
}

describe('the barriers puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Barriers).theme).toBe(PuzzleTheme.Barriers);
  });

  it('keeps the puzzle contract for its room-level build', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Barriers));
  }, 120_000);

  it('keeps the wing contract: the floor is the wing, every kept cell is reached, the barriers cannot be walked round', () => {
    expectWingContract(getPuzzle(PuzzleTheme.Barriers), SEEDS, [
      FloorTile.BarrierA,
      FloorTile.BarrierB,
    ]);
  }, 900_000);

  it('shuts the set that is not open and swaps the sets on the button of the other colour', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);
    const built = buildHandRoom();
    const beside = { player: 2 * WIDTH + 3, extra: { open: 0 } };

    // The B barrier at (4, 2) is shut: the step goes nowhere, and the state is the one handed in
    expect(spec.step(built, beside, 1).state).toBe(beside);

    // Onto the blue button at (3, 1): B opens and A shuts, and the look of every barrier changes
    const onto = spec.step(built, { player: 2 * WIDTH + 3, extra: { open: 0 } }, 0);

    expect(onto.state.player).toBe(WIDTH + 3);
    expect(readBarrierState(onto.state).open).toBe(1);
    expect(onto.changed).toContain(WIDTH + 4);
    expect(onto.changed).toContain(WIDTH + 6);
    expect(isBarrierShut(built.tiles, WIDTH + 6, 1)).toBe(true);

    // Stepping off the blue button and on again changes nothing: it is pressed, not a toggle
    const off = spec.step(built, onto.state, 2);
    const again = spec.step(built, off.state, 0);

    expect(readBarrierState(again.state).open).toBe(1);
    expect(again.changed).toEqual([]);

    // With B open the way through column 4 is free
    expect(
      spec.step(built, { player: 2 * WIDTH + 3, extra: onto.state.extra }, 1).state.player,
    ).toBe(2 * WIDTH + 4);

    // The red button at (2, 3) opens A and shuts B again; with A open it does nothing
    const red = spec.step(built, { player: 2 * WIDTH + 2, extra: { open: 1 } }, 2);

    expect(readBarrierState(red.state).open).toBe(0);
    expect(red.changed).toContain(WIDTH + 4);

    const quiet = spec.step(built, { player: 2 * WIDTH + 2, extra: { open: 0 } }, 2);

    expect(quiet.state.player).toBe(3 * WIDTH + 2);
    expect(quiet.changed).toEqual([]);
  });

  it('solves the hand room by the button, and the solution replays to the exit', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);
    const built = buildHandRoom();
    const moves = spec.solve(built);

    expect(moves).not.toBeNull();
    expect(countFlips(built)).toBe(1);

    let state = built.start;

    for (const move of moves ?? []) {
      state = spec.step(built, state, move).state;
    }
    expect(state.player).toBe(built.room.exit);
  });

  it('draws every wing so the order of buttons matters, with every room reachable', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);

    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const floor = drawWingFloor(depth, seed);
        const where = `depth ${depth} seed ${seed}`;
        const [{ built }] = floor.puzzles;
        const wing = built.room;

        if (!isWing(wing)) {
          throw new Error(`${where}: not a wing`);
        }

        // The way is solved by the theme's own moves and flips a press that changes the set from the start, two from depth 3
        const moves = spec.solve(built);

        expect(moves, where).not.toBeNull();
        expect(countFlips(built), where).toBeGreaterThanOrEqual(depth >= 3 ? 2 : 1);

        // The barriers stand in corridors, never inside a room
        const barriers = readBarrierCells(built);
        const sets = new Set<string>();

        for (const cell of barriers) {
          sets.add(isTile(built.tiles, cell, FloorTile.BarrierA) ? 'a' : 'b');
        }

        expect(sets.has('b'), where).toBe(true);
        for (const cell of barriers) {
          for (const room of wing.rooms) {
            const x = cell % floor.width;
            const y = Math.floor(cell / floor.width);

            expect(
              x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h,
              where,
            ).toBe(false);
          }
        }

        // From depth 3 both sets are used, the way has fewer presses than barriers, and a press can be wrong
        if (depth >= 3) {
          const order: number[] = [];
          let state = built.start;

          for (const move of moves ?? []) {
            state = spec.step(built, state, move).state;
            if (barriers.includes(state.player) && !order.includes(state.player)) {
              order.push(state.player);
            }
          }

          // The sets the way needs, in order: a change from the one held is a press, a repeat is not
          let held = 'a';
          let changes = 0;

          for (const cell of order) {
            const set = isTile(built.tiles, cell, FloorTile.BarrierA) ? 'a' : 'b';

            changes += set === held ? 0 : 1;
            held = set;
          }
          expect(sets.has('a'), where).toBe(true);
          expect(changes, where).toBeLessThan(order.length);
          expect(countWrongPresses(built), where).toBeGreaterThanOrEqual(1);
        }

        // Some order of buttons enters every room, and reaches every stash and foe
        const reached = walkCells(spec, built);

        for (const room of wing.rooms) {
          let entered = false;

          for (let y = room.y; y < room.y + room.h; y++) {
            for (let x = room.x; x < room.x + room.w; x++) {
              entered ||= reached.has(y * floor.width + x);
            }
          }
          expect(entered, `${where}: room ${room.id} is never entered`).toBe(true);
          for (const cell of room.keep) {
            expect(reached.has(cell), `${where}: kept cell ${cell} is never reached`).toBe(true);
          }
        }
      }
    }
  }, 600_000);

  it('keeps at most a third of the shortest way in corridors, the rooms standing close together', () => {
    const spec = getPuzzle(PuzzleTheme.Barriers);

    for (let depth = 0; depth < 8; depth++) {
      let share = 0;

      for (let seed = 0; seed < 15; seed++) {
        const floor = drawWingFloor(depth, seed);
        const [{ built }] = floor.puzzles;
        let state = built.start;
        let outside = 0;
        const moves = spec.solve(built) ?? [];

        expect(moves.length, `depth ${depth} seed ${seed}`).toBeGreaterThan(0);

        // A move is in a corridor when it ends outside every room of the floor
        for (const move of moves) {
          state = spec.step(built, state, move).state;
          const x = state.player % floor.width;
          const y = Math.floor(state.player / floor.width);
          const inside = floor.rooms.some(
            (room) => x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h,
          );

          outside += inside ? 0 : 1;
        }
        share += outside / moves.length;
      }
      expect(share / 15, `depth ${depth}`).toBeLessThanOrEqual(1 / 3);
    }
  });

  it('draws hideout floors as a wing of barrier rooms that solves', () => {
    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `barriers-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Hideout,
        theme: PuzzleTheme.Barriers,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      expect(floor.puzzles).toHaveLength(1);
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Barriers);
        expect(getPuzzle(PuzzleTheme.Barriers).solve(puzzle.built)).not.toBeNull();
      }
    }
  });

  it('paints a shut barrier solid, an open one as an outline and a button round, sunk once pressed', () => {
    expect(readBarrierPixel('a', 'shut', 8, 8)[3]).toBe(255);
    expect(readBarrierPixel('a', 'open', 8, 8)[3]).toBe(0);
    expect(readBarrierPixel('a', 'open', 0, 8)[3]).toBeGreaterThan(0);
    expect(readBarrierPixel('a', 'shut', 4, 4)).not.toEqual(readBarrierPixel('b', 'shut', 4, 4));
    expect(readButtonPixel('a', 'live', 8, 8)[3]).toBe(255);
    expect(readButtonPixel('a', 'live', 0, 0)[3]).toBe(0);
    expect(readButtonPixel('a', 'live', 8, 8)).not.toEqual(readButtonPixel('a', 'pressed', 8, 8));
    expect(readButtonPixel('a', 'live', 8, 8)).not.toEqual(readButtonPixel('b', 'live', 8, 8));
  });
});
