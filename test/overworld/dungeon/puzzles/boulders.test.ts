import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import {
  type Direction,
  FloorTile,
  generateFloor,
  isTile,
  turnBack,
} from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import { createFloorWalk, findNextCell, stepFloor } from '../../../../src/game/dungeon/rules';
import {
  type BoulderRoom,
  type BoulderState,
  assertRoomPacks,
  checkBoulderRoom,
  readBoulderRoom,
  readBoulderState,
} from '../../../../src/overworld/dungeon/puzzles/boulders';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { readMarkPixel } from '../../../../src/canvas/dungeon/painters/boulders';
import { PUZZLE_ROOM } from '../../../../src/data/overworld/dungeon-floors';
import expectPuzzleContract from './contract';

/** A room in rock with its doorways on opposite sides, as the contract test lays one */
function buildRoom(seed: string, depth: number): BuiltRoom {
  const width = 14;
  const tiles = new Uint8Array(width * 12);
  const room = { x: 2, y: 2, w: 10, h: 8, entry: 2 * width + 7, exit: 9 * width + 7 };

  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return getPuzzle(PuzzleTheme.Boulders).build(new AleaRNG(seed), room, depth, tiles, width);
}

/** A 6x4 room of plain floor with boulders placed by hand */
function buildHandRoom(boulders: number[], layout: BoulderRoom): BuiltRoom {
  const width = 8;
  const tiles = new Uint8Array(width * 6);

  for (let y = 1; y < 5; y++) {
    tiles.fill(FloorTile.Floor, y * width + 1, y * width + 7);
  }
  return {
    theme: PuzzleTheme.Boulders,
    room: { x: 1, y: 1, w: 6, h: 4, entry: width + 1, exit: 4 * width + 6 },
    tiles,
    width,
    start: { player: width + 1, extra: { boulders, filled: [] } satisfies BoulderState },
    doors: [],
    extra: layout,
  };
}

const NO_GOALS: BoulderRoom = { goal: 'pit', pits: [], switches: [], barriers: [] };

describe('the boulder puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Boulders).theme).toBe(PuzzleTheme.Boulders);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Boulders));
  }, 120_000);

  it('holds boulders, stays under the search cap and never shuts the walker in', () => {
    let held = 0;

    for (let depth = 0; depth < 8; depth++) {
      for (let seed = 0; seed < 40; seed++) {
        const built = buildRoom(`cap:${seed}`, depth);
        const checked = checkBoulderRoom(built);

        expect(checked).not.toBeNull();
        expect(checked?.open).toBe(true);
        held += readBoulderState(built, null).boulders.length > 0 ? 1 : 0;
      }
    }
    expect(held).toBeGreaterThan(300);
  }, 60_000);

  it('builds both goals: holes and switches', () => {
    const goals = new Set<string>();

    for (let seed = 0; seed < 40; seed++) {
      goals.add(readBoulderRoom(buildRoom(`goal:${seed}`, 3)).goal);
    }
    expect([...goals].sort()).toEqual(['pit', 'switch']);
  });

  it('pushes one boulder and refuses a push into rock or another boulder', () => {
    const spec = getPuzzle(PuzzleTheme.Boulders);
    const width = 8;
    const pair = buildHandRoom([width + 2, width + 3], NO_GOALS);

    // East into a boulder with another behind it
    expect(spec.step(pair, pair.start, 1).state).toBe(pair.start);

    // North from under a boulder on the top row pushes it into rock
    const below = { player: 2 * width + 2, extra: pair.start.extra };

    expect(spec.step(pair, below, 0).state).toBe(below);

    // A lone boulder moves one cell on
    const lone = buildHandRoom([width + 2], NO_GOALS);
    const pushed = spec.step(lone, lone.start, 1);

    expect(pushed.state.player).toBe(width + 2);
    expect(readBoulderState(lone, pushed.state).boulders).toEqual([width + 3]);
    expect(pushed.changed).toEqual([width + 2, width + 3]);
  });

  it('fills a hole with a boulder, which then holds the walker', () => {
    const spec = getPuzzle(PuzzleTheme.Boulders);
    const width = 8;
    const hole = width + 4;
    const built = buildHandRoom([width + 3], { ...NO_GOALS, pits: [hole] });
    const near = { player: width + 2, extra: built.start.extra };

    // The walker cannot step into an open hole
    const beside = { player: 2 * width + 4, extra: built.start.extra };

    expect(spec.step(built, beside, 0).state).toBe(beside);

    // Pushed in, the boulder is gone and the hole is floor
    const filled = spec.step(built, near, 1).state;

    expect(filled.extra).toEqual({ boulders: [], filled: [hole] });
    expect(spec.step(built, filled, 1).state.player).toBe(hole);
  });

  it('opens the barriers only while every switch is held down', () => {
    const spec = getPuzzle(PuzzleTheme.Boulders);
    const width = 8;
    const built = buildHandRoom([2 * width + 3], {
      goal: 'switch',
      pits: [],
      switches: [2 * width + 4],
      barriers: [3 * width + 6],
    });
    const shut = { player: 3 * width + 5, extra: built.start.extra };

    expect(spec.step(built, shut, 1).state).toBe(shut);

    // The push onto the switch opens the barrier, and says so
    const pushed = spec.step(built, { player: 2 * width + 2, extra: built.start.extra }, 1);

    expect(pushed.changed).toContain(3 * width + 6);

    const open = { player: 3 * width + 5, extra: pushed.state.extra };

    expect(spec.step(built, open, 1).state.player).toBe(3 * width + 6);
  });

  it('keeps the room as left when the walker leaves and comes back, and rebuilds it on a new visit', () => {
    const floor = generateFloor({
      seedKey: 'boulder-reset',
      floor: 0,
      kind: DungeonKind.VictoryRoad,
      theme: PuzzleTheme.Boulders,
      foes: [{ tier: 'guard', label: 'guard' }],
    });
    const index = floor.puzzles.findIndex((puzzle) => puzzle.theme === PuzzleTheme.Boulders);

    expect(index).toBeGreaterThanOrEqual(0);

    const { built } = floor.puzzles[index];
    const { entry } = built.room;
    const openings = { beaten: new Set<string>(), fieldMoves: new Set<never>() };
    let outward: Direction = 0;
    let found = false;

    for (const direction of [0, 1, 2, 3] as Direction[]) {
      const next = findNextCell(floor, entry, direction);
      const x = next % floor.width;
      const y = Math.floor(next / floor.width);
      const { room } = built;
      const inside = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;

      if (next >= 0 && !inside && !isTile(floor.tiles, next, FloorTile.Wall)) {
        outward = direction;
        found = true;
      }
    }
    expect(found).toBe(true);

    // Standing in the doorway with every boulder pushed somewhere else, the walker steps out
    const moved: BoulderState = { boulders: [], filled: [] };
    const inside = {
      ...createFloorWalk(floor),
      cell: entry,
      puzzle: { index, state: { player: entry, extra: moved } },
    };
    const out = stepFloor(inside, outward, openings);

    expect(out.walk.puzzle).toBeNull();

    // Walking back in finds the room as the walker left it
    const back = stepFloor(out.walk, turnBack(outward), openings);

    expect(back.walk.puzzle?.state.extra).toEqual(moved);

    // A new visit to the floor starts the room from how it was built
    const fresh = stepFloor(
      { ...createFloorWalk(floor), cell: out.walk.cell },
      turnBack(outward),
      openings,
    );

    expect(fresh.walk.puzzle?.state.extra).toEqual(built.start.extra);

    // And the same seed builds the same room
    const again = generateFloor({
      seedKey: 'boulder-reset',
      floor: 0,
      kind: DungeonKind.VictoryRoad,
      theme: PuzzleTheme.Boulders,
      foes: [{ tier: 'guard', label: 'guard' }],
    });

    expect(again.tiles).toEqual(floor.tiles);
    expect(again.puzzles[index].built.start).toEqual(built.start);
  });

  it('keeps every room of real Victory Road floors inside its band, with its pieces in it', () => {
    const spec = getPuzzle(PuzzleTheme.Boulders);
    // A broken theme sends floors to the plain maze, which has no puzzle rooms to check
    let puzzled = 0;

    for (let depth = 0; depth < 3; depth++) {
      for (let seed = 0; seed < 30; seed++) {
        const floor = generateFloor({
          seedKey: `boulders-band:${seed}`,
          floor: depth,
          kind: DungeonKind.VictoryRoad,
          theme: PuzzleTheme.Boulders,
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
          expect(readBoulderState(puzzle.built, null).boulders.length, where).toBeGreaterThan(0);
        }
      }
    }
    // About 1 floor in 40 falls back to the maze; 90 floors are drawn
    expect(puzzled).toBeGreaterThanOrEqual(85);
  }, 120_000);

  it('packs every room the floor draws: the largest puzzle room fits 7 bits a cell', () => {
    const [, wide, , tall] = PUZZLE_ROOM;

    expect(wide * tall).toBeLessThan(127);
    expect(() => {
      assertRoomPacks({ x: 0, y: 0, w: wide, h: tall, entry: 0, exit: 0 });
    }).not.toThrow();
    expect(() => {
      assertRoomPacks({ x: 0, y: 0, w: 12, h: 11, entry: 0, exit: 0 });
    }).toThrow();
  });

  it('draws a hole into its own cell: dark in the middle, clear at the cell edges, and filled apart', () => {
    for (const look of ['pit', 'pit-filled'] as const) {
      for (const [x, y] of [
        [0, 0],
        [15, 0],
        [0, 15],
        [15, 15],
        [0, 8],
        [15, 8],
      ]) {
        expect(readMarkPixel(look, x, y)[3], `${look} ${x},${y}`).toBeLessThan(80);
      }
    }
    const [red, green, blue] = readMarkPixel('pit', 8, 10);

    expect(Math.max(red, green, blue)).toBeLessThan(40);
    expect(readMarkPixel('pit-filled', 8, 10)).not.toEqual(readMarkPixel('pit', 8, 10));
    expect(readMarkPixel('switch', 8, 5)).not.toEqual(readMarkPixel('switch-held', 8, 5));
    expect(readMarkPixel('barrier-shut', 8, 7)).not.toEqual(readMarkPixel('barrier-open', 8, 7));
  });
});
