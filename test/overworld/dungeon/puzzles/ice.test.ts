import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { rollBelow } from '../../../../src/overworld/dungeon/grid-search';
import { LAIR_THEMES } from '../../../../src/data/overworld/dungeon-floors';
import {
  type Direction,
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
  getPuzzleSize,
  getPuzzleThemes,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  createIceGrid,
  drawIceLayout,
  drawIceRoom,
  findIceTraps,
  mendIceTraps,
  readIceList,
} from '../../../../src/overworld/dungeon/puzzles/ice';
import { readIcePixel } from '../../../../src/canvas/dungeon/painters/ice';
import expectPuzzleContract from './contract';

/** Seeds per depth: 50, a quarter of the usual 200, so the file runs in a few minutes */
const SEEDS = 50;
const DEPTHS = 8;
const DIRECTIONS: Direction[] = [0, 1, 2, 3];

/**
 * A 6x3 room by hand, rows 1 to 3 and columns 1 to 6 of an 8-wide floor:
 * ice everywhere but the two doorways on row 2, with one rock at (4, 2)
 */
function buildHandRoom(): BuiltRoom {
  const width = 8;
  const tiles = new Uint8Array(width * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Ice, y * width + 1, y * width + 7);
  }
  tiles[2 * width + 1] = FloorTile.Floor;
  tiles[2 * width + 6] = FloorTile.Floor;
  tiles[2 * width + 4] = FloorTile.Wall;
  return {
    theme: PuzzleTheme.Ice,
    room: { x: 1, y: 1, w: 6, h: 3, entry: 2 * width + 1, exit: 2 * width + 6 },
    tiles,
    width,
    start: { player: 2 * width + 1, extra: null },
    doors: [],
    extra: null,
  };
}

/** A room drawn to the theme's own size, doorways in the middle of two facing sides, as the contract does */
function buildSample(spec: PuzzleRoomSpec, depth: number, seed: number): BuiltRoom {
  const [minW, maxW, minH, maxH] = getPuzzleSize(spec);
  const shape = new AleaRNG(`ice:shape:${depth}:${seed}`);
  const w = minW + Math.floor(shape.random() * (maxW - minW + 1));
  const h = minH + Math.floor(shape.random() * (maxH - minH + 1));
  const width = w + 4;
  const height = h + 4;
  const across = shape.random() < 0.5;
  const room = {
    x: 2,
    y: 2,
    w,
    h,
    entry: across ? (2 + (h >> 1)) * width + 2 : 2 * width + 2 + (w >> 1),
    exit: across ? (2 + (h >> 1)) * width + 1 + w : (1 + h) * width + 2 + (w >> 1),
  };
  const tiles = new Uint8Array(width * height);

  for (let y = room.y; y < room.y + h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + w);
  }
  return spec.build(new AleaRNG(`ice:${depth}:${seed}`), room, depth, tiles, width);
}

/** Whether a slide ending at `stop` going `move` has open ice past it, which it never may */
function hasIcePast(built: BuiltRoom, stop: number, move: Direction): boolean {
  const { room, width, tiles } = built;
  const x = (stop % width) + [0, 1, 0, -1][move];
  const y = Math.floor(stop / width) + [-1, 0, 1, 0][move];
  const inside = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;

  return inside && !isTile(tiles, y * width + x, FloorTile.Wall);
}

/** Where each stop of a walk lies, replayed through the theme's own `step` */
function replay(spec: PuzzleRoomSpec, built: BuiltRoom, list: Direction[]): number[] {
  const stops = [built.start.player];
  let state = built.start;

  for (const move of list) {
    state = spec.step(built, state, move).state;
    stops.push(state.player);
  }
  return stops;
}

/**
 * The stops reached from a doorway through `step`, and which of them can
 * reach neither doorway again, read off the walker's own moves rather than
 * the theme's search
 */
function walkStops(
  spec: PuzzleRoomSpec,
  built: BuiltRoom,
): { reached: Map<number, number>; stuck: number[] } {
  const { entry, exit } = built.room;
  const reached = new Map<number, number>([
    [entry, 0],
    [exit, 0],
  ]);
  const queue = [entry, exit];
  const edges = new Map<number, number[]>();

  for (let head = 0; head < queue.length; head++) {
    const from = queue[head];
    const next: number[] = [];

    for (const move of DIRECTIONS) {
      const to = spec.step(built, { player: from, extra: null }, move).state.player;

      next.push(to);
      if (!reached.has(to)) {
        reached.set(to, (reached.get(from) ?? 0) + 1);
        queue.push(to);
      }
    }
    edges.set(from, next);
  }

  // A stop is free when a slide from it leads to a free stop; the doorways are free
  const free = new Set<number>([entry, exit]);
  let changed = true;

  while (changed) {
    changed = false;
    for (const [from, next] of edges) {
      if (free.has(from)) {
        continue;
      }
      for (const to of next) {
        if (free.has(to)) {
          free.add(from);
          changed = true;
          break;
        }
      }
    }
  }

  const stuck: number[] = [];

  for (const stop of queue) {
    if (!free.has(stop)) {
      stuck.push(stop);
    }
  }
  return { reached, stuck };
}

/** The stops a slide ended on with open ice past them, which none may */
function findIceStops(spec: PuzzleRoomSpec, built: BuiltRoom): number[] {
  const found: number[] = [];

  for (const stop of walkStops(spec, built).reached.keys()) {
    for (const move of DIRECTIONS) {
      const to = spec.step(built, { player: stop, extra: null }, move).state.player;
      const doorway = to === built.room.entry || to === built.room.exit;

      if (to !== stop && !doorway && hasIcePast(built, to, move)) {
        found.push(to);
      }
    }
  }
  return found;
}

/** Each stop reached from the entry, with the slides it took; the walker leaves at the exit */
function walkFromEntry(spec: PuzzleRoomSpec, built: BuiltRoom): Map<number, number> {
  const { entry, exit } = built.room;
  const slides = new Map<number, number>([[entry, 0]]);
  const queue = [entry];

  for (let head = 0; head < queue.length; head++) {
    if (queue[head] === exit) {
      continue;
    }
    for (const move of DIRECTIONS) {
      const to = spec.step(built, { player: queue[head], extra: null }, move).state.player;

      if (!slides.has(to)) {
        slides.set(to, (slides.get(queue[head]) ?? 0) + 1);
        queue.push(to);
      }
    }
  }
  return slides;
}

/** A 7x5 room by hand, entry and exit on the middle row: o is a doorway, # rock, . ice */
const TRAPPED = ['#.....#', '.#...#.', 'o..#..o', '.......', '.......'];

function readHandGrid(rows: string[]): ReturnType<typeof createIceGrid> {
  const w = rows[0].length;
  const h = rows.length;
  const grid = createIceGrid(w, h, 2 * w, 2 * w + w - 1);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rows[y][x] === '#') {
        grid.rock[y * w + x] = 1;
        grid.ice[y * w + x] = 0;
      }
    }
  }
  return grid;
}

describe('the ice puzzle theme', () => {
  it('is registered by the glob, and the lairs list it with the cracked, dark, clue and current themes', () => {
    expect(getPuzzle(PuzzleTheme.Ice).theme).toBe(PuzzleTheme.Ice);
    expect(LAIR_THEMES).toEqual([
      PuzzleTheme.Ice,
      PuzzleTheme.Cracked,
      PuzzleTheme.Dark,
      PuzzleTheme.Clues,
      PuzzleTheme.Currents,
    ]);
    for (const theme of LAIR_THEMES) {
      expect(getPuzzleThemes()).toContain(theme);
    }
  });

  it('is one big room, 15 to 20 cells a side', () => {
    expect(getPuzzleSize(getPuzzle(PuzzleTheme.Ice))).toEqual([15, 20, 15, 20]);
  });

  it('keeps the puzzle contract, solving inside its band at every depth', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Ice), SEEDS);
  }, 180_000);

  it('slides until a rock or the rim and stops on a bare doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);
    const built = buildHandRoom();
    const width = 8;
    function walkFrom(player: number, direction: Direction): number {
      return spec.step(built, { player, extra: null }, direction).state.player;
    }

    // East from the entry slides to the rock's west side, and the rock stops it there
    expect(walkFrom(2 * width + 1, 1)).toBe(2 * width + 3);
    expect(walkFrom(2 * width + 3, 1)).toBe(2 * width + 3);
    // South slides to the rim, east along the rim slides to its end
    expect(walkFrom(2 * width + 3, 2)).toBe(3 * width + 3);
    expect(walkFrom(3 * width + 3, 1)).toBe(3 * width + 6);
    // North onto the exit, which is not ice, stops there
    expect(walkFrom(3 * width + 6, 0)).toBe(2 * width + 6);
    // The rim stops a slide, and a move off it stays put
    expect(walkFrom(2 * width + 1, 3)).toBe(2 * width + 1);
  });

  it('solves the hand room through the slides', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);
    const built = buildHandRoom();
    // Up the west rim, along the north rim, and down onto the exit
    expect(spec.solve(built)).toEqual([0, 1, 2]);
  });

  it('never stops a slide on open ice: each stop is a doorway, or has rock or the rim past it', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);

    for (const depth of [0, 4, 7]) {
      for (let seed = 0; seed < 5; seed++) {
        const built = buildSample(spec, depth, seed);
        expect(findIceStops(spec, built), `${depth}:${seed}`).toEqual([]);
      }
    }
  });

  it('draws the shortest way as the list, longer with depth, with open ice and tempting stops', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);
    const slides: number[] = [];

    for (let depth = 0; depth < DEPTHS; depth++) {
      let total = 0;

      for (let seed = 0; seed < SEEDS; seed++) {
        const where = `depth ${depth} seed ${seed}`;
        const built = buildSample(spec, depth, seed);
        const list = readIceList(built);
        const solved = spec.solve(built);

        // The shortest way is the list: no shortcut beats it and no other way matches it
        expect(solved, where).toEqual(list);
        expect(replay(spec, built, list).at(-1), where).toBe(built.room.exit);
        total += list.length;

        // Open cells are at least 70% of the room
        const { room, width, tiles } = built;
        let open = 0;

        for (let y = room.y; y < room.y + room.h; y++) {
          for (let x = room.x; x < room.x + room.w; x++) {
            open += isTile(tiles, y * width + x, FloorTile.Wall) ? 0 : 1;
          }
        }
        expect(open / (room.w * room.h), where).toBeGreaterThanOrEqual(0.7);

        // Wrong stops, reached early, that line up with the exit yet cannot slide to it
        const onWay = new Set(replay(spec, built, list));
        const exitX = room.exit % width;
        const exitY = Math.floor(room.exit / width);
        let tempting = 0;

        for (const [stop, taken] of walkFromEntry(spec, built)) {
          if (onWay.has(stop) || taken > list.length - 2) {
            continue;
          }

          const sees = stop % width === exitX || Math.floor(stop / width) === exitY;
          let reaches = false;

          for (const move of DIRECTIONS) {
            const to = spec.step(built, { player: stop, extra: null }, move).state.player;

            reaches = reaches || to === room.exit;
          }
          tempting += sees && !reaches ? 1 : 0;
        }
        expect(tempting, where).toBeGreaterThanOrEqual(1);
      }
      slides.push(total / SEEDS);
    }
    // A deeper room asks for more slides
    for (let depth = 1; depth < DEPTHS; depth++) {
      expect(slides[depth]).toBeGreaterThan(slides[depth - 1]);
    }
  }, 180_000);

  it('leaves no stop cut off from both doorways, entered from either doorway', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);

    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const built = buildSample(spec, depth, seed);

        expect(walkStops(spec, built).stuck, `depth ${depth} seed ${seed}`).toEqual([]);
      }
    }
  }, 180_000);

  it('finds a stop with no way back to a doorway in a list that leaves one', () => {
    const grid = readHandGrid(TRAPPED);

    // The room solves, yet two stops on its top row are cut off from both doorways
    expect(new Set(findIceTraps(grid))).toEqual(new Set([1, 5]));
  });

  it('mends a softlocking list with a rock, or gives it up, and never keeps it', () => {
    const grid = readHandGrid(TRAPPED);
    const marks = new Uint8Array(7 * 5);

    // A room where no block may go cannot be mended, and says so
    marks.fill(1);
    expect(mendIceTraps(new AleaRNG('pinned:none'), readHandGrid(TRAPPED), marks, 3)).toBe(false);

    // With the room free, a mend either leaves no trap or says it could not
    marks.fill(0);

    const mended = mendIceTraps(new AleaRNG('pinned:mend'), grid, marks, 3);

    if (mended) {
      expect(findIceTraps(grid)).toEqual([]);
    } else {
      expect(findIceTraps(grid).length).toBeGreaterThan(0);
    }
  });

  it('keeps no softlock in any list that had one: it is mended or redrawn', () => {
    let softlocked = 0;

    for (let seed = 0; seed < 2000; seed++) {
      const depth = 4 + (seed % 4);
      const w = 15 + (seed % 6);
      const h = 15 + ((seed * 7) % 6);
      const layout = drawIceLayout(
        new AleaRNG(`ice:softlock:${seed}`),
        w,
        h,
        (h >> 1) * w,
        (h >> 1) * w + w - 1,
        depth,
      );

      // A redrawn list is no layout at all
      if (layout == null) {
        continue;
      }
      expect(findIceTraps(layout.grid), `seed ${seed}`).toEqual([]);
      softlocked += layout.softlocks > 0 ? 1 : 0;
      if (layout.softlocks > 0) {
        // The softlock was given a way out by rock laid for it, not left as it was
        expect(layout.mends, `seed ${seed}`).toBeGreaterThan(0);
      }
    }
    // The draws do leave softlocks now and then
    expect(softlocked).toBeGreaterThan(0);
  }, 120_000);

  it('draws a room within its tries, so the fallback is never used', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const shape = new AleaRNG(`ice:tries:${depth}:${seed}`);
        const w = 15 + rollBelow(shape, 6);
        const h = 15 + rollBelow(shape, 6);
        const across = shape.random() < 0.5;
        const entry = across ? (h >> 1) * w : w >> 1;
        const exit = across ? (h >> 1) * w + w - 1 : (h - 1) * w + (w >> 1);
        const drawn = drawIceRoom(
          new AleaRNG(`ice:tries:draw:${depth}:${seed}`),
          w,
          h,
          entry,
          exit,
          depth,
        );

        expect(drawn.layout, `depth ${depth} seed ${seed}`).not.toBeNull();
      }
    }
  }, 180_000);

  it('leaves the fallback, open ice, free of traps and solvable, though outside the band', () => {
    const spec = getPuzzle(PuzzleTheme.Ice);

    for (const [w, h] of [
      [15, 15],
      [20, 17],
      [16, 20],
    ]) {
      const middle = h >> 1;
      const grid = createIceGrid(w, h, middle * w, middle * w + w - 1);

      expect(findIceTraps(grid)).toEqual([]);

      // The same room as tiles, solved through the theme: one slide along the middle row
      const width = w + 4;
      const tiles = new Uint8Array(width * (h + 4));

      for (let y = 2; y < h + 2; y++) {
        tiles.fill(FloorTile.Ice, y * width + 2, y * width + 2 + w);
      }

      const room = {
        x: 2,
        y: 2,
        w,
        h,
        entry: (2 + middle) * width + 2,
        exit: (2 + middle) * width + 1 + w,
      };

      tiles[room.entry] = FloorTile.Floor;
      tiles[room.exit] = FloorTile.Floor;

      const built: BuiltRoom = {
        theme: PuzzleTheme.Ice,
        room,
        tiles,
        width,
        start: { player: room.entry, extra: null },
        doors: [],
        extra: null,
      };

      expect(spec.solve(built)).toEqual([1]);
      expect(spec.solve(built)?.length).toBeLessThan(spec.band(0)[0]);
    }
  });

  it('draws lair floors with ice rooms that solve', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `ice-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Lair,
        theme: PuzzleTheme.Ice,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      for (const puzzle of floor.puzzles) {
        expect(puzzle.theme).toBe(PuzzleTheme.Ice);
        expect(getPuzzle(PuzzleTheme.Ice).solve(puzzle.built)).not.toBeNull();
        expect(puzzle.built.room.w).toBeGreaterThanOrEqual(15);
        expect(puzzle.built.room.h).toBeGreaterThanOrEqual(15);
      }
    }
    expect(puzzled).toBeGreaterThan(15);
  });

  it('paints a pane of ice, every pixel of it solid enough to show', () => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        expect(readIcePixel(x, y)[3]).toBeGreaterThan(150);
      }
    }
  });
});
