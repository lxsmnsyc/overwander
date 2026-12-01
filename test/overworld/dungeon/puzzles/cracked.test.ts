import { describe, expect, it } from 'vitest';
import AleaRNG from '../../../../src/core/alea';
import { readCrackedPixel, readSealedPixel } from '../../../../src/canvas/dungeon/painters/cracked';
import { LAIR_THEMES, turnBack } from '../../../../src/data/overworld/dungeon-floors';
import { DungeonKind } from '../../../../src/model/dungeon-record';
import {
  type Direction,
  type Floor,
  FloorTile,
  generateFloor,
  isTile,
} from '../../../../src/overworld/dungeon/floor';
import { checkFloor, hasPairedWalls } from '../../../../src/overworld/dungeon/solver';
import {
  type FloorOpenings,
  createFloorWalk,
  findNextCell,
  findPuzzleAt,
  stepFloor,
} from '../../../../src/game/dungeon/rules';
import { getRoomCell, rollBelow } from '../../../../src/overworld/dungeon/grid-search';
import {
  type CrackedState,
  countThinIce,
  findStrandingTurns,
  hasFallen,
  isExitOpen,
  readCrackedState,
  readThinIce,
} from '../../../../src/overworld/dungeon/puzzles/cracked';
import {
  type BuiltRoom,
  type PuzzleRoomSpec,
  type PuzzleState,
  PuzzleTheme,
  getPuzzle,
  getPuzzleSize,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  getDenseStraight,
  measureStraightRun,
} from '../../../../src/overworld/dungeon/puzzle-tree';
import expectPuzzleContract from './contract';

/** Seeds per depth: 50, a quarter of the usual 200, since each room is a long walk */
const SEEDS = 50;
const DEPTHS = 8;
const DIRECTIONS: Direction[] = [0, 1, 2, 3];
const WIDTH = 7;

/** A 5x3 room by hand with one thin tile at (3, 2), the doorways at either end of row 2 */
function buildHandRoom(): BuiltRoom {
  const tiles = new Uint8Array(WIDTH * 5);

  for (let y = 1; y <= 3; y++) {
    tiles.fill(FloorTile.Floor, y * WIDTH + 1, y * WIDTH + 6);
  }
  tiles[2 * WIDTH + 3] = FloorTile.Cracked;
  return {
    theme: PuzzleTheme.Cracked,
    room: { x: 1, y: 1, w: 5, h: 3, entry: 2 * WIDTH + 1, exit: 2 * WIDTH + 5 },
    tiles,
    width: WIDTH,
    start: { player: 2 * WIDTH + 1, extra: { broken: [], fell: false } satisfies CrackedState },
    doors: [],
    extra: null,
  };
}

/** A room of `w` by `h` cells built by the theme, doorways on opposite sides of its middle row */
function buildRoom(seed: string, depth: number, w: number, h: number): BuiltRoom {
  const spec = getPuzzle(PuzzleTheme.Cracked);
  const width = w + 4;
  const tiles = new Uint8Array(width * (h + 4));
  const y = 2 + (h >> 1);
  const room = { x: 2, y: 2, w, h, entry: y * width + 2, exit: y * width + 1 + w };

  for (let row = 2; row < 2 + h; row++) {
    tiles.fill(FloorTile.Floor, row * width + 2, row * width + 2 + w);
  }
  return spec.build(new AleaRNG(seed), room, depth, tiles, width);
}

/** The states a walker reaches without falling, and for each whether the exit can still be reached by crossing every tile */
interface Reach {
  states: PuzzleState[];
  /** Whether a state can still finish: reach the exit without falling */
  finishes: boolean[];
  /** The index of each state by its key */
  index: Map<string, number>;
  /** The states each move from a state leads to, by index, the fallen ones left out */
  next: number[][];
}

function readKey(state: PuzzleState): string {
  return `${state.player}|${readCrackedState(state).broken.join(',')}`;
}

/** Every state of a small room, walked through the theme's own step, to a cap of 100,000 */
function walkRoom(spec: PuzzleRoomSpec, built: BuiltRoom): Reach {
  const states: PuzzleState[] = [built.start];
  const index = new Map<string, number>([[readKey(built.start), 0]]);
  const next: number[][] = [];

  for (let at = 0; at < states.length; at++) {
    expect(states.length).toBeLessThan(100_000);
    next.push([]);
    for (const move of DIRECTIONS) {
      const moved = spec.step(built, states[at], move).state;

      if (moved === states[at] || hasFallen(moved)) {
        continue;
      }

      const key = readKey(moved);
      let found = index.get(key);

      if (found == null) {
        found = states.length;
        index.set(key, found);
        states.push(moved);
      }
      next[at].push(found);
    }
  }

  // A state finishes when the exit follows from it; walk the moves backwards from the exit states
  const finishes: boolean[] = [];
  const before: number[][] = [];

  for (const state of states) {
    finishes.push(state.player === built.room.exit);
    before.push([]);
  }
  for (const [at, ahead] of next.entries()) {
    for (const to of ahead) {
      before[to].push(at);
    }
  }

  const queue: number[] = [];

  for (const [at, done] of finishes.entries()) {
    if (done) {
      queue.push(at);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    for (const back of before[queue[head]]) {
      if (!finishes[back]) {
        finishes[back] = true;
        queue.push(back);
      }
    }
  }
  return { states, finishes, index, next };
}

/** Whether a walker standing on `state` could step onto a broken tile, which is a fall */
function canFall(spec: PuzzleRoomSpec, built: BuiltRoom, state: PuzzleState): boolean {
  for (const move of DIRECTIONS) {
    if (hasFallen(spec.step(built, state, move).state)) {
      return true;
    }
  }
  return false;
}

/** The move from a state that lands the walker on `cell`, or undefined */
function findMove(
  spec: PuzzleRoomSpec,
  built: BuiltRoom,
  state: PuzzleState,
  cell: number,
): Direction | undefined {
  for (const move of DIRECTIONS) {
    if (spec.step(built, state, move).state.player === cell) {
      return move;
    }
  }
  return undefined;
}

/** The way out of a room from one of its doorways: the direction of its neighbour that is open ground outside it */
function findOutward(floor: Floor, doorway: number, index: number): Direction {
  for (const move of DIRECTIONS) {
    const next = findNextCell(floor, doorway, move);

    if (
      next >= 0 &&
      findPuzzleAt(floor, next) !== index &&
      !isTile(floor.tiles, next, FloorTile.Wall)
    ) {
      return move;
    }
  }
  throw new Error('A doorway of a room leads nowhere');
}

/** The moves of a solution replayed from the start, with the state after each */
function replay(spec: PuzzleRoomSpec, built: BuiltRoom, moves: Direction[]): PuzzleState[] {
  const states = [built.start];

  for (const move of moves) {
    states.push(spec.step(built, states[states.length - 1], move).state);
  }
  return states;
}

describe('the thin ice puzzle theme', () => {
  const spec = getPuzzle(PuzzleTheme.Cracked);

  it('is registered by the glob over puzzles/*.ts, with a room 9 to 13 cells a side', () => {
    expect(spec.theme).toBe(PuzzleTheme.Cracked);
    expect(getPuzzleSize(spec)).toEqual([9, 13, 9, 13]);
  });

  it('keeps the puzzle contract', () => {
    expectPuzzleContract(spec, SEEDS);
  }, 180_000);

  it('holds a tile once: it breaks as the walker steps off it and drops them on a second step', () => {
    const built = buildHandRoom();
    const crack = 2 * WIDTH + 3;
    const onto = spec.step(built, { player: 2 * WIDTH + 2, extra: built.start.extra }, 1);

    // Onto the tile, nothing is broken while the walker stands on it
    expect(onto.state.player).toBe(crack);
    expect(readCrackedState(onto.state).broken).toEqual([]);
    expect(onto.changed).toEqual([]);

    // Off it, the tile breaks
    const off = spec.step(built, onto.state, 1);

    expect(off.changed).toEqual([crack]);
    expect(readCrackedState(off.state).broken).toEqual([crack]);
    expect(hasFallen(off.state)).toBe(false);

    // Back onto it, the walker falls, and goes no further
    const back = spec.step(built, off.state, 3);

    expect(back.state.player).toBe(crack);
    expect(hasFallen(back.state)).toBe(true);
    expect(spec.step(built, back.state, 3).state).toBe(back.state);
  });

  it('keeps the exit shut until every tile has cracked, and opens it on the last', () => {
    const built = buildHandRoom();
    const { tiles } = built;
    const exit = built.room.exit;
    const first = 2 * WIDTH + 2;
    const second = 2 * WIDTH + 3;
    const third = 2 * WIDTH + 4;

    // Two thin tiles in a row between the doorways, then a third
    tiles[first] = FloorTile.Cracked;
    tiles[third] = FloorTile.Cracked;
    expect(countThinIce(built)).toBe(3);

    // Stood on the last tile with two broken, the exit holds the walker and nothing cracks
    const early = { player: third, extra: { broken: [first], fell: false } satisfies CrackedState };
    const held = spec.step(built, early, 1);

    expect(held.state).toBe(early);
    expect(held.changed).toEqual([]);
    expect(isExitOpen(built, [first, second])).toBe(false);

    // With the other two broken, the step off the last tile breaks it and opens the way
    const ready = {
      player: third,
      extra: { broken: [first, second], fell: false } satisfies CrackedState,
    };
    const through = spec.step(built, ready, 1);

    expect(through.state.player).toBe(exit);
    expect(hasFallen(through.state)).toBe(false);
    expect(through.changed).toEqual([third, exit]);
    expect(isExitOpen(built, readCrackedState(through.state).broken)).toBe(true);
    expect(readCrackedState(through.state).broken).toEqual([first, second, third]);
  });

  it('is crossed once on the way through and the solution never falls', () => {
    const built = buildHandRoom();
    const moves = spec.solve(built);

    expect(moves).toEqual([1, 1, 1, 1]);

    const states = replay(spec, built, moves ?? []);

    for (const state of states) {
      expect(hasFallen(state)).toBe(false);
    }
    expect(states[states.length - 1].player).toBe(built.room.exit);
  });

  it('draws a list: the path joins the doorways, each cell once, and every cell off it is rock', () => {
    let rocky = 0;
    let rooms = 0;
    let bare = 0;
    let short = 0;

    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const w = 9 + ((seed + depth) % 5);
        const h = 9 + ((seed * 3 + depth) % 5);
        const built = buildRoom(`thin:${depth}:${seed}`, depth, w, h);
        const { room, tiles, width } = built;
        const where = `depth ${depth} seed ${seed}`;
        const kept = readThinIce(built);

        expect(kept, where).not.toBeNull();

        const path = kept?.path ?? [];
        const onPath = new Set(path);

        // Joined cell to cell, each once, entry first and exit last
        expect(onPath.size, where).toBe(path.length);
        expect(path[0], where).toBe(room.entry);
        expect(path.at(-1), where).toBe(room.exit);
        for (let at = 1; at < path.length; at++) {
          expect(
            Math.abs(path[at] - path[at - 1]) === 1 || Math.abs(path[at] - path[at - 1]) === width,
            where,
          ).toBe(true);
        }

        // Thin ice on every cell of the list but the exit; rock on every other cell
        let thin = 0;

        for (let index = 0; index < room.w * room.h; index++) {
          const cell = getRoomCell(room, width, index);

          if (onPath.has(cell)) {
            const expected = cell === room.exit ? FloorTile.Floor : FloorTile.Cracked;

            expect(tiles[cell], where).toBe(expected);
            thin += cell === room.exit ? 0 : 1;
          } else {
            expect(isTile(tiles, cell, FloorTile.Wall), where).toBe(true);
          }
        }
        expect(thin, where).toBe(path.length - 1);
        expect(countThinIce(built), where).toBe(thin);

        // Rock shapes the room: about 10 to 30% of it (cut rows and columns count), in paired blocks
        const rock = 1 - path.length / (w * h);

        expect(rock, where).toBeGreaterThanOrEqual(0.06);
        expect(rock, where).toBeLessThanOrEqual(0.36);
        expect(hasPairedWalls(tiles, width, h + 4), where).toBe(true);
        rocky += rock > 0.12 ? 1 : 0;
        rooms++;

        // Neither fallback was used: a room with no rock at all (the unmasked pass, no cuts) or the
        // way across (a path far shorter than the room)
        bare += rock === 0 ? 1 : 0;
        short += path.length < (w * h) / 2 ? 1 : 0;

        // Dense: no corridor, so no straight run past the limit (one more on a shallow floor)
        expect(measureStraightRun(path), where).toBeLessThanOrEqual(getDenseStraight(w, h) + 1);
      }
    }
    // Most rooms hold real rock, not just a cut row
    expect(rocky / rooms).toBeGreaterThan(0.8);
    expect(bare).toBe(0);
    expect(short).toBe(0);
  }, 120_000);

  it('holds wrong turns in every room, each one proved to strand a tile', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const built = buildRoom(`thin:turns:${depth}:${seed}`, depth, 11, 10);
        const path = readThinIce(built)?.path ?? [];

        expect(findStrandingTurns(path, built.width, 3).length, `depth ${depth} seed ${seed}`).toBe(
          3,
        );
      }
    }
  }, 120_000);

  it('walks the solution to the exit with it shut until the last tile', () => {
    for (let depth = 0; depth < DEPTHS; depth++) {
      for (let seed = 0; seed < SEEDS / 5; seed++) {
        const built = buildRoom(
          `thin:walk:${depth}:${seed}`,
          depth,
          11 + (seed % 3),
          9 + (seed % 4),
        );
        const where = `depth ${depth} seed ${seed}`;
        const moves = spec.solve(built) ?? [];
        const states = replay(spec, built, moves);
        const { exit } = built.room;
        const total = countThinIce(built);

        expect(moves.length, where).toBe(total);
        for (const [at, state] of states.entries()) {
          expect(hasFallen(state), where).toBe(false);
          // The exit is stood on only after the last move, with every tile broken
          expect(state.player === exit, where).toBe(at === moves.length);
        }
        expect(readCrackedState(states[moves.length]).broken.length, where).toBe(total);

        // One move short of it the exit is shut, whichever way the walker faces it
        const last = states[moves.length - 1];
        const lastMove = moves[moves.length - 1];
        const short = {
          player: last.player,
          extra: { broken: readCrackedState(last).broken.slice(1), fell: false },
        };

        expect(spec.step(built, short, lastMove).state, where).toBe(short);
      }
    }
  }, 120_000);

  it('never shuts a walker in: every reachable state can finish or fall, and a wrong turn can no longer finish', () => {
    let stranded = 0;

    for (let seed = 0; seed < 12; seed++) {
      // Small rooms, whose every state can be walked: 4 by 4 and 5 by 4 cells
      const w = 4 + (seed % 2);
      const built = buildRoom(`thin:small:${seed}`, seed % DEPTHS, w, 4);
      const reach = walkRoom(spec, built);
      const where = `seed ${seed}`;

      for (const [at, state] of reach.states.entries()) {
        // Neither a way to finish nor a fall is the state a walker could never leave
        expect(reach.finishes[at] || canFall(spec, built, state) || at === 0, where).toBe(true);
        stranded += reach.finishes[at] ? 0 : 1;
      }
      expect(reach.finishes[0], where).toBe(true);

      // A turn the proof calls stranding is a state that can no longer finish
      const path = readThinIce(built)?.path ?? [];
      const moves = spec.solve(built) ?? [];

      for (const [from, to] of findStrandingTurns(path, built.width)) {
        let state = built.start;

        for (let at = 0; at < from; at++) {
          state = spec.step(built, state, moves[at]).state;
        }

        const turn = findMove(spec, built, state, path[to]);
        const after = spec.step(built, state, turn ?? 0).state;

        expect(turn, where).toBeDefined();
        expect(reach.finishes[reach.index.get(readKey(after)) ?? -1], where).toBe(false);
      }
    }
    // The small rooms do hold states that can no longer finish
    expect(stranded).toBeGreaterThan(0);
  }, 120_000);

  it('never opens the exit from a stranded state, in rooms of the real size', () => {
    for (let seed = 0; seed < 10; seed++) {
      const built = buildRoom(`thin:stranded:${seed}`, 3, 11, 11);
      const path = readThinIce(built)?.path ?? [];
      const moves = spec.solve(built) ?? [];
      const turns = findStrandingTurns(path, built.width, 4);
      const rng = new AleaRNG(`thin:random:${seed}`);

      expect(turns.length).toBeGreaterThan(0);
      for (const [from, to] of turns) {
        let state = built.start;

        for (let at = 0; at < from; at++) {
          state = spec.step(built, state, moves[at]).state;
        }
        for (const move of DIRECTIONS) {
          const turned = spec.step(built, state, move).state;

          if (turned.player !== path[to]) {
            continue;
          }
          // A hundred random walks that never step back onto a broken tile
          for (let walk = 0; walk < 100; walk++) {
            let now = turned;

            for (let steps = 0; steps < 300; steps++) {
              const open: PuzzleState[] = [];

              for (const way of DIRECTIONS) {
                const moved = spec.step(built, now, way).state;

                if (moved !== now && !hasFallen(moved)) {
                  open.push(moved);
                }
              }
              if (open.length === 0) {
                break;
              }
              now = open[rollBelow(rng, open.length)];
              expect(now.player === built.room.exit).toBe(false);
            }
            // Whatever way it ended, the walker still had a broken tile to fall onto
            if (now !== turned) {
              expect(canFall(spec, built, now)).toBe(true);
            }
          }
        }
      }
    }
  }, 120_000);

  it('draws lair floors with thin ice rooms that solve and pass the floor walk', () => {
    let puzzled = 0;

    for (let seed = 0; seed < 20; seed++) {
      const floor = generateFloor({
        seedKey: `cracked-floor:${seed}`,
        floor: 1,
        kind: DungeonKind.Lair,
        theme: PuzzleTheme.Cracked,
        foes: [{ tier: 'guard', label: 'guard' }],
      });

      puzzled += floor.puzzles.length > 0 ? 1 : 0;
      expect(checkFloor(floor).ok).toBe(true);
      for (const puzzle of floor.puzzles) {
        expect(getPuzzle(PuzzleTheme.Cracked).solve(puzzle.built)).not.toBeNull();
        expect(puzzle.built.theme).toBe(PuzzleTheme.Cracked);
      }
    }
    expect(puzzled).toBeGreaterThan(15);
    expect(LAIR_THEMES).toContain(PuzzleTheme.Cracked);
  });

  it('walks a lair floor through the game rules: in at the entry, along the list, out at the exit', () => {
    const open: FloorOpenings = { beaten: new Set(), fieldMoves: new Set() };

    for (let seed = 0; seed < 8; seed++) {
      const floor = generateFloor({
        seedKey: `cracked-walk:${seed}`,
        floor: 2,
        kind: DungeonKind.Lair,
        theme: PuzzleTheme.Cracked,
        foes: [{ tier: 'guard', label: 'guard' }],
      });
      const [puzzle] = floor.puzzles;
      const built = puzzle.built;
      const { room } = built;
      const moves = spec.solve(puzzle.built) ?? [];
      const inward = turnBack(findOutward(floor, room.entry, 0));
      const outward = findOutward(floor, room.exit, 0);

      // In from the corridor onto the entry, which is thin ice
      let walk = {
        ...createFloorWalk(floor),
        cell: findNextCell(floor, room.entry, turnBack(inward)),
      };

      walk = stepFloor(walk, inward, open).walk;
      expect(walk.cell).toBe(room.entry);

      // A step off the entry and back onto it drops the walker
      const dropped = stepFloor(stepFloor(walk, moves[0], open).walk, turnBack(moves[0]), open);

      expect(dropped.walk.puzzle).not.toBeNull();
      expect(hasFallen(dropped.walk.puzzle?.state ?? built.start)).toBe(true);

      // Along the list, every step a move, the exit reached with every tile broken
      for (const move of moves) {
        const step = stepFloor(walk, move, open);

        expect(step.moved).toBe(true);
        walk = step.walk;
      }
      expect(walk.cell).toBe(room.exit);
      expect(isExitOpen(puzzle.built, readCrackedState(walk.puzzle?.state ?? null).broken)).toBe(
        true,
      );

      // Out of the room by the exit doorway
      const out = stepFloor(walk, outward, open);

      expect(out.moved).toBe(true);
      expect(out.walk.puzzle).toBeNull();
      expect(findPuzzleAt(floor, out.walk.cell)).toBe(-1);
    }
  });

  it('paints a whole tile solid, a broken one with a clear surround and a shut exit as a plate', () => {
    expect(readCrackedPixel(false, 8, 8)[3]).toBeGreaterThan(200);
    expect(readCrackedPixel(true, 8, 8)[3]).toBe(255);
    expect(readCrackedPixel(true, 0, 0)[3]).toBe(0);
    expect(readSealedPixel(8, 7)[3]).toBe(255);
    expect(readSealedPixel(8, 3)).not.toEqual(readSealedPixel(8, 7));
  });
});
