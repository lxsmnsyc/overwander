import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { FloorTile, generateFloor } from '../../../../src/overworld/dungeon/floor';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  LEDGE_DROP,
  getChainLength,
  listLedgeMoves,
  readLedgeCells,
  readLedgeCorner,
  readLedgeRoom,
} from '../../../../src/overworld/dungeon/puzzles/ledges';
import {
  type BuiltRoom,
  PuzzleTheme,
  getPuzzle,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { findThinIslands } from '../../../../src/overworld/dungeon/walls';
import { hasPairedWalls } from '../../../../src/overworld/dungeon/solver';
import expectPuzzleContract from './contract';

/** The way a step turns when it is taken across a ramp's way, by that way */
const SIDEWAYS = [1, 2, 3, 0] as const;

/** Seeds drawn at each depth */
const SEEDS = 30;

/** A room of its own size, doorways in the middle of opposite sides, set in rock */
function buildSized(
  seed: string,
  depth: number,
  w: number,
  h: number,
  across: boolean,
): { built: BuiltRoom; height: number } {
  const width = w + 4;
  const height = h + 4;
  const tiles = new Uint8Array(width * height);
  const middleX = 2 + (w >> 1);
  const middleY = 2 + (h >> 1);
  const room = {
    x: 2,
    y: 2,
    w,
    h,
    entry: across ? middleY * width + 2 : 2 * width + middleX,
    exit: across ? middleY * width + 1 + w : (1 + h) * width + middleX,
  };

  for (let y = room.y; y < room.y + room.h; y++) {
    tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + room.w);
  }
  return {
    built: getPuzzle(PuzzleTheme.Ledges).build(new AleaRNG(seed), room, depth, tiles, width),
    height,
  };
}

/** Every cell a walker reaches from `from`, through the room's own moves */
function floodRoom(built: BuiltRoom, from: number): Set<number> {
  const reached = new Set([from]);
  const queue = [from];

  for (let head = 0; head < queue.length; head++) {
    for (const next of listLedgeMoves(built, queue[head])) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }
  return reached;
}

describe('the ledge puzzle theme', () => {
  it('is registered by the glob over puzzles/*.ts', () => {
    expect(getPuzzle(PuzzleTheme.Ledges).theme).toBe(PuzzleTheme.Ledges);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(getPuzzle(PuzzleTheme.Ledges), 40);
  }, 240_000);

  it('hops a ramp the way it faces, over all of it, and never stands on one', () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    let hopped = 0;

    for (let seed = 0; seed < SEEDS; seed++) {
      const { built } = buildSized(`ledge-hop:${seed}`, 3, 23, 17, seed % 2 === 0);
      const { ramps } = readLedgeRoom(built);

      for (const ramp of ramps) {
        const { room, width } = built;
        const toFloor = (index: number): number =>
          (room.y + Math.floor(index / room.w)) * width + room.x + (index % room.w);
        const first = toFloor(ramp.cells[0]);
        const delta = [-width, 1, width, -1][ramp.facing];
        const back = first - delta;
        const state = spec.step(built, { player: back, extra: null }, ramp.facing).state;
        const side = spec.step(built, { player: back, extra: null }, SIDEWAYS[ramp.facing]).state;

        // Hopped over all of it, onto the plank beyond
        expect(state.player, `seed ${seed}`).toBe(
          toFloor(ramp.cells[ramp.cells.length - 1]) + delta,
        );
        // Never stood on: no move ends on a ramp cell
        expect(built.tiles[side.player]).not.toBe(FloorTile.Ledge);
        hopped++;
        expect(built.tiles[state.player]).toBe(FloorTile.Plank);
      }
    }
    expect(hopped).toBeGreaterThan(0);
  });

  it('is a puzzle in every room, at every depth', () => {
    for (let depth = 0; depth < 6; depth++) {
      let bare = 0;

      for (let seed = 0; seed < SEEDS; seed++) {
        const where = `depth ${depth} seed ${seed}`;
        const { built, height } = buildSized(`ledge:${seed}`, depth, 23, 17, seed % 2 === 0);
        const room = readLedgeRoom(built);
        const moves = getPuzzle(PuzzleTheme.Ledges).solve(built);
        const { entry, exit } = built.room;

        // A room that fell back to bare planks has no ramps: rare, and still solvable
        bare += room.ramps.length === 0 ? 1 : 0;
        expect(moves, where).not.toBeNull();

        // No cell the walker reaches can strand them: each still reaches the exit
        for (const cell of floodRoom(built, entry)) {
          expect(floodRoom(built, cell).has(exit), `${where} cell ${cell}`).toBe(true);
        }

        // One walkable level: every cell of the room is a plank, a ramp or void
        const { room: rect, width } = built;

        for (let y = 0; y < rect.h; y++) {
          for (let x = 0; x < rect.w; x++) {
            const tile: FloorTile = built.tiles[(rect.y + y) * width + rect.x + x];

            expect(
              [FloorTile.Plank, FloorTile.Ledge, FloorTile.Void].includes(tile),
              `${where} tile ${tile}`,
            ).toBe(true);
          }
        }

        // Every decoy ramp leads back: a way from its far side to the exit exists
        // (the strand check above), and no two ramps join the same pair of pieces, so a
        // straight-back ramp never stands beside a chain ramp
        const pairs = new Set<string>();

        for (const ramp of room.ramps) {
          const key = `${Math.min(ramp.from, ramp.to)}:${Math.max(ramp.from, ramp.to)}`;

          expect(pairs.has(key), `${where} pair ${key}`).toBe(false);
          pairs.add(key);
        }

        // The reward stands where the walk reaches a cell beside it
        const reached = floodRoom(built, entry);

        for (const reward of room.rewards) {
          const x = reward % rect.w;
          const y = Math.floor(reward / rect.w);
          const beside = [
            [x, y - 1],
            [x + 1, y],
            [x, y + 1],
            [x - 1, y],
          ].some(([nx, ny]) => {
            const at = (rect.y + ny) * width + rect.x + nx;

            return nx >= 0 && ny >= 0 && nx < rect.w && ny < rect.h && reached.has(at);
          });

          expect(beside, `${where} reward ${reward}`).toBe(true);
        }
        expect(hasPairedWalls(built.tiles, built.width, height), where).toBe(true);
        expect(findThinIslands(built.tiles, built.width, height), where).toEqual([]);
      }
      expect(bare, `depth ${depth}`).toBeLessThanOrEqual(SEEDS / 4);
    }
  }, 600_000);

  it('grows the chain with depth, and keeps every decoy leading back', () => {
    const means: number[] = [];

    for (let depth = 0; depth < 5; depth++) {
      let total = 0;

      for (let seed = 0; seed < SEEDS; seed++) {
        const { built } = buildSized(`ledge-chain:${seed}`, depth, 23, 17, seed % 2 === 0);
        const room = readLedgeRoom(built);
        const chainRamps = room.ramps.filter((ramp) => ramp.kind === 'chain').length;

        // A decoy comes back to the entry or to a piece earlier on the chain than where it left
        for (const ramp of room.ramps) {
          if (ramp.kind === 'return') {
            expect(room.pieces[ramp.to].order, `seed ${seed}`).toBeLessThan(
              room.pieces[ramp.from].order < 0 ? room.chain.length : room.pieces[ramp.from].order,
            );
          }
        }
        total += chainRamps;
      }
      means.push(total / SEEDS);
    }
    // The doorways' distance on the lattice sets a floor under a shallow chain, so the growth
    // shows from depth 2, and holds at the cap from depth 3
    expect(means[2]).toBeGreaterThan(means[1]);
    expect(means[3]).toBeGreaterThan(means[0] + 1);
    expect(means[4]).toBeGreaterThanOrEqual(means[3] - 0.15);
    expect(getChainLength(4)).toBeGreaterThan(getChainLength(0));
  }, 300_000);

  it('gives the board the chasm, the ramps and a stash for each reward', () => {
    const floor = generateFloor({
      seedKey: 'ledge-ground',
      floor: 1,
      kind: DungeonKind.VictoryRoad,
      theme: PuzzleTheme.Ledges,
      foes: [{ tier: 'guard', label: 'guard' }],
    });
    const cells = readLedgeCells(floor);
    let ramps = 0;
    let voids = 0;

    expect(floor.puzzles.length).toBeGreaterThan(0);
    for (const [cell, look] of cells) {
      if (look.kind === 'ramp') {
        ramps++;
        expect(floor.tiles[cell]).toBe(FloorTile.Ledge);
      } else if (look.kind === 'void') {
        voids++;
        // The corner at the top left of a void cell with no walkway beside it lies deep
        const x = cell % floor.width;
        const y = Math.floor(cell / floor.width);

        if (look.high === 0 && readLedgeCorner(floor, x + 1, y + 1) != null) {
          expect(readLedgeCorner(floor, x + 1, y + 1)).toBeLessThanOrEqual(0);
        }
      }
    }
    expect(ramps).toBeGreaterThan(0);
    expect(voids).toBeGreaterThan(0);
    expect(LEDGE_DROP).toBeGreaterThan(1);
    for (const puzzle of floor.puzzles) {
      for (const reward of readLedgeRoom(puzzle.built).rewards) {
        const cell =
          (puzzle.built.room.y + Math.floor(reward / puzzle.built.room.w)) * floor.width +
          puzzle.built.room.x +
          (reward % puzzle.built.room.w);

        expect(floor.stashes.some((stash) => stash.cell === cell)).toBe(true);
      }
    }
  });

  it('keeps every room of real Victory Road floors inside its band, with ramps in it', () => {
    const spec = getPuzzle(PuzzleTheme.Ledges);
    // A broken theme sends floors to the plain maze, which has no puzzle rooms to check
    let puzzled = 0;

    for (let depth = 0; depth < 3; depth++) {
      for (let seed = 0; seed < 30; seed++) {
        const floor = generateFloor({
          seedKey: `ledges-band:${seed}`,
          floor: depth,
          kind: DungeonKind.VictoryRoad,
          theme: PuzzleTheme.Ledges,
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
        }
      }
    }
    expect(puzzled).toBeGreaterThanOrEqual(80);
  }, 300_000);
});
