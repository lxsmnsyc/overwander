import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { createFloorWalk, stepFloor } from '../../../../src/game/dungeon/rules';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type Direction,
  FloorTile,
  generateFloor,
  isTile,
} from '../../../../src/overworld/dungeon/floor';
import {
  type BuiltRoom,
  type PuzzleRoomSpec,
  PuzzleTheme,
  getPuzzle,
  getPuzzleSize,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  ARROW,
  CONVEYORS_REGRET,
  ISLAND_MAX,
  drawConveyorRoom,
  findConveyorRegret,
  hasSpinners,
  mendConveyorTraps,
  readArrowDirection,
  readConveyorGrid,
  readConveyorRoom,
  readSpinnerFacing,
  readSpinnerTurns,
} from '../../../../src/overworld/dungeon/puzzles/conveyors';
import {
  readArrowPixel,
  readSpinnerPixel,
  readStopPixel,
} from '../../../../src/canvas/dungeon/painters/conveyors';
import { cellAt, puzzleFixture } from '../../../game/dungeon/floors';
import expectPuzzleContract from './contract';
import { walkRoom } from './pads-walk';

const SEEDS = 50;
const DEPTHS = 8;

/**
 * A room drawn from rows of text, in a floor two cells wider and taller than the room: `#` rock,
 * `.` floor, `s` a stop, `><^v` an arrow, `@` a spinner (its facings given in reading order),
 * `E` and `X` the doorways, which stand on the room's rim
 */
function drawHandRoom(rows: string[], facings: Direction[] = []): BuiltRoom {
  const w = rows[0].length;
  const h = rows.length;
  const width = w + 2;
  const tiles = new Uint8Array(width * (h + 2));
  const arrows: number[] = [];
  const spinners: number[] = [];
  const room = { x: 1, y: 1, w, h, entry: 0, exit: 0 };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = (y + 1) * width + x + 1;
      const mark = rows[y][x];
      const way = '^>v<'.indexOf(mark);

      tiles[cell] = mark === '#' ? FloorTile.Wall : FloorTile.Floor;
      if (mark === 'E') {
        room.entry = cell;
      } else if (mark === 'X') {
        room.exit = cell;
      } else if (mark === 's') {
        tiles[cell] = FloorTile.Stop;
      } else if (way >= 0) {
        tiles[cell] = FloorTile.Arrow;
        arrows.push(cell, way);
      } else if (mark === '@') {
        tiles[cell] = FloorTile.Spinner;
        spinners.push(cell, facings[spinners.length / 2]);
      }
    }
  }
  return {
    theme: PuzzleTheme.Conveyors,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: spinners.length === 0 ? null : { turns: 0 } },
    doors: [],
    extra: spinners.length === 0 ? { arrows } : { arrows, spinners },
  };
}

/** The floor cell of a room position in a hand room */
function at(built: BuiltRoom, x: number, y: number): number {
  return (built.room.y + y) * built.width + built.room.x + x;
}

/** A room as the floor would hand it over, in the theme's own size, built by the theme */
function drawSizedRoom(spec: PuzzleRoomSpec, depth: number, seed: number): BuiltRoom {
  const [minW, maxW, minH, maxH] = getPuzzleSize(spec);
  const shape = new AleaRNG(`conveyors:shape:${depth}:${seed}`);
  const w = minW + Math.floor(shape.random() * (maxW - minW + 1));
  const h = minH + Math.floor(shape.random() * (maxH - minH + 1));
  const width = w + 4;
  const tiles = new Uint8Array(width * (h + 4));
  const across = shape.random() < 0.5;
  const room = {
    x: 2,
    y: 2,
    w,
    h,
    entry: across ? (2 + (h >> 1)) * width + 2 : 2 * width + 2 + (w >> 1),
    exit: across ? (2 + (h >> 1)) * width + 1 + w : (1 + h) * width + 2 + (w >> 1),
  };

  for (let y = room.y; y < room.y + h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + w);
  }
  return spec.build(new AleaRNG(`conveyors:${depth}:${seed}`), room, depth, tiles, width);
}

/** Every sampled room, drawn once for the tests that read them */
const SAMPLES: { depth: number; seed: number; built: BuiltRoom }[] = [];

function readSamples(): { depth: number; seed: number; built: BuiltRoom }[] {
  if (SAMPLES.length === 0) {
    const spec = getPuzzle(PuzzleTheme.Conveyors);

    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        SAMPLES.push({ depth, seed, built: drawSizedRoom(spec, depth, seed) });
      }
    }
  }
  return SAMPLES;
}

/** Whether a floor cell throws the walker: an arrow or a spinner */
function isThrower(tiles: Uint8Array, cell: number): boolean {
  return isTile(tiles, cell, FloorTile.Arrow) || isTile(tiles, cell, FloorTile.Spinner);
}

function readOffsets(width: number): number[] {
  return [-width, 1, width, -1];
}

/** What the shortest way does: how many moves throw the walker, the longest run of plain steps, the turns after */
function replayWay(
  spec: PuzzleRoomSpec,
  built: BuiltRoom,
): { throws: number; run: number; moves: number; turned: boolean; tempting: number } {
  const moves = spec.solve(built) ?? [];
  const offsets = readOffsets(built.width);
  let state = built.start;
  let throws = 0;
  let run = 0;
  let longest = 0;
  let tempting = 0;

  for (const move of moves) {
    const thrown = isThrower(built.tiles, state.player + offsets[move]);

    throws += thrown ? 1 : 0;

    // Another arrow beside the stand is a wrong throw one step from the right one
    for (const other of [0, 1, 2, 3]) {
      tempting += other !== move && isThrower(built.tiles, state.player + offsets[other]) ? 1 : 0;
    }
    run = thrown ? 0 : run + 1;
    longest = Math.max(longest, run);
    state = spec.step(built, state, move).state;
  }
  expect(state.player).toBe(built.room.exit);
  return {
    throws,
    run: longest,
    moves: moves.length,
    turned: readSpinnerTurns(state) !== readSpinnerTurns(built.start),
    tempting,
  };
}

/**
 * The islands of a built room read off its tiles: the open cells a walker reaches by single steps
 * alone, never stepping onto an arrow or spinner. The size of the biggest, and whether the
 * entry's island holds the exit
 */
function readIslandSizes(built: BuiltRoom): { biggest: number; joined: boolean } {
  const { room, tiles, width } = built;
  const offsets = readOffsets(width);
  const seen = new Set<number>();
  let biggest = 0;
  let joined = false;

  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const start = y * width + x;

      if (seen.has(start) || isTile(tiles, start, FloorTile.Wall) || isThrower(tiles, start)) {
        continue;
      }

      const queue = [start];

      seen.add(start);
      for (let head = 0; head < queue.length; head++) {
        for (const offset of offsets) {
          const next = queue[head] + offset;
          const inside =
            next % width >= room.x &&
            next % width < room.x + room.w &&
            Math.floor(next / width) >= room.y &&
            Math.floor(next / width) < room.y + room.h;

          if (
            inside &&
            !seen.has(next) &&
            !isTile(tiles, next, FloorTile.Wall) &&
            !isThrower(tiles, next)
          ) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      biggest = Math.max(biggest, queue.length);
      joined ||= queue.includes(room.entry) && queue.includes(room.exit);
    }
  }
  return { biggest, joined };
}

describe('the conveyors puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts, with rooms of 15 to 20 cells a side', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);

    expect(spec.theme).toBe(PuzzleTheme.Conveyors);
    expect(getPuzzleSize(spec)).toEqual([15, 20, 15, 20]);
    expect(spec.tiles).toContain(FloorTile.Stop);
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Conveyors), SEEDS);
  }, 180_000);

  it('carries the walker over plain floor until rock', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = drawHandRoom(['.........', 'E>..#...X', '.........']);
    const ride = spec.step(built, built.start, 1);

    // One step onto the arrow, then over two floor cells; the rock at (4, 1) ends the ride
    expect(ride.state.player).toBe(at(built, 3, 1));
    expect(readArrowDirection(built, at(built, 1, 1))).toBe(1);
    expect(readArrowDirection(built, at(built, 2, 1))).toBeNull();

    // A step onto plain floor is one cell, and a step into rock does not move
    expect(spec.step(built, built.start, 2).state.player).toBe(at(built, 0, 2));
    expect(spec.step(built, ride.state, 1).state).toBe(ride.state);
  });

  it('ends a ride on a stop, on the rim and on a doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const stop = drawHandRoom(['.........', 'E>..s...X', '.........']);
    const rim = drawHandRoom(['.........', 'E.^......', '.......X.']);
    const door = drawHandRoom(['E........', '.>....X..', '.........']);

    // The stop is entered and held on
    expect(spec.step(stop, stop.start, 1).state.player).toBe(at(stop, 4, 1));

    // The north rim holds the ride from the arrow at (2, 1)
    expect(spec.step(rim, { player: at(rim, 1, 1), extra: null }, 1).state.player).toBe(
      at(rim, 2, 0),
    );

    // Along the row the ride would pass the exit, which holds it
    expect(spec.step(door, { player: at(door, 0, 1), extra: null }, 1).state.player).toBe(
      at(door, 6, 1),
    );
  });

  it('chains arrows: each one takes hold and sends the walker its own way', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = drawHandRoom(['E>..v....', '.........', '.........', '....s...X']);
    const ride = spec.step(built, built.start, 1);

    // East over two cells, south by the arrow at (4, 0) over two more, held by the stop
    expect(ride.state.player).toBe(at(built, 4, 3));
    expect(ride.state.extra).toEqual({ arrival: { facing: 2, behind: at(built, 4, 2) } });
  });

  it('does not stand on a ride that never ends: a ring of arrows holds the walker where the cap runs out', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = drawHandRoom(['E>v..', '.^<..', '....X']);
    const ride = spec.step(built, built.start, 1);

    expect([at(built, 1, 0), at(built, 2, 0), at(built, 2, 1), at(built, 1, 1)]).toContain(
      ride.state.player,
    );
  });

  it('sends the walker two ways from one spinner on two visits', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = drawHandRoom(['.....', 'E.@.X', '.....'], [3]);
    const spinner = at(built, 2, 1);
    const from = { player: at(built, 1, 1), extra: { turns: 0 } };

    // Pointing west, the first landing turns it to north and carries the walker up to the rim
    const first = spec.step(built, from, 1);

    expect(readSpinnerFacing(built, spinner, 0)).toBe(3);
    expect(first.state.player).toBe(at(built, 2, 0));
    expect(first.changed).toEqual([spinner]);
    expect(readSpinnerFacing(built, spinner, readSpinnerTurns(first.state))).toBe(0);

    // The second landing turns it east and carries the walker on to the exit
    const second = spec.step(built, { player: from.player, extra: first.state.extra }, 1);

    expect(second.state.player).toBe(built.room.exit);
    expect(hasSpinners(built)).toBe(true);
  });

  it('hands a ride to the walk: the walker faces along it and a follower takes its last cell', () => {
    const floor = puzzleFixture();
    const [puzzle] = floor.puzzles;
    const { room } = puzzle.built;
    const lane = [cellAt(14, 4), cellAt(15, 4)];

    for (const cell of lane) {
      floor.tiles[cell] = FloorTile.Arrow;
    }
    floor.tiles[cellAt(16, 4)] = FloorTile.Stop;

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

    // Carried over both arrows to the stop after them
    expect(step.walk.cell).toBe(cellAt(16, 4));
    expect(step.walk.facing).toBe(1);
    expect(step.walk.behind).toBe(cellAt(15, 4));
  });

  it('finds the state an arrow traps the walker in, and mends it by changing that arrow', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    const built = drawHandRoom(['.........', '...#.....', 'E.>.#...X', '...#.....', '#########']);

    // The arrow carries the walker into a pocket of rock whose only way out is that arrow
    expect(spec.solve(built)).not.toBeNull();
    expect(readConveyorRoom(built).traps).toBeGreaterThan(0);

    const grid = readConveyorGrid(built);
    const arrow = 2 * grid.w + 2;

    expect(grid.kind[arrow]).toBe(ARROW);
    expect(
      mendConveyorTraps(new AleaRNG('conveyors:mend'), grid, [arrow], null),
    ).toBeGreaterThanOrEqual(1);
    expect(readConveyorRoom(built).traps).toBe(0);
  });

  it('draws every room as a list: the one shortest way, long rides, short footing and no trap', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);
    let spun = 0;

    for (const { depth, seed, built } of readSamples()) {
      const where = `depth ${depth} seed ${seed}`;
      const [min, max] = spec.band(depth);
      const read = readConveyorRoom(built);
      const way = replayWay(spec, built);

      // (a) The shortest way is inside the band, the only one of its length, from either doorway
      expect(way.moves, where).toBeGreaterThanOrEqual(min);
      expect(way.moves, where).toBeLessThanOrEqual(max);
      expect(read.length, where).toBe(way.moves);
      expect(read.ways, where).toBe(1);

      // (b) It rides at least 3 throws, and no stretch of it is plain walking past 3 cells
      expect(way.throws, where).toBeGreaterThanOrEqual(3);
      expect(way.run, where).toBeLessThanOrEqual(3);

      // (c) Some stand on the way has a wrong arrow beside it, to throw the walker off
      expect(way.tempting, where).toBeGreaterThanOrEqual(1);

      // (d) No walk of single steps joins the doorways, and no island is big: every way between
      // islands is a ride
      const islands = readIslandSizes(built);

      expect(islands.joined, where).toBe(false);
      expect(islands.biggest, where).toBeLessThanOrEqual(ISLAND_MAX);

      // (e) A wrong throw costs steps, and no state is cut off from both doorways
      expect(findConveyorRegret(built), where).toBeGreaterThanOrEqual(CONVEYORS_REGRET);
      expect(read.traps, where).toBe(0);

      // (f) A room with spinners is solved by turning one
      if (hasSpinners(built)) {
        spun++;
        expect(way.turned, where).toBe(true);
      }
    }
    expect(spun).toBeGreaterThan(40);
  }, 120_000);

  it('never falls back to the bare room over the sampled seeds, and seldom needs a ride fewer', () => {
    let eased = 0;

    for (let depth = 0; depth < DEPTHS; depth++) {
      const rng = new AleaRNG(`conveyors:fallback:${depth}`);

      for (let seed = 0; seed < SEEDS; seed++) {
        const w = 15 + Math.floor(rng.random() * 6);
        const h = 15 + Math.floor(rng.random() * 6);
        const entry = (h >> 1) * w;
        const exit = (h >> 1) * w + w - 1;
        const drawn = drawConveyorRoom(
          new AleaRNG(`conveyors:fb:${depth}:${seed}`),
          w,
          h,
          entry,
          exit,
          depth,
        );

        expect(drawn.layout, `depth ${depth} seed ${seed}`).not.toBeNull();
        expect(drawn.tries, `depth ${depth} seed ${seed}`).toBeLessThan(900);
        eased += drawn.tries >= 300 ? 1 : 0;
      }
    }
    expect(eased).toBeLessThan(DEPTHS * SEEDS * 0.08);
  }, 120_000);

  it('is a field of arrows with 8 to 25% stops, and no ride ever runs on without end', () => {
    for (const { depth, seed, built } of readSamples()) {
      const { room, tiles, width } = built;
      let stops = 0;
      let arrows = 0;
      let cells = 0;

      for (let y = room.y; y < room.y + room.h; y++) {
        for (let x = room.x; x < room.x + room.w; x++) {
          const cell = y * width + x;

          cells++;
          stops += isTile(tiles, cell, FloorTile.Stop) ? 1 : 0;
          arrows += isThrower(tiles, cell) ? 1 : 0;
        }
      }

      const where = `depth ${depth} seed ${seed}`;

      expect(stops / cells, where).toBeGreaterThan(0.08);
      expect(stops / cells, where).toBeLessThan(0.25);
      expect(arrows / cells, where).toBeGreaterThan(0.55);
      expect(readConveyorRoom(built).loops, where).toBe(0);
    }
  });

  it('agrees with a walk of every state through the theme step', () => {
    const spec = getPuzzle(PuzzleTheme.Conveyors);

    // The same facts read off `step` itself, for a few rooms of each depth, not the search's own rules
    for (const { depth, seed, built } of readSamples()) {
      if (seed % 10 !== 0) {
        continue;
      }

      const where = `depth ${depth} seed ${seed}`;
      const walked = walkRoom(spec, built, built.start);
      const back = walkRoom(spec, built, { player: built.room.exit, extra: built.start.extra });

      expect(walked.length, where).toBe(replayWay(spec, built).moves);
      expect(walked.trapped, where).toBe(0);
      expect(back.trapped, where).toBe(0);
      expect(walked.regret, where).toBeGreaterThanOrEqual(CONVEYORS_REGRET);
    }
  }, 120_000);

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

  it('paints a stop as a rust plate with a pale square, unlike an arrow', () => {
    expect(readStopPixel(8, 8)[0]).toBe(246);
    expect(readStopPixel(0, 0)[0]).toBeLessThan(100);
    expect(readStopPixel(12, 12)[1]).toBeLessThan(100);
  });
});
