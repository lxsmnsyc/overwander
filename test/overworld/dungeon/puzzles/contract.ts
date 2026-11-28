import { expect } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { type Direction, FloorTile } from '../../../../src/overworld/dungeon/floor';
import type { PuzzleRoomSpec } from '../../../../src/overworld/dungeon/puzzles/index';
import { hasPairedWalls } from '../../../../src/overworld/dungeon/solver';

const SEEDS = 200;
const DEPTHS = 8;

/**
 * The checks every puzzle theme passes: at each depth 0 to 7, for 200 seeds, a room builds the
 * same way twice, keeps its rock paired, solves inside its band, and the solution replayed
 * through `step` reaches the exit. A move into rock leaves the walker where it stood.
 */
export default function expectPuzzleContract(spec: PuzzleRoomSpec): void {
  for (let depth = 0; depth < DEPTHS; depth++) {
    for (let seed = 0; seed < SEEDS; seed++) {
      const shape = new AleaRNG(`contract:shape:${depth}:${seed}`);
      const w = 8 + Math.floor(shape.random() * 4);
      const h = 7 + Math.floor(shape.random() * 3);
      const width = w + 4;
      const height = h + 4;
      const room = { x: 2, y: 2, w, h, entry: 0, exit: 0 };
      const across = shape.random() < 0.5;
      room.entry = across ? (2 + (h >> 1)) * width + 2 : 2 * width + 2 + (w >> 1);
      room.exit = across ? (2 + (h >> 1)) * width + 1 + w : (1 + h) * width + 2 + (w >> 1);

      // The room is built twice from the same seed, into rock with an empty rectangle
      const builds: Uint8Array[] = [];
      let built = null;
      for (let copy = 0; copy < 2; copy++) {
        const tiles = new Uint8Array(width * height);
        for (let y = room.y; y < room.y + h; y++) {
          tiles.fill(FloorTile.Floor, y * width + room.x, y * width + room.x + w);
        }
        built = spec.build(
          new AleaRNG(`contract:${depth}:${seed}`),
          { ...room },
          depth,
          tiles,
          width,
        );
        builds.push(tiles);
      }
      if (!built) {
        throw new Error('unreachable');
      }
      expect(builds[1]).toEqual(builds[0]);
      expect(hasPairedWalls(builds[0], width, height)).toBe(true);

      // It solves within the depth's band
      const moves = spec.solve(built);
      expect(moves, `depth ${depth} seed ${seed}`).not.toBeNull();
      const [min, max] = spec.band(depth);
      expect(moves?.length).toBeGreaterThanOrEqual(min);
      expect(moves?.length).toBeLessThanOrEqual(max);

      // The solver's moves replay through the walker's own step to the exit
      let state = built.start;
      for (const move of moves ?? []) {
        state = spec.step(built, state, move).state;
      }
      expect(state.player).toBe(built.room.exit);

      // A move off the room from the doorway does not throw, and stays put when it is rock
      for (const direction of [0, 1, 2, 3] as Direction[]) {
        const { state: next } = spec.step(built, built.start, direction);
        if (next.player === built.start.player) {
          expect(next).toEqual(built.start);
        }
      }
    }
  }
}
