import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import { FloorTile, generateFloor, isTile } from '../../../../src/overworld/dungeon/floor';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  type StoneGrid,
  analyseStoneRoom,
  drawStoneRoom,
  getStoneGrid,
  readStoneRoom,
  readStoneState,
} from '../../../../src/overworld/dungeon/puzzles/stones';
import expectPuzzleContract from './contract';

/** Seeds per depth: 50, a quarter of the usual 200 */
const SEEDS = 50;
const DEPTHS = 8;
const SIZE = 17;

/** A 17 by 17 room in rock, doorways on the middle of the west and east sides */
function buildRoom(seed: string, depth: number): BuiltRoom {
  const width = SIZE + 4;
  const tiles = new Uint8Array(width * (SIZE + 4));
  const room = {
    x: 2,
    y: 2,
    w: SIZE,
    h: SIZE,
    entry: (2 + 8) * width + 2,
    exit: (2 + 8) * width + 1 + SIZE,
  };

  for (let y = room.y; y < room.y + SIZE; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + SIZE);
  }
  return getPuzzle(PuzzleTheme.Stones).build(new AleaRNG(seed), room, depth, tiles, width);
}

/** The room indices of a built room's stones at the start */
function readStoneIndices(built: BuiltRoom): number[] {
  const { room, width } = built;
  const indices: number[] = [];

  for (const cell of readStoneState(built, null).stones) {
    indices.push((Math.floor(cell / width) - room.y) * room.w + (cell % width) - room.x);
  }
  return indices;
}

/** A 7 by 3 room of floor with stones and holes placed by hand, the doorways at the ends of row 1 */
function buildHandRoom(rows: string[]): BuiltRoom {
  const width = rows[0].length + 2;
  const tiles = new Uint8Array(width * (rows.length + 2));
  const stones: number[] = [];
  const holes: number[] = [];

  for (const [y, row] of rows.entries()) {
    for (const [x, mark] of row.split('').entries()) {
      const cell = (y + 1) * width + x + 1;

      tiles[cell] = mark === '#' ? FloorTile.Wall : FloorTile.Floor;
      if (mark === 'o') {
        stones.push(cell);
      }
      if (mark === 'H') {
        holes.push(cell);
        tiles[cell] = FloorTile.Hole;
      }
    }
  }
  return {
    theme: PuzzleTheme.Stones,
    room: {
      x: 1,
      y: 1,
      w: rows[0].length,
      h: rows.length,
      entry: width + 1,
      exit: width + rows[0].length,
    },
    tiles,
    width,
    start: { player: width + 1, extra: { stones, filled: [] } },
    doors: [],
    extra: { holes },
  };
}

/**
 * How many cells deep the landing past the wall is: the open cells between the wall and the rim
 * on the exit's side. The wall is the lines (rows or columns) that are rock but for the passage
 */
function measureLanding(grid: StoneGrid): number {
  const { w, h } = grid;
  let landing = Infinity;
  const blocked = (cell: number): boolean => grid.rock[cell] === 1 || grid.hole[cell] >= 0;

  for (const across of [false, true]) {
    const lines = across ? w : h;
    const length = across ? h : w;
    const door = across ? grid.exit % w : Math.floor(grid.exit / w);
    const entry = across ? grid.entry % w : Math.floor(grid.entry / w);
    let edge = -1;

    for (let line = 0; line < lines; line++) {
      let shut = 0;

      for (let at = 0; at < length; at++) {
        shut += blocked(across ? at * w + line : line * w + at) ? 1 : 0;
      }
      if (shut >= length - 1 && (line - entry) * (door - entry) > 0) {
        // The wall's edge on the exit's side
        if (door > entry) {
          edge = Math.max(edge, line);
        } else {
          edge = edge < 0 ? line : Math.min(edge, line);
        }
      }
    }
    if (edge >= 0) {
      landing = Math.min(landing, door > entry ? lines - 1 - edge : edge);
    }
  }
  return landing;
}

describe('the stone puzzle theme', () => {
  const spec = getPuzzle(PuzzleTheme.Stones);

  it('is registered by the glob over puzzles/*.ts', () => {
    expect(spec.theme).toBe(PuzzleTheme.Stones);
    expect(spec.tiles).toEqual([FloorTile.Stone, FloorTile.Hole]);
  });

  it('keeps the puzzle contract over 50 seeds per depth', () => {
    expectPuzzleContract(spec, SEEDS);
  }, 300_000);

  it('slides a pushed stone to the first rock, stone or doorway in its way', () => {
    // Row 0: the walker, a stone, floor, floor, rock
    const rock = buildHandRoom(['.o..#.', '......']);
    const first = rock.start.player;
    const pushed = spec.step(rock, rock.start, 1);

    expect(pushed.state.player).toBe(first + 1);
    expect(readStoneState(rock, pushed.state).stones).toEqual([first + 3]);
    expect(pushed.changed).toEqual([first + 1, first + 3]);

    // A stone stops against another stone
    const pair = buildHandRoom(['.o..o.', '......']);
    const stopped = spec.step(pair, pair.start, 1);

    expect(readStoneState(pair, stopped.state).stones).toEqual([
      pair.start.player + 3,
      pair.start.player + 4,
    ]);

    // A stone against rock cannot be pushed, and the walker stays
    const flush = buildHandRoom(['.o#...', '......']);
    const stays = spec.step(flush, flush.start, 1);

    expect(stays.state).toBe(flush.start);
  });

  it('drops a pushed stone into the first open hole, which it fills for the walker', () => {
    const built = buildHandRoom(['.o..H..', '.......']);
    const first = built.start.player;
    const hole = first + 4;
    const filled = spec.step(built, built.start, 1);

    expect(readStoneState(built, filled.state)).toEqual({ stones: [], filled: [hole] });
    expect(filled.changed).toEqual([first + 1, hole]);

    // The hole is floor now: the walker crosses it, where it could not before
    let state = filled.state;

    for (let step = 0; step < 4; step++) {
      state = spec.step(built, state, 1).state;
    }
    expect(state.player).toBe(hole + 1);

    const before = { player: first + 3, extra: built.start.extra };

    expect(spec.step(built, before, 1).state).toBe(before);
  });

  it('seals the exit behind holes, and every stone and hole is needed', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const built = buildRoom(`seal:${seed}`, depth);
        const where = `depth ${depth} seed ${seed}`;
        const grid = getStoneGrid(built);
        const { holes } = readStoneRoom(built);
        const { stones } = readStoneState(built, null);

        // Without a push, walking over floor never reaches the exit: rock and holes cut the room
        const seen = new Set<number>([grid.entry]);
        const queue = [grid.entry];

        for (let head = 0; head < queue.length; head++) {
          for (const direction of [0, 1, 2, 3] as const) {
            const next = grid.next[queue[head] * 4 + direction];

            if (next >= 0 && !seen.has(next) && grid.rock[next] === 0 && grid.hole[next] < 0) {
              seen.add(next);
              queue.push(next);
            }
          }
        }
        expect(seen.has(grid.exit), where).toBe(false);

        // As many stones as holes, and the shortest way fills every hole
        expect(stones.length, where).toBe(holes.length);

        const moves = spec.solve(built);
        let state = built.start;

        for (const move of moves ?? []) {
          state = spec.step(built, state, move).state;
        }
        expect(readStoneState(built, state).filled, where).toEqual(
          holes.toSorted((one, two) => one - two),
        );
        expect(state.player, where).toBe(built.room.exit);

        // Take any one stone away and the room cannot be solved
        if (seed < 10) {
          const { room, width } = built;

          for (const [at] of stones.entries()) {
            const rest: number[] = [];

            for (const [other, cell] of stones.entries()) {
              if (other !== at) {
                const x = (cell % width) - room.x;
                const y = Math.floor(cell / width) - room.y;

                rest.push(y * room.w + x);
              }
            }
            expect(analyseStoneRoom(grid, rest)?.length, where).toBeNull();
          }
        }
      }
    }
  }, 120_000);

  it('holds no state cut off from both doorways, and slides two stones from depth 3', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const built = buildRoom(`open:${seed}`, depth);
        const analysis = analyseStoneRoom(getStoneGrid(built), readStoneIndices(built));
        const where = `depth ${depth} seed ${seed}`;

        expect(analysis, where).not.toBeNull();
        expect(analysis?.open, where).toBe(true);
        expect(analysis?.length, where).not.toBeNull();
        if (depth >= 3) {
          expect(analysis?.slid, where).toBeGreaterThanOrEqual(2);
        }
      }
    }
  }, 120_000);

  it('does not start its shortest way with the obvious push, and a wrong push strands a stone', () => {
    let rooms = 0;
    let wrong = 0;
    let stranding = 0;
    let strands = 0;

    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const built = buildRoom(`obvious:${seed}`, depth);
        const analysis = analyseStoneRoom(getStoneGrid(built), readStoneIndices(built));

        rooms++;
        wrong += analysis?.obvious === 'shortest' ? 0 : 1;
        strands += analysis?.obvious === 'strands' ? 1 : 0;
        stranding += (analysis?.stranding ?? 0) > 0 ? 1 : 0;
      }
    }
    // Every drawn room is kept only when its obvious push is wrong; a push that strands is in nearly all
    expect(wrong).toBe(rooms);
    expect(stranding / rooms).toBeGreaterThan(0.9);
    expect(strands).toBeGreaterThan(0);
  }, 120_000);

  it('writes the per-depth numbers', () => {
    const out = process.env.STONES_STATS;

    if (out == null) {
      return;
    }

    const rows: string[] = [];

    for (let depth = 0; depth < DEPTHS; depth++) {
      let pushes = 0;
      let moves = 0;
      let nodes = 0;
      let maxNodes = 0;
      let holes = 0;
      let stones = 0;
      let strand = 0;
      let obviousStrand = 0;
      const landings: number[] = [];

      for (let seed = 0; seed < SEEDS; seed++) {
        const built = buildRoom(`stats:${seed}`, depth);
        landings.push(measureLanding(getStoneGrid(built)));
        const grid = getStoneGrid(built);
        const analysis = analyseStoneRoom(grid, readStoneIndices(built));
        const found = spec.solve(built) ?? [];
        let state = built.start;

        for (const move of found) {
          const next = spec.step(built, state, move);

          pushes += next.changed.length > 0 ? 1 : 0;
          state = next.state;
        }
        moves += found.length;
        nodes += analysis?.nodes ?? 0;
        maxNodes = Math.max(maxNodes, analysis?.nodes ?? 0);
        holes += readStoneRoom(built).holes.length;
        stones += readStoneState(built, null).stones.length;
        strand += (analysis?.stranding ?? 0) > 0 ? 1 : 0;
        obviousStrand += analysis?.obvious === 'strands' ? 1 : 0;
      }
      rows.push(
        `| ${depth} | ${stones / SEEDS} | ${holes / SEEDS} | ${(pushes / SEEDS).toFixed(1)} | ${(moves / SEEDS).toFixed(1)} | ${(nodes / SEEDS).toFixed(0)} / ${maxNodes} | ${strand}/${SEEDS} | ${obviousStrand}/${SEEDS} | ${Math.min(...landings)} to ${Math.max(...landings)} |`,
      );
    }
    // Doorways at random rim cells: the landing's depth, and the rooms that fall back
    for (let depth = 0; depth < DEPTHS; depth++) {
      let long = 0;
      let fell = 0;
      let drawn = 0;

      for (let seed = 0; seed < 60; seed++) {
        const shape = new AleaRNG(`shape:${depth}:${seed}`);
        const w = 15 + Math.floor(shape.random() * 4);
        const h = 15 + Math.floor(shape.random() * 4);
        const rim = (): number => {
          const side = Math.floor(shape.random() * 4);
          let x = 1 + Math.floor(shape.random() * (w - 2));
          let y = 1 + Math.floor(shape.random() * (h - 2));

          if (side === 0 || side === 2) {
            y = side === 0 ? 0 : h - 1;
          } else {
            x = side === 1 ? w - 1 : 0;
          }

          return y * w + x;
        };
        let entry = rim();
        let exit = rim();

        for (let again = 0; again < 50; again++) {
          const apart = Math.max(
            Math.abs((entry % w) - (exit % w)),
            Math.abs(Math.floor(entry / w) - Math.floor(exit / w)),
          );

          if (apart >= 5) {
            break;
          }
          entry = rim();
          exit = rim();
        }

        const room = drawStoneRoom(new AleaRNG(`s:${depth}:${seed}`), w, h, entry, exit, depth);

        if (room.layout == null) {
          fell++;
          continue;
        }
        drawn++;
        long += measureLanding(room.layout.grid) > 4 ? 1 : 0;
      }
      rows.push(
        `random doorways, depth ${depth}: fell back ${fell}/60, landing over 4 in ${long}/${drawn}`,
      );
    }
    writeFileSync(out, rows.join('\n'));
  }, 120_000);

  it('leaves a landing 2 to 4 cells deep past the wall, so the stones have most of the room', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const landing = measureLanding(getStoneGrid(buildRoom(`landing:${seed}`, depth)));

        expect(landing, `depth ${depth} seed ${seed}`).toBeGreaterThanOrEqual(2);
        expect(landing, `depth ${depth} seed ${seed}`).toBeLessThanOrEqual(4);
      }
    }
  }, 120_000);

  it('draws every room within its tries, so the fallback is never used', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const width = SIZE;
        const drawn = drawStoneRoom(
          new AleaRNG(`stones:tries:${depth}:${seed}`),
          SIZE,
          SIZE,
          8 * width,
          8 * width + SIZE - 1,
          depth,
        );

        expect(drawn.layout, `depth ${depth} seed ${seed}`).not.toBeNull();
        expect(drawn.tries, `depth ${depth} seed ${seed}`).toBeLessThan(120);
      }
    }
  }, 120_000);

  it('draws Victory Road floors with stone rooms in their band', () => {
    let puzzled = 0;
    let total = 0;

    for (let depth = 0; depth < 3; depth++) {
      for (let seed = 0; seed < 20; seed++) {
        const floor = generateFloor({
          seedKey: `stones-band:${seed}`,
          floor: depth,
          kind: DungeonKind.EliteFour,
          theme: PuzzleTheme.Stones,
          foes: [
            { tier: 'room', label: 'ace' },
            { tier: 'guard', label: 'guard' },
          ],
        });
        const [min, max] = spec.band(depth);

        total++;
        puzzled += floor.puzzles.length > 0 ? 1 : 0;
        for (const puzzle of floor.puzzles) {
          const moves = spec.solve(puzzle.built);

          expect(moves?.length).toBeGreaterThanOrEqual(min);
          expect(moves?.length).toBeLessThanOrEqual(max);
          expect(readStoneState(puzzle.built, null).stones.length).toBeGreaterThan(0);
          expect(
            isTile(puzzle.built.tiles, readStoneRoom(puzzle.built).holes[0], FloorTile.Hole),
          ).toBe(true);
        }
      }
    }
    expect(puzzled / total).toBeGreaterThan(0.8);
  }, 120_000);
});
