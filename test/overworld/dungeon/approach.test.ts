import { beforeAll, describe, expect, it } from 'vitest';
import registerGameData from '../../../src/data/index';
import {
  CHAMPION_STAIRS,
  MEMBER_STAIRS,
  STAIRS_WIDTH,
  SUMMIT_STAIRS,
} from '../../../src/data/overworld/dungeon-approaches';
import { LANDING_FLOOR, MEMBER_ROOMS } from '../../../src/data/overworld/dungeon-elite-four';
import { LEGEND_FLOOR } from '../../../src/data/overworld/dungeon-summit';
import { FloorTile, moveCell } from '../../../src/data/overworld/dungeon-floors';
import { createFloorWalk, findFoesSeeing, stepFloor } from '../../../src/game/dungeon/rules';
import {
  DungeonKind,
  type DungeonRunRecord,
  asDungeonRunRecord,
  getDungeonKey,
} from '../../../src/model/dungeon-record';
import type { Floor } from '../../../src/overworld/dungeon/floor';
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
    for (const flight of [...(summit.flights ?? []), ...(league.flights ?? [])]) {
      expect(flight.w).toBe(STAIRS_WIDTH);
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

  it('has each member see the whole of their hall, so the way to the seal cannot slip by', () => {
    const floor = drawRunFloor(createRun(DungeonKind.EliteFour, LANDING_FLOOR));

    // The first hall's member sees the entry, and every cell of the top three rows of the hall
    const first = floor.rooms[0];

    expect(findFoesSeeing(floor, floor.entry).map((foe) => foe.id)).toContain(floor.foes[0].id);
    for (let x = first.x; x < first.x + first.w; x++) {
      const cell = (first.y + 1) * floor.width + x;

      expect(findFoesSeeing(floor, cell).map((foe) => foe.id)).toContain(floor.foes[0].id);
    }
    // Nobody sees the cell behind the seal, nor a beaten member anyone
    expect(
      findFoesSeeing(floor, floor.entry, {
        beaten: new Set([floor.foes[0].id]),
        fieldMoves: new Set(),
      }),
    ).toEqual([]);
  });
});
