import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../src/data/index';
import {
  CARPET_WIDTH,
  CHAMPION_HALL_ROWS,
  CHAMPION_STAIRS,
  COLONNADE_INSET,
  LEAGUE_HALL_WIDTH,
  LEAGUE_STAIRS_WIDTH,
  MEMBER_HALL_ROWS,
  MEMBER_STAIRS,
  STAIRS_WIDTH,
  STEP_RISE,
  SUMMIT_STAIRS,
} from '../../../src/data/overworld/dungeon-approaches';
import { LANDING_FLOOR, MEMBER_ROOMS } from '../../../src/data/overworld/dungeon-elite-four';
import { LEGEND_FLOOR } from '../../../src/data/overworld/dungeon-summit';
import { FloorTile, isTile, moveCell } from '../../../src/data/overworld/dungeon-floors';
import readRunner from '../../../src/canvas/dungeon/runner';
import { createFloorWalk, findFoesSeeing, stepFloor } from '../../../src/game/dungeon/rules';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
  getDungeonKey,
} from '../../../src/model/dungeon-record';
import type { Floor } from '../../../src/overworld/dungeon/floor';
import { readApproachLevels, readApproachWalls } from '../../../src/overworld/dungeon/approach';
import { drawRunFloor } from '../../../src/overworld/dungeon/run-floor';
import { checkFloor } from '../../../src/overworld/dungeon/solver';
import { findThinIslands } from '../../../src/overworld/dungeon/walls';

beforeAll(() => {
  registerGameData();
});

function createRun(kind: DungeonKind, floor: number, seed = 'a'): DungeonRunRecord {
  return {
    ...asDungeonRunRecord({
      id: 'run-a',
      ref: { kind, key: getDungeonKey(1, kind, 0, 4, -2, 7), cell: 7, windowAt: 10800000 },
      floor,
      status: 'active',
      party: ['a'],
    }),
    seedKey: `approach-${seed}`,
  };
}

/** The cells a walker reaches from the entry with the given foes beaten, by the walker's own rules */
function walkAround(floor: Floor, beaten: ReadonlySet<string>): Set<number> {
  const seen = new Set<number>([floor.entry]);
  const queue = [floor.entry];
  const openings = { beaten, fieldMoves: new Set<never>() };

  for (let head = 0; head < queue.length; head++) {
    for (const direction of [0, 1, 2, 3] as const) {
      const start = { ...createFloorWalk(floor), cell: queue[head] };
      const step = stepFloor(start, direction, openings);

      if (step.moved && !seen.has(step.walk.cell)) {
        seen.add(step.walk.cell);
        queue.push(step.walk.cell);
      }
    }
  }
  return seen;
}

describe('the grand staircases', () => {
  it('keeps the lengths in order: Summit, then Champion, then between the members', () => {
    expect(SUMMIT_STAIRS).toBeGreaterThan(CHAMPION_STAIRS);
    expect(CHAMPION_STAIRS).toBeGreaterThan(MEMBER_STAIRS);
    expect(MEMBER_STAIRS).toBeGreaterThanOrEqual(10);
    expect(STAIRS_WIDTH).toBeGreaterThanOrEqual(3);

    const summit = drawRunFloor(createRun(DungeonKind.Summit, LEGEND_FLOOR));
    const league = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));

    expect(summit.flights?.map((flight) => flight.h)).toEqual([SUMMIT_STAIRS]);
    expect(league.flights?.map((flight) => flight.h)).toEqual([
      MEMBER_STAIRS,
      MEMBER_STAIRS,
      MEMBER_STAIRS,
      CHAMPION_STAIRS,
    ]);
    for (const flight of summit.flights ?? []) {
      expect(flight.w).toBe(STAIRS_WIDTH);
    }
    for (const flight of league.flights ?? []) {
      expect(flight.w).toBe(LEAGUE_STAIRS_WIDTH);
    }
  });

  it('draws floors that pass the solver and leave no thin wall, on every seed', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (const [kind, floor] of [
        [DungeonKind.Summit, LEGEND_FLOOR],
        [DungeonKind.EliteFour, LANDING_FLOOR],
      ] as const) {
        const drawn = drawRunFloor(createRun(kind, floor, `${seed}`));

        expect(checkFloor(drawn).ok).toBe(true);
        expect(findThinIslands(drawn.tiles, drawn.width, drawn.height)).toEqual([]);
        for (const flight of drawn.flights ?? []) {
          for (let cell = 0; cell < flight.h * flight.w; cell++) {
            const at =
              (flight.y + Math.floor(cell / flight.w)) * drawn.width + flight.x + (cell % flight.w);

            expect(drawn.tiles[at]).not.toBe(FloorTile.Wall);
          }
        }
      }
    }
  });

  it('walks the Summit stairs from the foyer to the legend with nobody in the way', () => {
    const floor = drawRunFloor(createRun(DungeonKind.Summit, LEGEND_FLOOR));
    const legend = floor.foes[0];
    const reached = walkAround(floor, new Set());

    expect(legend.tier).toBe('boss');
    expect(reached.has(moveCell(legend.cell, 2, floor.width))).toBe(true);
  });

  it('keeps each League staircase shut until the member before is beaten', () => {
    const floor = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));
    const members = floor.foes.filter((foe) => foe.tier === 'guard');
    const champion = floor.foes.find((foe) => foe.tier === 'boss');
    const beaten = new Set<string>();

    expect(members).toHaveLength(MEMBER_ROOMS);
    expect(champion).toBeDefined();
    for (let done = 0; done <= MEMBER_ROOMS; done++) {
      const reached = walkAround(floor, beaten);

      // The hall at the head of each flight is reached once the member at its foot is beaten
      for (const [index, flight] of (floor.flights ?? []).entries()) {
        const head = flight.y * floor.width + flight.x + 2;

        expect(reached.has(head), `${done} beaten, flight ${index}`).toBe(index < done);
      }

      // The Champion's seat is open only to a player who has beaten all four
      const before = champion == null ? -1 : moveCell(champion.cell, 2, floor.width);

      expect(reached.has(before)).toBe(done === MEMBER_ROOMS);
      if (done < MEMBER_ROOMS) {
        beaten.add(members[done].id);
      }
    }
  });

  it('has each member see the rows before them, so the way to the seal cannot slip by', () => {
    const floor = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));
    const first = floor.rooms[0];
    const member = floor.foes[0];

    // The member stands in the top row, facing the way in, and sees the three rows before them across the hall
    expect(member.cell).toBe(first.y * floor.width + first.x + (first.w >> 1));
    expect(member.facing).toBe(2);
    for (let row = 1; row <= 3; row++) {
      for (let x = first.x; x < first.x + first.w; x++) {
        const cell = (first.y + row) * floor.width + x;

        expect(findFoesSeeing(floor, cell).map((foe) => foe.id)).toContain(member.id);
      }
    }
    // Nobody sees the player on the very first cell, or the cell four rows before the member
    expect(findFoesSeeing(floor, floor.entry)).toEqual([]);
    expect(findFoesSeeing(floor, (first.y + 4) * floor.width + first.x + 4)).toEqual([]);
    // A beaten member sees nobody
    expect(
      findFoesSeeing(floor, (first.y + 1) * floor.width + first.x + 4, {
        beaten: new Set([member.id]),
        fieldMoves: new Set(),
      }),
    ).toEqual([]);
  });

  it("builds the League grand: wide halls, the Champion's the deepest, a colonnade down each side", () => {
    const floor = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));
    const rows: number[] = [];

    for (const room of floor.rooms) {
      expect(room.w).toBe(LEAGUE_HALL_WIDTH);
      rows.push(room.h);

      // A column every other row down both lines, the guard's row and the way in left clear
      const lines = [room.x + COLONNADE_INSET, room.x + room.w - 1 - COLONNADE_INSET];

      for (let y = room.y; y < room.y + room.h; y++) {
        for (const x of lines) {
          const standing = y > room.y && y < room.y + room.h - 1 && (y - room.y) % 2 === 1;

          expect(isTile(floor.tiles, y * floor.width + x, FloorTile.Pillar), `${x},${y}`).toBe(
            standing,
          );
        }
      }
    }
    expect(rows).toEqual([
      MEMBER_HALL_ROWS,
      MEMBER_HALL_ROWS,
      MEMBER_HALL_ROWS,
      MEMBER_HALL_ROWS,
      CHAMPION_HALL_ROWS,
    ]);
  });

  it('stands each member, the Champion and the legend at the north end of a deep hall', () => {
    for (const [kind, at] of [
      [DungeonKind.Summit, LEGEND_FLOOR],
      [DungeonKind.EliteFour, LANDING_FLOOR],
    ] as const) {
      const floor = drawRunFloor(createRun(kind, at));

      for (const foe of floor.foes) {
        const room = floor.rooms[foe.room];

        // In the top row, with at least five carpet cells between them and the hall's south edge
        expect(Math.floor(foe.cell / floor.width)).toBe(room.y);
        expect(room.h - 2).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('is walked in from the south end of the first hall, on the carpet, facing north', () => {
    for (const [kind, at] of [
      [DungeonKind.Summit, LEGEND_FLOOR],
      [DungeonKind.EliteFour, LANDING_FLOOR],
    ] as const) {
      const floor = drawRunFloor(createRun(kind, at));
      const first = floor.rooms[0];
      const column = floor.entry % floor.width;
      const walk = createFloorWalk(floor);

      expect(Math.floor(floor.entry / floor.width)).toBe(first.y + first.h - 1);
      expect(column).toBe(first.x + (first.w >> 1));
      expect(walk.facing).toBe(0);
      expect(floor.stairs).toBeNull();
    }
  });

  it('lays a carpet three cells wide from the entry up every flight to the last seat', () => {
    const floor = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));
    const carpet = readRunner(floor);
    const seat = floor.foes.find((foe) => foe.tier === 'boss');
    const column = floor.entry % floor.width;

    expect(seat).toBeDefined();
    for (
      let row = Math.floor((seat?.cell ?? 0) / floor.width);
      row * floor.width < floor.entry;
      row++
    ) {
      for (let x = column - 1; x <= column + 1; x++) {
        expect(carpet.has(row * floor.width + x), `row ${row} column ${x}`).toBe(true);
      }
      expect(carpet.has(row * floor.width + column - CARPET_WIDTH), `row ${row} outside`).toBe(
        false,
      );
    }
  });

  it('climbs: each step row stands a level over the one south, each hall over the last', () => {
    for (const [kind, at] of [
      [DungeonKind.Summit, LEGEND_FLOOR],
      [DungeonKind.EliteFour, LANDING_FLOOR],
    ] as const) {
      const floor = drawRunFloor(createRun(kind, at));
      const levels = readApproachLevels(floor);

      for (const flight of floor.flights ?? []) {
        for (let row = flight.y + flight.h - 1; row >= flight.y; row--) {
          expect(levels[row] - levels[row + 1]).toBe(STEP_RISE);
        }
      }
      // Halls are flat and rise from the south up, the Champion's or the legend's highest
      let last = -1;

      for (const room of [...floor.rooms].toSorted((one, two) => two.y - one.y)) {
        for (let row = room.y; row < room.y + room.h; row++) {
          expect(levels[row]).toBe(levels[room.y]);
        }
        expect(levels[room.y]).toBeGreaterThan(last);
        last = levels[room.y];
      }
    }
  });

  it('stands flat-topped walls over each hall and the flight above it, a level over the flight', () => {
    const floor = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));
    const levels = readApproachLevels(floor);
    const walls = readApproachWalls(floor);

    for (const flight of floor.flights ?? []) {
      // Beside the flight the wall is flat, a level over its top row
      for (let row = flight.y; row < flight.y + flight.h; row++) {
        expect(walls[row]).toBe(levels[flight.y] + 1);
      }
    }
    // Every row up to the way in stands its wall over its own floor, and the rock south of the
    // way in is level with it, so no wall stands between the camera and the first hall
    const entryRow = Math.floor(floor.entry / floor.width);

    for (let row = 0; row <= entryRow; row++) {
      expect(walls[row]).toBeGreaterThan(levels[row]);
    }
    for (let row = entryRow + 1; row < floor.height; row++) {
      expect(walls[row]).toBe(levels[entryRow]);
    }
  });
});
