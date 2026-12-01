import { describe, expect, it } from 'vitest';
import { LAIR_THEMES, moveCell, turnBack } from '../../../../src/data/overworld/dungeon-floors';
import {
  type Direction,
  type Floor,
  FloorTile,
  generateFloor,
  isTile,
} from '../../../../src/overworld/dungeon/floor';
import {
  type BuiltRoom,
  PuzzleTheme,
  type PuzzleWing,
  getPuzzle,
  getPuzzleSize,
  getPuzzleThemes,
  isWing,
} from '../../../../src/overworld/dungeon/puzzles/index';
import {
  type ClueRoom,
  findClueArrival,
  findClueExit,
  getClueRocks,
  readClueChain,
  readClueLinks,
} from '../../../../src/overworld/dungeon/puzzles/clues';
import { expectWingContract } from './contract';

/** Seeds per depth: 50, a quarter of the usual 200 */
const SEEDS = 50;
const DEPTHS = 8;
const DIRECTIONS: Direction[] = [0, 1, 2, 3];

interface Sample {
  floor: Floor;
  built: BuiltRoom;
  wing: PuzzleWing;
  depth: number;
  seed: number;
}

/** A floor of the theme, as the lair and the other floor-level themes' tests ask for one */
function drawFloor(depth: number, seed: number): Floor {
  return generateFloor({
    seedKey: `clues:${seed}`,
    floor: depth,
    kind: seed % 2 === 0 ? 1 : 2,
    theme: PuzzleTheme.Clues,
    foes: [
      { tier: seed % 2 === 0 ? 'room' : 'horde', label: 'one' },
      { tier: 'room', label: 'two' },
      depth === DEPTHS - 1 ? { tier: 'boss', label: 'boss' } : { tier: 'guard', label: 'guard' },
    ],
    branchEnds: seed % 3 === 0 ? 'trainers' : undefined,
  });
}

/** Every sampled floor with its wing, read once for the whole file */
const SAMPLES: Sample[] = [];
let fellBack = 0;

for (let depth = 0; depth < DEPTHS; depth++) {
  for (let seed = 0; seed < SEEDS; seed++) {
    const floor = drawFloor(depth, seed);
    const puzzle = floor.puzzles.at(0);

    if (puzzle == null || !isWing(puzzle.built.room)) {
      fellBack++;
      continue;
    }
    SAMPLES.push({ floor, built: puzzle.built, wing: puzzle.built.room, depth, seed });
  }
}

/** Where each room's centre is, as a floor cell */
function findCentre(room: { x: number; y: number; w: number; h: number }, width: number): number {
  return (room.y + (room.h >> 1)) * width + room.x + (room.w >> 1);
}

/** The id of the room a cell lies in */
function findRoomId(wing: PuzzleWing, cell: number, width: number): number {
  const x = cell % width;
  const y = Math.floor(cell / width);

  for (const room of wing.rooms) {
    if (x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h) {
      return room.id;
    }
  }
  return -1;
}

/**
 * Every move out of a room as the walker takes it: from the room's middle, through the theme's own
 * step, the pad each warp stepped onto and the cell it lands on, by the pad's side
 */
function collectWarps(sample: Sample, from: number): Map<number, number> {
  const spec = getPuzzle(PuzzleTheme.Clues);
  const { built, floor } = sample;
  const warps = new Map<number, number>();
  const seen = new Set<number>([from]);
  const queue = [from];

  for (let head = 0; head < queue.length; head++) {
    for (const move of DIRECTIONS) {
      const state = { player: queue[head], extra: null };
      const next = spec.step(built, state, move).state;
      const target = moveCell(queue[head], move, floor.width);

      if (next.player === queue[head]) {
        continue;
      }
      if (next.extra != null) {
        warps.set(target, next.player);
      } else if (!seen.has(next.player)) {
        seen.add(next.player);
        queue.push(next.player);
      }
    }
  }
  return warps;
}

/** The cells of a room that hold a rock tile, in floor order */
function listRocks(floor: Floor, room: { x: number; y: number; w: number; h: number }): number[] {
  const rocks: number[] = [];

  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (isTile(floor.tiles, y * floor.width + x, FloorTile.Stone)) {
        rocks.push(y * floor.width + x);
      }
    }
  }
  return rocks;
}

/** The chain's rooms of a sample, in order */
function readChain(sample: Sample): ClueRoom[] {
  return readClueChain(sample.built).rooms;
}

describe('the clue puzzle theme', () => {
  it('is registered by the glob, and the lairs list it', () => {
    expect(getPuzzle(PuzzleTheme.Clues).theme).toBe(PuzzleTheme.Clues);
    expect(PuzzleTheme.Clues).toBe(11);
    expect(LAIR_THEMES).toContain(PuzzleTheme.Clues);
    expect(getPuzzleThemes()).toContain(PuzzleTheme.Clues);
    expect(getPuzzle(PuzzleTheme.Clues).tiles).toEqual([FloorTile.Pad, FloorTile.Stone]);
  });

  it('keeps the wing contract', () => {
    expectWingContract(getPuzzle(PuzzleTheme.Clues), SEEDS);
  }, 600_000);

  it('never falls back to the maze: the fallback is pinned at zero', () => {
    expect(SAMPLES.length + fellBack).toBe(DEPTHS * SEEDS);
    expect(fellBack).toBe(0);
  });

  it('gives its clue rooms the theme size, large enough for twelve rocks', () => {
    const [minW, , minH] = getPuzzleSize(getPuzzle(PuzzleTheme.Clues));

    for (const sample of SAMPLES) {
      for (const room of readChain(sample)) {
        const wingRoom = sample.wing.rooms[room.room];

        expect(wingRoom.role).toBe('puzzle');
        expect(wingRoom.w).toBeGreaterThanOrEqual(minW);
        expect(wingRoom.h).toBeGreaterThanOrEqual(minH);
      }
    }
  });

  it('chains more rooms with depth: 3 at depth 0, 7 at depth 7', () => {
    const lengths = [3, 4, 4, 5, 5, 6, 6, 7];

    for (const sample of SAMPLES) {
      expect(readChain(sample).length).toBe(lengths[sample.depth]);
    }
  });

  it('holds as many rocks in a room as its right exit names, none touching a wall or blocking an exit', () => {
    for (const sample of SAMPLES) {
      const { floor, wing } = sample;
      const where = `depth ${sample.depth} seed ${sample.seed}`;

      for (const clue of readChain(sample)) {
        const room = wing.rooms[clue.room];
        const rocks = listRocks(floor, room);

        expect([3, 6, 9, 12], where).toContain(rocks.length);
        expect(rocks.length, where).toBe(getClueRocks(clue.right));
        expect(rocks, where).toEqual(clue.rocks.toSorted((one, two) => one - two));

        for (const cell of rocks) {
          // A cell of floor stands between a rock and the room's side, and no rock stands on the lines to the pads
          const x = (cell % floor.width) - room.x;
          const y = Math.floor(cell / floor.width) - room.y;

          expect(x, where).toBeGreaterThan(0);
          expect(y, where).toBeGreaterThan(0);
          expect(x, where).toBeLessThan(room.w - 1);
          expect(y, where).toBeLessThan(room.h - 1);
          expect(x, where).not.toBe(room.w >> 1);
          expect(y, where).not.toBe(room.h >> 1);
        }

        // Every exit is reached by a walk from the room's middle, so no rock shuts one
        const warps = collectWarps(sample, findCentre(room, floor.width));

        expect(warps.size, where).toBe(4);
      }
    }
  });

  it('leads each exit where it is defined: next, the first room, or a dead end and back', () => {
    for (const sample of SAMPLES) {
      const { floor, wing } = sample;
      const where = `depth ${sample.depth} seed ${sample.seed}`;
      const chain = readChain(sample);
      const table = readClueLinks(sample.built);
      const lobby = wing.rooms[0];
      let first = -1;

      // The chain's start: the lobby's pad lands just inside the side opposite it in clue room 1
      for (const side of DIRECTIONS) {
        const pad = findClueExit(lobby, side, floor.width);

        if (table.has(pad)) {
          first = table.get(pad) ?? -1;
          expect(first, where).toBe(
            findClueArrival(wing.rooms[chain[0].room], turnBack(side), floor.width),
          );
        }
      }
      expect(first, where).toBeGreaterThan(0);
      let ends = 0;
      let wrong = 0;

      for (const [at, clue] of chain.entries()) {
        const room = wing.rooms[clue.room];
        const warps = collectWarps(sample, findCentre(room, floor.width));
        const nextRoom = at + 1 < chain.length ? wing.rooms[chain[at + 1].room] : wing.rooms[1];

        for (const direction of DIRECTIONS) {
          const pad = findClueExit(room, direction, floor.width);
          const landed = warps.get(pad);

          expect(isTile(floor.tiles, pad, FloorTile.Pad), where).toBe(true);
          if (direction === clue.right) {
            expect(landed, where).toBe(findClueArrival(nextRoom, turnBack(direction), floor.width));
          } else if (direction === turnBack(clue.right)) {
            // The opposite exit lands in a stash or a fight room, whose only pad leads back
            const end = wing.rooms[findRoomId(wing, landed ?? -1, floor.width)];

            expect(end.id, where).toBe(clue.end);
            expect(['stash', 'fight'], where).toContain(end.role);

            const back = collectWarps(sample, landed ?? 0);

            // It lands one cell inside the pad the walker left the clue room by
            expect([...back.values()], where).toEqual([
              findClueArrival(room, direction, floor.width),
            ]);
            ends++;
          } else {
            // A wrong exit puts the walker on the chain's start cell
            expect(landed, where).toBe(first);
            wrong++;
          }
        }
      }

      // Every dead end of the floor hangs off a clue room's opposite exit
      let dead = 0;

      for (const room of wing.rooms) {
        dead += room.role === 'stash' || room.role === 'fight' ? 1 : 0;
      }
      expect(ends, where).toBe(dead);
      expect(ends, where).toBe(chain.length);
      expect(wrong, where).toBe(2 * chain.length);
    }
  });

  it('lands the walker on a free cell beside a pad, from where all four pads can be reached', () => {
    for (const sample of SAMPLES) {
      const { floor, wing, built } = sample;
      const where = `depth ${sample.depth} seed ${sample.seed}`;
      const foes = new Set<number>();

      for (const foe of floor.foes) {
        foes.add(foe.cell);
      }
      for (const landing of readClueLinks(built).values()) {
        expect(isTile(floor.tiles, landing, FloorTile.Floor), where).toBe(true);
        expect(foes.has(landing), where).toBe(false);
      }
      for (const clue of readChain(sample)) {
        for (const side of DIRECTIONS) {
          const cell = findClueArrival(wing.rooms[clue.room], side, floor.width);

          expect(isTile(floor.tiles, cell, FloorTile.Floor), where).toBe(true);
          expect(collectWarps(sample, cell).size, where).toBe(4);
        }
      }
    }
  });

  it('reaches the stairs only through every chain room by its right exit', () => {
    for (const sample of SAMPLES) {
      const { floor, wing, built } = sample;
      const where = `depth ${sample.depth} seed ${sample.seed}`;
      const chain = readChain(sample);
      const table = readClueLinks(built);

      // Rooms reached from the entry room when the pad `cut` is left out
      const reach = (cut: number): Set<number> => {
        const rooms = new Set<number>([0]);
        const queue = [0];

        for (let head = 0; head < queue.length; head++) {
          for (const [pad, landing] of table) {
            const from = findRoomId(wing, pad, floor.width);
            const to = findRoomId(wing, landing, floor.width);

            if (pad !== cut && from === queue[head] && !rooms.has(to)) {
              rooms.add(to);
              queue.push(to);
            }
          }
        }
        return rooms;
      };

      expect(reach(-1).has(1), where).toBe(true);
      for (const clue of chain) {
        const pad = findClueExit(wing.rooms[clue.room], clue.right, floor.width);

        expect(reach(pad).has(1), where).toBe(false);
      }

      // The lobby's only pad leads on to the first clue room
      const lobby = [...table.keys()].filter((pad) => findRoomId(wing, pad, floor.width) === 0);

      expect(lobby, where).toHaveLength(1);
    }
  });

  it('spreads the right exit over the four directions, a quarter of the rooms each', () => {
    const rights = [0, 0, 0, 0];
    let rooms = 0;

    for (const sample of SAMPLES) {
      for (const clue of readChain(sample)) {
        rights[clue.right]++;
        rooms++;
      }
    }
    for (const direction of DIRECTIONS) {
      expect(rights[direction] / rooms).toBeGreaterThan(0.2);
      expect(rights[direction] / rooms).toBeLessThan(0.3);
    }
  });

  it('gives every room four identical pads, one on the middle of each side', () => {
    for (const sample of SAMPLES) {
      const { floor, wing } = sample;

      for (const clue of readChain(sample)) {
        const room = wing.rooms[clue.room];

        // Every side carries a pad on its middle cell
        for (const direction of DIRECTIONS) {
          const pad = findClueExit(room, direction, floor.width);

          expect(isTile(floor.tiles, pad, FloorTile.Pad)).toBe(true);
        }
      }
    }
  });

  it('solves within its band and the solution replays to the stairs', () => {
    const spec = getPuzzle(PuzzleTheme.Clues);

    for (const sample of SAMPLES) {
      const { built } = sample;
      const moves = spec.solve(built);
      const [least, most] = spec.band(sample.depth);

      expect(moves).not.toBeNull();
      expect(moves?.length).toBeGreaterThanOrEqual(least);
      expect(moves?.length).toBeLessThanOrEqual(most);

      let state = built.start;

      for (const move of moves ?? []) {
        state = spec.step(built, state, move).state;
      }
      expect(state.player).toBe(built.room.exit);
    }
  });

  it("holds still against a rock tile and against the room's rim", () => {
    const spec = getPuzzle(PuzzleTheme.Clues);
    const [sample] = SAMPLES;
    const { floor, built } = sample;
    const [first] = readChain(sample);
    let tried = 0;

    // A move into a rock from the open cell before it changes nothing
    for (const rock of first.rocks) {
      for (const move of DIRECTIONS) {
        const before = moveCell(rock, turnBack(move), floor.width);

        if (isTile(floor.tiles, before, FloorTile.Floor)) {
          const state = { player: before, extra: null };

          expect(spec.step(built, state, move).state).toBe(state);
          tried++;
        }
      }
    }
    expect(tried).toBeGreaterThan(0);
  });
});
