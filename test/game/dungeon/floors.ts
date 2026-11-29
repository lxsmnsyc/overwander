import { FloorTile } from '../../../src/data/overworld/dungeon-floors';
import type { DungeonRunRecord } from '../../../src/model/dungeon-record';
import type { Floor, FloorFoe } from '../../../src/overworld/dungeon/floor';
import {
  type BuiltRoom,
  type PuzzleRoomSpec,
  PuzzleTheme,
} from '../../../src/overworld/dungeon/puzzles/index';
import { corridorFixture } from '../../dungeon/fixture-floors';

/** The corridor fixture's grid is 20 wide */
export const WIDTH = 20;

export function cellAt(x: number, y: number): number {
  return y * WIDTH + x;
}

/** The corridor fixture with a guard of sight 0 tucked in the second room's top corner */
export function guardedFixture(): Floor {
  const floor = corridorFixture();
  const guard: FloorFoe = {
    id: '0:1:1',
    tier: 'guard',
    label: 'fixture-guard',
    room: 1,
    cell: cellAt(13, 2),
    facing: 2,
    sight: 0,
  };

  return { ...floor, foes: [...floor.foes, guard] };
}

/** The guarded fixture on every floor of a run, its foe ids numbered for the floor */
export function drawGuardedFloor(run: DungeonRunRecord): Floor {
  const floor = guardedFixture();
  const foes: FloorFoe[] = [];

  for (const foe of floor.foes) {
    foes.push({ ...foe, id: foe.id.replace(/^0:/, `${run.floor}:`) });
  }
  return { ...floor, id: `fixture:${run.floor}`, foes };
}

/** The corridor fixture with its trainer swapped for a horde in the second room's middle */
export function hordeFixture(): Floor {
  const floor = corridorFixture();
  const horde: FloorFoe = {
    id: '0:1:0',
    tier: 'horde',
    label: 'fixture-horde',
    room: 1,
    cell: cellAt(15, 4),
    facing: 3,
    sight: 0,
  };

  return { ...floor, foes: [horde] };
}

/**
 * A theme for tests that counts the walker's moves in its state, so a
 * reset shows as the count back at 0
 */
export function createCountingPuzzle(): PuzzleRoomSpec {
  return {
    theme: PuzzleTheme.Ice,
    build: () => {
      throw new Error('built by hand');
    },
    solve: () => [],
    band: () => [0, 400],
    step: (built, state, direction) => {
      const { room, width } = built;
      const offsets = [-width, 1, width, -1];
      const to = state.player + offsets[direction];
      const x = to % width;
      const y = Math.floor(to / width);
      const inside = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;

      if (!inside) {
        return { state, changed: [] };
      }
      return { state: { player: to, extra: Number(state.extra) + 1 }, changed: [to] };
    },
    tiles: [],
  };
}

/** The corridor fixture with its second room a counting puzzle, entered from the corridor */
export function puzzleFixture(): Floor {
  const floor = corridorFixture();
  const room = { x: 13, y: 2, w: 5, h: 5, entry: cellAt(13, 4), exit: cellAt(17, 4) };
  const built: BuiltRoom = {
    theme: PuzzleTheme.Ice,
    room,
    tiles: floor.tiles,
    width: WIDTH,
    start: { player: room.entry, extra: 0 },
    doors: [],
    extra: null,
  };

  return {
    ...floor,
    foes: [],
    tiles: floor.tiles.slice(),
    puzzles: [
      {
        room: 1,
        theme: PuzzleTheme.Ice,
        gate: true,
        built,
        solved: (state) => state.player === room.exit,
      },
    ],
  };
}

/** The puzzle fixture with its room a cracked one: the tile at (14, 4) holds once */
export function crackedFixture(): Floor {
  const floor = puzzleFixture();
  const [puzzle] = floor.puzzles;

  floor.tiles[cellAt(14, 4)] = FloorTile.Cracked;
  return {
    ...floor,
    puzzles: [
      {
        ...puzzle,
        theme: PuzzleTheme.Cracked,
        built: {
          ...puzzle.built,
          theme: PuzzleTheme.Cracked,
          tiles: floor.tiles,
          start: { player: puzzle.built.room.entry, extra: { broken: [], fell: false } },
        },
      },
    ],
  };
}

/** A floor with a wall cut into the corridor at `x` */
export function walledFixture(x: number): Floor {
  const floor = corridorFixture();
  const tiles = floor.tiles.slice();

  tiles[cellAt(x, 4)] = FloorTile.Wall;
  return { ...floor, tiles };
}
