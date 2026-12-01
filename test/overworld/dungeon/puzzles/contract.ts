import { expect } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import {
  type Direction,
  FloorTile,
  generateFloor,
  isTile,
  moveCell,
} from '../../../../src/overworld/dungeon/floor';
import {
  type BuiltRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  type PuzzleWing,
  getPuzzleSize,
  isWing,
} from '../../../../src/overworld/dungeon/puzzles/index';
import { checkFloor, hasPairedWalls } from '../../../../src/overworld/dungeon/solver';

const SEEDS = 200;
const DEPTHS = 8;

/**
 * The checks every puzzle theme passes: at each depth 0 to 7, for `seeds` seeds (200 by default),
 * a room builds the same way twice, keeps its rock paired, solves inside its band, and the solution replayed
 * through `step` reaches the exit. A move into rock leaves the walker where it stood. The
 * room's size is drawn from the theme's own range, `PUZZLE_ROOM` when it has none.
 */
export default function expectPuzzleContract(spec: PuzzleRoomSpec, seeds = SEEDS): void {
  const [minW, maxW, minH, maxH] = getPuzzleSize(spec);
  for (let depth = 0; depth < DEPTHS; depth++) {
    for (let seed = 0; seed < seeds; seed++) {
      const shape = new AleaRNG(`contract:shape:${depth}:${seed}`);
      const w = minW + Math.floor(shape.random() * (maxW - minW + 1));
      const h = minH + Math.floor(shape.random() * (maxH - minH + 1));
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

/**
 * The checks every floor-level theme passes: at each depth 0 to 7, for `seeds` seeds, the floor
 * comes out as the theme's wing rather than the fallback maze and passes the solver walk. Through
 * the theme's own `step`, the walker reaches every kept cell (the stairs, each stash and foe),
 * every state it reaches can still reach the exit, and each stash or fight room joins the wing
 * through one other room only, so it is a dead end. Without the theme's moves, walking over
 * open cells from the entry never reaches the exit; `shut` lists the theme's tiles that walk
 * may not cross, such as barriers.
 */
export function expectWingContract(
  spec: PuzzleRoomSpec,
  seeds = 40,
  shut: readonly FloorTile[] = [],
): void {
  for (let depth = 0; depth < DEPTHS; depth++) {
    for (let seed = 0; seed < seeds; seed++) {
      const floor = generateFloor({
        seedKey: `wing:${seed}`,
        floor: depth,
        kind: seed % 2 === 0 ? 1 : 2,
        theme: spec.theme,
        foes: [
          { tier: seed % 2 === 0 ? 'room' : 'horde', label: 'one' },
          { tier: 'room', label: 'two' },
          depth === DEPTHS - 1
            ? { tier: 'boss', label: 'boss' }
            : { tier: 'guard', label: 'guard' },
        ],
        branchEnds: seed % 3 === 0 ? 'trainers' : undefined,
      });
      const where = `depth ${depth} seed ${seed}`;
      if (floor.puzzles.length !== 1) {
        throw new Error(
          `${where}: the floor fell back to the maze; the wing's rooms or size do not fit the floor`,
        );
      }
      const { built } = floor.puzzles[0];
      const wing = built.room;
      if (!isWing(wing)) {
        throw new Error(`${where}: the floor's puzzle is not a wing`);
      }
      expect(checkFloor(floor).ok, where).toBe(true);
      expect(wing.entry).toBe(floor.entry);

      // Each kept cell is reached, and no reached state is cut off from the exit
      const walk = walkStates(spec, built, where);
      expect(findMissedKeeps(walk, wing), `${where}: kept cells missed`).toEqual([]);
      const reaches = reachBack(walk, (state) => state.player === wing.exit);
      expect(reaches.includes(false), `${where}: a state cannot reach the exit`).toBe(false);

      // A stash or fight room joins only one other room
      const joined = joinRooms(walk, wing, floor.width);
      for (const room of wing.rooms) {
        if (room.role === 'stash' || room.role === 'fight') {
          expect(joined.get(room.id)?.size, `${where}: room ${room.id} is a dead end`).toBe(1);
        }
      }
      const open = floodOpen(floor.tiles, floor.width, wing.entry, shut);
      expect(open.has(wing.exit), `${where}: the exit is reached without the theme`).toBe(false);
    }
  }
}

interface StateWalk {
  states: PuzzleState[];
  edges: [number, number][];
}

/** The most states `walkStates` visits before the contract fails */
const WALK_CAP = 100_000;

/** Every state the walker reaches through the theme's step, and the moves between them */
function walkStates(spec: PuzzleRoomSpec, built: BuiltRoom, where: string): StateWalk {
  const keys = new Map<string, number>();
  const states: PuzzleState[] = [];
  const edges: [number, number][] = [];
  function addState(state: PuzzleState): number {
    const key = `${state.player}|${JSON.stringify(state.extra)}`;
    let found = keys.get(key);
    if (found === undefined) {
      found = states.length;
      keys.set(key, found);
      states.push(state);
    }
    return found;
  }
  addState(built.start);
  for (let at = 0; at < states.length; at++) {
    if (states.length > WALK_CAP) {
      throw new Error(`${where}: the wing has more than ${WALK_CAP} states to walk`);
    }
    for (const move of [0, 1, 2, 3] as Direction[]) {
      edges.push([at, addState(spec.step(built, states[at], move).state)]);
    }
  }
  return { states, edges };
}

/** The kept cells of a wing's rooms that no walked state stands on */
function findMissedKeeps(walk: StateWalk, wing: PuzzleWing): number[] {
  const cells = new Set<number>();
  for (const state of walk.states) {
    cells.add(state.player);
  }
  const missed: number[] = [];
  for (const room of wing.rooms) {
    for (const cell of room.keep) {
      if (!cells.has(cell)) {
        missed.push(cell);
      }
    }
  }
  return missed;
}

/** Which states reach one that `goal` accepts, by walking the moves backwards */
function reachBack(walk: StateWalk, goal: (state: PuzzleState) => boolean): boolean[] {
  const before: number[][] = [];
  const reaches: boolean[] = [];
  const queue: number[] = [];
  for (const [at, state] of walk.states.entries()) {
    before.push([]);
    reaches.push(goal(state));
    if (reaches[at]) {
      queue.push(at);
    }
  }
  for (const [a, b] of walk.edges) {
    before[b].push(a);
  }
  for (let head = 0; head < queue.length; head++) {
    for (const back of before[queue[head]]) {
      if (!reaches[back]) {
        reaches[back] = true;
        queue.push(back);
      }
    }
  }
  return reaches;
}

/** For each wing room, the other rooms a single move reaches or arrives from */
function joinRooms(walk: StateWalk, wing: PuzzleWing, width: number): Map<number, Set<number>> {
  const roomAt = new Map<number, number>();
  for (const room of wing.rooms) {
    for (let cell = 0; cell < room.w * room.h; cell++) {
      roomAt.set((room.y + Math.floor(cell / room.w)) * width + room.x + (cell % room.w), room.id);
    }
  }
  const joined = new Map<number, Set<number>>();
  for (const [a, b] of walk.edges) {
    const one = roomAt.get(walk.states[a].player) ?? -1;
    const two = roomAt.get(walk.states[b].player) ?? -1;
    if (one !== two) {
      joined.set(one, (joined.get(one) ?? new Set()).add(two));
      joined.set(two, (joined.get(two) ?? new Set()).add(one));
    }
  }
  return joined;
}

/** Whether a cell holds one of the `shut` tiles */
function isShut(tiles: Uint8Array, cell: number, shut: readonly FloorTile[]): boolean {
  for (const tile of shut) {
    if (isTile(tiles, cell, tile)) {
      return true;
    }
  }
  return false;
}

/** The cells a walk over every open tile reaches from `from`, theme tiles taken as plain floor but the `shut` ones, which the theme's moves alone open */
function floodOpen(
  tiles: Uint8Array,
  width: number,
  from: number,
  shut: readonly FloorTile[],
): Set<number> {
  const seen = new Set<number>([from]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const move of [0, 1, 2, 3] as Direction[]) {
      const to = moveCell(cell, move, width);
      const sameRow = Math.abs((to % width) - (cell % width)) <= 1;
      if (
        to >= 0 &&
        to < tiles.length &&
        sameRow &&
        !seen.has(to) &&
        !isTile(tiles, to, FloorTile.Wall) &&
        !isShut(tiles, to, shut)
      ) {
        seen.add(to);
        queue.push(to);
      }
    }
  }
  return seen;
}
