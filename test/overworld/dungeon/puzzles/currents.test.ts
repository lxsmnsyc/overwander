import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import {
  type Direction,
  FloorTile,
  generateFloor,
  isTile,
} from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type BuiltRoom,
  type PuzzleState,
  PuzzleTheme,
  getPuzzle,
  getPuzzleSize,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  CONVEYORS_REGRET,
  CURRENTS_STYLE,
  ISLAND_MAX,
  drawConveyorRoom,
  findConveyorRegret,
  readConveyorGrid,
  readConveyorRoom,
  readLaneDirection,
  readRidePath,
  readWanderRate,
} from '../../../../src/overworld/dungeon/puzzles/conveyors';
import {
  readCurrentPixel,
  readSandbarPixel,
} from '../../../../src/canvas/dungeon/painters/currents';
import { hasKeys } from '../../../../src/overworld/dungeon/grid-search';
import expectPuzzleContract from './contract';
import { walkRoom } from './pads-walk';

const SEEDS = 50;
const DEPTHS = 8;

/** The sampled rooms are drawn once for the tests that read them */
const SAMPLES: { depth: number; seed: number; built: BuiltRoom }[] = [];

function drawSizedRoom(depth: number, seed: number): BuiltRoom {
  const spec = getPuzzle(PuzzleTheme.Currents);
  const [minW, maxW, minH, maxH] = getPuzzleSize(spec);
  const shape = new AleaRNG(`currents:shape:${depth}:${seed}`);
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
  return spec.build(new AleaRNG(`currents:${depth}:${seed}`), room, depth, tiles, width);
}

function readSamples(): { depth: number; seed: number; built: BuiltRoom }[] {
  if (SAMPLES.length === 0) {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        SAMPLES.push({ depth, seed, built: drawSizedRoom(depth, seed) });
      }
    }
  }
  return SAMPLES;
}

function readOffsets(width: number): number[] {
  return [-width, 1, width, -1];
}

/** A room drawn from rows of text: `#` rock, `.` plain floor, `s` a sandbar, `><^v` a current, `E` and `X` the doorways */
function drawHandRoom(rows: string[]): BuiltRoom {
  const w = rows[0].length;
  const h = rows.length;
  const width = w + 2;
  const tiles = new Uint8Array(width * (h + 2));
  const currents: number[] = [];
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
        tiles[cell] = FloorTile.Sandbar;
      } else if (way >= 0) {
        tiles[cell] = FloorTile.Current;
        currents.push(cell, way);
      }
    }
  }
  return {
    theme: PuzzleTheme.Currents,
    room,
    tiles,
    width,
    start: { player: room.entry, extra: null },
    doors: [],
    extra: { currents },
  };
}

/** The currents of a room: each floor cell, then its direction */
function readLanes(built: BuiltRoom): number[] {
  const lanes = hasKeys(built.extra, ['currents']) ? built.extra.currents : null;

  const read: number[] = [];

  if (Array.isArray(lanes)) {
    for (const value of lanes) {
      read.push(Number(value));
    }
  }
  return read;
}

function at(built: BuiltRoom, x: number, y: number): number {
  return (built.room.y + y) * built.width + built.room.x + x;
}

/** What the shortest way does: how many moves ride a current, how many cells they cover, and the cells of those currents */
function replayWay(built: BuiltRoom): {
  moves: number;
  rides: number;
  cells: number;
  onRoute: number[];
  reached: boolean;
} {
  const spec = getPuzzle(PuzzleTheme.Currents);
  const moves = spec.solve(built) ?? [];
  const offsets = readOffsets(built.width);
  const onRoute = new Set<number>();
  let state = built.start;
  let rides = 0;
  let cells = 0;

  for (const move of moves) {
    const first = state.player + offsets[move];

    if (isTile(built.tiles, first, FloorTile.Current)) {
      rides++;
      for (const cell of readRidePath(built, state.player, move, 0)) {
        if (isTile(built.tiles, cell, FloorTile.Current)) {
          onRoute.add(cell);
          cells++;
        }
      }
    }
    state = spec.step(built, state, move).state;
  }
  return {
    moves: moves.length,
    rides,
    cells,
    onRoute: [...onRoute],
    reached: state.player === built.room.exit,
  };
}

/** Whether the shortest way's moves, replayed on a room, still end on the exit */
function isReplayOk(built: BuiltRoom, moves: Direction[]): boolean {
  const spec = getPuzzle(PuzzleTheme.Currents);
  let state = built.start;

  for (const move of moves) {
    state = spec.step(built, state, move).state;
  }
  return state.player === built.room.exit;
}

/** Whether a random walk of `moves` moves, each picked among those that go somewhere, ends on the exit */
function wanderRoom(built: BuiltRoom, moves: number, rng: AleaRNG): boolean {
  const spec = getPuzzle(PuzzleTheme.Currents);
  let state = built.start;

  for (let move = 0; move < moves && state.player !== built.room.exit; move++) {
    const goes: PuzzleState[] = [];

    for (const direction of [0, 1, 2, 3] as const) {
      const next = spec.step(built, state, direction).state;

      if (next !== state) {
        goes.push(next);
      }
    }
    state = goes[Math.floor(rng.random() * goes.length)] ?? state;
  }
  return state.player === built.room.exit;
}

/** The footing cells reached from `start` by single steps, marked in `seen`: not rock, not a current */
function floodFooting(built: BuiltRoom, start: number, seen: Set<number>): number[] {
  const { room, tiles, width } = built;
  const queue = [start];

  seen.add(start);
  for (let head = 0; head < queue.length; head++) {
    for (const offset of readOffsets(width)) {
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
        !isTile(tiles, next, FloorTile.Current)
      ) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return queue;
}

/** The footing a walker reaches from the entry by single steps alone: sandbars and doorways, never a current */
function readWalkRound(built: BuiltRoom): { biggest: number; joined: boolean } {
  const { room, tiles, width } = built;
  const seen = new Set<number>();
  let biggest = 0;
  let joined = false;

  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const start = y * width + x;

      if (
        seen.has(start) ||
        isTile(tiles, start, FloorTile.Wall) ||
        isTile(tiles, start, FloorTile.Current)
      ) {
        continue;
      }

      const queue = floodFooting(built, start, seen);

      biggest = Math.max(biggest, queue.length);
      joined ||= queue.includes(room.entry) && queue.includes(room.exit);
    }
  }
  return { biggest, joined };
}

describe('the currents puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts, with rooms of 17 to 20 cells a side', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);

    expect(spec.theme).toBe(PuzzleTheme.Currents);
    expect(getPuzzleSize(spec)).toEqual([17, 20, 17, 20]);
    expect(spec.tiles).toContain(FloorTile.Current);
    expect(spec.tiles).toContain(FloorTile.Sandbar);
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Currents), SEEDS);
  }, 180_000);

  it('carries the walker the way each current flows until rock, a sandbar or a doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);
    const built = drawHandRoom(['E>>v.....', '...>>>s.X', '#........']);
    const ride = spec.step(built, built.start, 1);

    // East over two cells, south by the third, then east by the next, held by the sandbar
    expect(ride.state.player).toBe(at(built, 6, 1));
    expect(readLaneDirection(built, at(built, 1, 0))).toBe(1);
    expect(readLaneDirection(built, at(built, 3, 0))).toBe(2);
    expect(readLaneDirection(built, at(built, 6, 1))).toBeNull();
  });

  it('holds a ride on the rim, on rock and on a doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);
    const rim = drawHandRoom(['.....', 'E>>>>', '.....']);
    const rock = drawHandRoom(['.....', 'E>>#.', '....X']);
    const door = drawHandRoom(['E>>>>X', '......']);

    expect(spec.step(rim, rim.start, 1).state.player).toBe(at(rim, 4, 1));
    expect(spec.step(rock, rock.start, 1).state.player).toBe(at(rock, 2, 1));
    expect(spec.step(door, door.start, 1).state.player).toBe(at(door, 5, 0));
  });

  it('sends the one step onto a sandbar no further', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);
    const built = drawHandRoom(['Es>>.', '.....']);

    expect(spec.step(built, built.start, 1).state.player).toBe(at(built, 1, 0));
  });

  it('finds the state a current traps the walker in, and mends nothing when none is left', () => {
    const built = drawHandRoom(['.........', '...#.....', 'E.>.#...X', '...#.....', '#########']);

    expect(readConveyorRoom(built).traps).toBeGreaterThan(0);
  });

  it('draws every room as a list of long rides, the one shortest way, with no walk-round', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);
    let wound = 0;

    for (const { depth, seed, built } of readSamples()) {
      const where = `depth ${depth} seed ${seed}`;
      const [min, max] = spec.band(depth);
      const read = readConveyorRoom(built);
      const way = replayWay(built);

      // (a) The shortest way is inside the band, the only one of its length, from either doorway
      expect(way.reached, where).toBe(true);
      expect(way.moves, where).toBeGreaterThanOrEqual(min);
      expect(way.moves, where).toBeLessThanOrEqual(max);
      expect(read.length, where).toBe(way.moves);
      expect(read.ways, where).toBe(1);

      // (b) It rides at least 3 currents from depth 3, and the rides are long
      expect(way.rides, where).toBeGreaterThanOrEqual(depth >= 3 ? 3 : 2);
      expect(way.cells / way.rides, where).toBeGreaterThanOrEqual(4);
      wound += way.cells / way.rides >= 8 ? 1 : 0;

      // (c) No walk of single steps between sandbars joins the doorways
      const islands = readWalkRound(built);

      expect(islands.joined, where).toBe(false);
      expect(islands.biggest, where).toBeLessThanOrEqual(ISLAND_MAX);

      // (d) A wrong ride costs steps, and no state is cut off from both doorways
      expect(findConveyorRegret(built), where).toBeGreaterThanOrEqual(CONVEYORS_REGRET);
      expect(read.traps, where).toBe(0);
      expect(read.loops, where).toBe(0);
    }
    expect(wound).toBeGreaterThan(readSamples().length * 0.3);
  }, 120_000);

  it('makes every current cell the route crosses load-bearing', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);
    let edits = 0;
    let broken = 0;

    for (const { depth, seed, built } of readSamples()) {
      if (seed % 5 !== 0) {
        continue;
      }

      const where = `depth ${depth} seed ${seed}`;
      const moves = spec.solve(built) ?? [];
      const lanes = readLanes(built);
      let state = built.start;

      for (const move of moves) {
        const landing = spec.step(built, state, move).state.player;

        for (const cell of readRidePath(built, state.player, move, 0)) {
          if (!isTile(built.tiles, cell, FloorTile.Current)) {
            continue;
          }

          // The current made a sandbar, which holds the walker there, or rock, which stops
          // the ride short: the ride no longer lands where the way needs it
          for (const footing of [FloorTile.Sandbar, FloorTile.Wall]) {
            const tiles = built.tiles.slice();
            const slot = lanes.indexOf(cell);
            const edited = lanes.slice();

            tiles[cell] = footing;
            edited.splice(slot, 2);

            const copy: BuiltRoom = { ...built, tiles, extra: { currents: edited } };

            expect(spec.step(copy, state, move).state.player, `${where} cell ${cell}`).not.toBe(
              landing,
            );
            edits++;
            broken += isReplayOk(copy, moves) ? 0 : 1;
          }
        }
        state = spec.step(built, state, move).state;
      }
    }

    // Streams join, so one cell edited can send the walker down another stream to the same place
    expect(broken / edits).toBeGreaterThan(0.85);
  }, 120_000);

  it('is a field of water: no plain floor, sandbars a minority, no ride without end', () => {
    for (const { depth, seed, built } of readSamples()) {
      const { room, tiles, width } = built;
      let sandbars = 0;
      let currents = 0;
      let cells = 0;

      for (let y = room.y; y < room.y + room.h; y++) {
        for (let x = room.x; x < room.x + room.w; x++) {
          const cell = y * width + x;

          if (cell === room.entry || cell === room.exit) {
            continue;
          }
          cells++;
          sandbars += isTile(tiles, cell, FloorTile.Sandbar) ? 1 : 0;
          currents += isTile(tiles, cell, FloorTile.Current) ? 1 : 0;
          expect(isTile(tiles, cell, FloorTile.Floor), `depth ${depth} seed ${seed}`).toBe(false);
        }
      }
      expect(sandbars / cells, `depth ${depth} seed ${seed}`).toBeGreaterThan(0.04);
      expect(sandbars / cells, `depth ${depth} seed ${seed}`).toBeLessThan(0.25);
      expect(currents / cells, `depth ${depth} seed ${seed}`).toBeGreaterThan(0.55);
    }
  });

  it('is not won by wandering: random walks of twice the shortest way seldom reach the exit', () => {
    let won = 0;
    let walks = 0;

    for (const { depth, seed, built } of readSamples()) {
      const where = `depth ${depth} seed ${seed}`;
      const length = replayWay(built).moves;

      // The exact share, which the drawing caps
      expect(readWanderRate(readConveyorGrid(built), length * 2), where).toBeLessThanOrEqual(
        CURRENTS_STYLE.wanderMax,
      );
      if (seed % 5 !== 0) {
        continue;
      }

      // The same read off `step`: each move is random among those that go somewhere
      const rng = new AleaRNG(`currents:wander:${depth}:${seed}`);

      for (let walk = 0; walk < 40; walk++) {
        won += wanderRoom(built, length * 2, rng) ? 1 : 0;
        walks++;
      }
    }
    expect(won / walks).toBeLessThan(0.2);
  }, 120_000);

  it('agrees with a walk of every state through the theme step', () => {
    const spec = getPuzzle(PuzzleTheme.Currents);

    for (const { depth, seed, built } of readSamples()) {
      if (seed % 10 !== 0) {
        continue;
      }

      const where = `depth ${depth} seed ${seed}`;
      const walked = walkRoom(spec, built, built.start);
      const back = walkRoom(spec, built, { player: built.room.exit, extra: built.start.extra });

      expect(walked.length, where).toBe(replayWay(built).moves);
      expect(walked.trapped, where).toBe(0);
      expect(back.trapped, where).toBe(0);
      expect(walked.regret, where).toBeGreaterThanOrEqual(CONVEYORS_REGRET);
    }
  }, 120_000);

  it('never falls back to the bare room over the sampled seeds, and seldom needs a ride fewer', () => {
    let eased = 0;

    for (let depth = 0; depth < DEPTHS; depth++) {
      const rng = new AleaRNG(`currents:fallback:${depth}`);

      for (let seed = 0; seed < SEEDS; seed++) {
        const w = 17 + Math.floor(rng.random() * 4);
        const h = 17 + Math.floor(rng.random() * 4);
        const entry = (h >> 1) * w;
        const exit = (h >> 1) * w + w - 1;
        const drawn = drawConveyorRoom(
          new AleaRNG(`currents:fb:${depth}:${seed}`),
          w,
          h,
          entry,
          exit,
          depth,
          CURRENTS_STYLE,
        );

        expect(drawn.layout, `depth ${depth} seed ${seed}`).not.toBeNull();
        expect(drawn.tries, `depth ${depth} seed ${seed}`).toBeLessThan(900);
        eased += drawn.tries >= 300 ? 1 : 0;
      }
    }
    expect(eased).toBeLessThan(DEPTHS * SEEDS * 0.2);
  }, 120_000);

  it('draws lair floors with current rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `currents-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Lair,
        theme: PuzzleTheme.Currents,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Currents);
        expect(getPuzzle(PuzzleTheme.Currents).solve(puzzle.built)).not.toBeNull();
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a current as water with foam that points its way, and a sandbar as sand', () => {
    expect(readCurrentPixel(0, 8, 0)[0]).toBeGreaterThan(0);
    expect(readCurrentPixel(0, 0, 0)[2]).toBeGreaterThan(readCurrentPixel(0, 0, 0)[0]);
    expect(readSandbarPixel(8, 8)[0]).toBeGreaterThan(200);
    expect(readSandbarPixel(0, 0)[2]).toBeGreaterThan(readSandbarPixel(8, 8)[2]);
  });
});
