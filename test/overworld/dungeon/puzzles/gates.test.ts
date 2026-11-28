import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import { SEARCH_CAP, enterByExit } from '../../../../src/overworld/dungeon/grid-search';
import {
  type GateRoom,
  type GateState,
  checkGateRoom,
  readGateRoom,
} from '../../../../src/overworld/dungeon/puzzles/gates';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import expectPuzzleContract from './contract';

/** A room in rock with its doorways on opposite sides, as the contract test lays one */
function buildRoom(seed: string, depth: number, across: boolean): BuiltRoom {
  const width = 15;
  const tiles = new Uint8Array(width * 12);
  const room = across
    ? { x: 2, y: 2, w: 11, h: 7, entry: 5 * width + 2, exit: 5 * width + 12 }
    : { x: 2, y: 2, w: 10, h: 8, entry: 2 * width + 7, exit: 9 * width + 7 };

  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return getPuzzle(PuzzleTheme.Gates).build(new AleaRNG(seed), room, depth, tiles, width);
}

/** A 5x5 room with one turnstile in its middle, arms east and west */
function buildHandRoom(): BuiltRoom {
  const width = 7;
  const tiles = new Uint8Array(width * 7);

  for (let y = 1; y < 6; y++) {
    tiles.fill(FloorTile.Floor, y * width + 1, y * width + 6);
  }

  const pivot = 3 * width + 3;

  tiles[pivot] = FloorTile.Gate;
  return {
    theme: PuzzleTheme.Gates,
    room: { x: 1, y: 1, w: 5, h: 5, entry: width + 1, exit: 5 * width + 5 },
    tiles,
    width,
    start: { player: width + 1, extra: { turns: [0] } satisfies GateState },
    doors: [],
    extra: { gates: [{ pivot, arms: [1, 3] }] } satisfies GateRoom,
  };
}

describe('the rotating gate puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Gates).theme).toBe(PuzzleTheme.Gates);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Gates));
  }, 120_000);

  it('holds gates, keeps its turn states under the search cap and never shuts the walker in', () => {
    let held = 0;

    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < 40; seed++) {
        const built = buildRoom(`cap:${seed}`, depth, seed % 2 === 0);
        const checked = checkGateRoom(built);

        expect(checked).not.toBeNull();
        expect(checked?.states).toBeLessThan(SEARCH_CAP);
        expect(checked?.open).toBe(true);
        held += readGateRoom(built).gates.length > 0 ? 1 : 0;
      }
    }
    expect(held).toBeGreaterThan(300);
  });

  it('turns a gate a quarter turn when an arm is pushed from the side', () => {
    const spec = getPuzzle(PuzzleTheme.Gates);
    const built = buildHandRoom();
    const width = 7;

    // From the cell above the west arm, south into it: the gate turns back a quarter
    const pushed = spec.step(built, { player: 2 * width + 2, extra: { turns: [0] } }, 2);

    expect(pushed.state.player).toBe(3 * width + 2);
    expect(pushed.state.extra).toEqual({ turns: [3] });
    expect(pushed.changed).toContain(3 * width + 3);
  });

  it('refuses a push along an arm, into the post, or into rock', () => {
    const spec = getPuzzle(PuzzleTheme.Gates);
    const built = buildHandRoom();
    const width = 7;

    // East along the west arm
    const along = { player: 3 * width + 1, extra: { turns: [0] } };

    expect(spec.step(built, along, 1).state).toBe(along);

    // Into the post
    const post = { player: 2 * width + 3, extra: { turns: [0] } };

    expect(spec.step(built, post, 2).state).toBe(post);

    // The west arm would swing onto rock
    const tiles = new Uint8Array(built.tiles);

    tiles[4 * width + 3] = FloorTile.Wall;

    const walled = { ...built, tiles };
    const blocked = { player: 2 * width + 2, extra: { turns: [0] } };

    expect(spec.step(walled, blocked, 2).state).toBe(blocked);
  });

  it('keeps every room of real Victory Road floors inside its band, with its pieces in it', () => {
    const spec = getPuzzle(PuzzleTheme.Gates);
    // A broken theme sends floors to the plain maze, which has no puzzle rooms to check
    let puzzled = 0;

    for (let depth = 0; depth < 3; depth++) {
      for (let seed = 0; seed < 30; seed++) {
        const floor = generateFloor({
          seedKey: `gates-band:${seed}`,
          floor: depth,
          kind: DungeonKind.VictoryRoad,
          theme: PuzzleTheme.Gates,
          foes: [
            { tier: 'room', label: 'ace' },
            { tier: 'guard', label: 'guard' },
          ],
        });
        const [min, max] = spec.band(depth);

        puzzled += floor.puzzles.length > 0 ? 1 : 0;
        for (const puzzle of floor.puzzles) {
          const moves = spec.solve(puzzle.built);
          const where = `depth ${depth} seed ${seed} room ${puzzle.room}`;

          expect(moves, where).not.toBeNull();
          expect(moves?.length, where).toBeGreaterThanOrEqual(min);
          expect(moves?.length, where).toBeLessThanOrEqual(max);
          expect(readGateRoom(puzzle.built).gates.length, where).toBeGreaterThan(0);
        }
      }
    }
    // About 1 floor in 40 falls back to the maze; 90 floors are drawn
    expect(puzzled).toBeGreaterThanOrEqual(85);
  }, 120_000);

  describe('refuses a turn', () => {
    const spec = getPuzzle(PuzzleTheme.Gates);
    const width = 7;
    // From above the west arm, south into it: the west arm swings to the south, the east to the north
    const pusher = { player: 2 * width + 2, extra: { turns: [0, 0] } };

    /** The hand room with a change made to it */
    function changeRoom(change: (built: BuiltRoom) => BuiltRoom): BuiltRoom {
      return change(buildHandRoom());
    }

    it('that turns when nothing is in the way', () => {
      expect(spec.step(buildHandRoom(), { ...pusher, extra: { turns: [0] } }, 2).state.player).toBe(
        3 * width + 2,
      );
    });

    it('when an arm would sweep through rock', () => {
      const built = changeRoom((room) => {
        const tiles = new Uint8Array(room.tiles);

        tiles[4 * width + 2] = FloorTile.Wall;
        return { ...room, tiles };
      });
      const state = { ...pusher, extra: { turns: [0] } };

      expect(spec.step(built, state, 2).state).toBe(state);
    });

    it('when an arm would land where the walker steps, the only way one sweeps through the walker', () => {
      // West and north arms: the north arm swings west, through the walker's corner and onto the cell they step into
      const built = changeRoom((room) => ({
        ...room,
        extra: { gates: [{ pivot: 3 * width + 3, arms: [0, 3] }] } satisfies GateRoom,
      }));
      const state = { ...pusher, extra: { turns: [0] } };

      expect(spec.step(built, state, 2).state).toBe(state);
    });

    it('when an arm would land on another gate', () => {
      const built = changeRoom((room) => ({
        ...room,
        extra: {
          gates: [
            { pivot: 3 * width + 3, arms: [1, 3] },
            { pivot: width + 3, arms: [2] },
          ],
        } satisfies GateRoom,
      }));

      expect(spec.step(built, pusher, 2).state).toBe(pusher);
    });

    it('when an arm would sweep through another gate', () => {
      const built = changeRoom((room) => ({
        ...room,
        extra: {
          gates: [
            { pivot: 3 * width + 3, arms: [1, 3] },
            { pivot: 2 * width + 5, arms: [3] },
          ],
        } satisfies GateRoom,
      }));

      expect(spec.step(built, pusher, 2).state).toBe(pusher);
    });

    it('when an arm would land on a doorway', () => {
      const built = changeRoom((room) => ({
        ...room,
        room: { ...room.room, exit: 4 * width + 3 },
      }));
      const state = { ...pusher, extra: { turns: [0] } };

      expect(spec.step(built, state, 2).state).toBe(state);
    });

    it('when an arm would sweep through a doorway', () => {
      const built = changeRoom((room) => ({
        ...room,
        room: { ...room.room, exit: 4 * width + 2 },
      }));
      const state = { ...pusher, extra: { turns: [0] } };

      expect(spec.step(built, state, 2).state).toBe(state);
    });
  });

  it('never shuts in a walker who enters by the exit', () => {
    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < 20; seed++) {
        const built = buildRoom(`exit:${seed}`, depth, seed % 2 === 0);
        const back = checkGateRoom(enterByExit(built));

        expect(back?.open, `depth ${depth} seed ${seed}`).toBe(true);
      }
    }
  });
});
