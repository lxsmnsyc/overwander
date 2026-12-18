import { describe, expect, it } from 'vitest';
import { FloorTile } from '../../../src/data/overworld/dungeon-floors';
import {
  type FloorOpenings,
  type FloorWalk,
  createFloorWalk,
  findFoesSeeing,
  findNextCell,
  stepFloor,
} from '../../../src/game/dungeon/rules';
import type { Direction } from '../../../src/data/overworld/dungeon-floors';
import { type Floor, generateFloor } from '../../../src/overworld/dungeon/floor';
import { registerPuzzle } from '../../../src/overworld/dungeon/puzzles/index';
import { corridorFixture, ladderFixture } from '../../dungeon/fixture-floors';
import { WING_THEME, createWingTestPuzzle } from '../../overworld/dungeon/puzzles/fixture-themes';
import {
  cellAt,
  createCountingPuzzle,
  guardedFixture,
  hordeFixture,
  puzzleFixture,
  walledFixture,
} from './floors';

const NOTHING_OPEN: FloorOpenings = { beaten: new Set(), fieldMoves: new Set() };

function walkFrom(floor: Floor, cell: number): FloorWalk {
  return { ...createFloorWalk(floor), cell };
}

function walkAll(walk: FloorWalk, ways: Direction[], openings = NOTHING_OPEN): FloorWalk {
  let at = walk;

  for (const way of ways) {
    at = stepFloor(at, way, openings).walk;
  }
  return at;
}

describe('stepFloor', () => {
  it('walks the corridor fixture from the entry and stops at rock', () => {
    const floor = corridorFixture();
    const start = createFloorWalk(floor);

    expect(start.cell).toBe(floor.entry);
    expect(walkAll(start, [1, 1, 1]).cell).toBe(cellAt(5, 4));

    // Rock above the room's top row
    const top = walkAll(start, [0, 0, 0, 0]);

    expect(top.cell).toBe(cellAt(2, 2));
    expect(top.facing).toBe(0);
  });

  it('does not wrap across the end of a row', () => {
    const floor = corridorFixture();
    const walk = walkFrom(floor, cellAt(2, 4));
    const step = stepFloor(walk, 3, NOTHING_OPEN);

    expect(step.moved).toBe(false);
    expect(step.walk.cell).toBe(cellAt(2, 4));
  });

  it('is held by a foe until the server says it is beaten', () => {
    const floor = corridorFixture();
    const foe = floor.foes[0];
    const walk = walkFrom(floor, cellAt(12, 4));

    expect(stepFloor(walk, 1, NOTHING_OPEN).moved).toBe(false);
    expect(stepFloor(walk, 1, { beaten: new Set([foe.id]), fieldMoves: new Set() }).walk.cell).toBe(
      foe.cell,
    );
  });

  it('walks into a horde as contact, without moving', () => {
    const floor = hordeFixture();
    const step = stepFloor(walkFrom(floor, cellAt(14, 4)), 1, NOTHING_OPEN);

    expect(step.contact?.id).toBe('0:1:0');
    expect(step.moved).toBe(false);
  });

  it('walks into a stairs guard that sees nobody as contact, and past one that sees', () => {
    const floor = guardedFixture();
    const from = walkFrom(floor, cellAt(13, 3));
    const step = stepFloor(from, 0, NOTHING_OPEN);

    expect(step.contact?.id).toBe('0:1:1');
    expect(step.moved).toBe(false);

    // A beaten guard is stood past
    const beaten = stepFloor(from, 0, { ...NOTHING_OPEN, beaten: new Set(['0:1:1']) });

    expect(beaten.contact).toBeNull();
    expect(beaten.moved).toBe(true);

    // A guard with a line of sight spots the walker instead, and is not walked into
    const sighted: Floor = { ...floor, foes: [] };

    for (const foe of floor.foes) {
      sighted.foes.push(foe.tier === 'guard' ? { ...foe, sight: 3 } : foe);
    }

    expect(stepFloor(walkFrom(sighted, cellAt(13, 3)), 0, NOTHING_OPEN).contact).toBeNull();
  });

  it('walks a ledge as floor, as the solver does', () => {
    const floor = corridorFixture();
    const tiles = floor.tiles.slice();

    tiles[cellAt(4, 4)] = FloorTile.Ledge;

    const ledged = { ...floor, tiles };

    expect(stepFloor(walkFrom(ledged, cellAt(4, 3)), 2, NOTHING_OPEN).walk.cell).toBe(cellAt(4, 4));
    expect(stepFloor(walkFrom(ledged, cellAt(3, 4)), 1, NOTHING_OPEN).walk.cell).toBe(cellAt(4, 4));
  });

  it('opens a lock only once its key is picked up', () => {
    const floor = corridorFixture();
    const tiles = floor.tiles.slice();

    tiles[cellAt(9, 4)] = FloorTile.Door;

    const locked: Floor = {
      ...floor,
      tiles,
      doors: [
        { id: '0:1:lock', kind: 'lock', room: 1, cells: [cellAt(9, 4)], pair: '0:0:key' },
        { id: '0:0:key', kind: 'key', room: 0, cells: [cellAt(6, 6)], pair: '0:1:lock' },
      ],
    };
    const before = walkFrom(locked, cellAt(8, 4));

    expect(stepFloor(before, 1, NOTHING_OPEN).moved).toBe(false);

    const keyed = walkAll(walkFrom(locked, cellAt(6, 5)), [2]);

    expect(keyed.keys.has('0:1:lock')).toBe(true);
    expect(stepFloor({ ...before, keys: keyed.keys }, 1, NOTHING_OPEN).walk.cell).toBe(
      cellAt(9, 4),
    );
  });

  it('keeps a field-move block shut without the move', () => {
    const floor = corridorFixture();
    const tiles = floor.tiles.slice();

    tiles[cellAt(9, 4)] = FloorTile.Block;

    const blocked: Floor = {
      ...floor,
      tiles,
      doors: [{ id: '0:1:cut', kind: 'cut', room: 1, cells: [cellAt(9, 4)], pair: null }],
    };
    const walk = walkFrom(blocked, cellAt(8, 4));

    expect(stepFloor(walk, 1, NOTHING_OPEN).moved).toBe(false);
    expect(stepFloor(walk, 1, { beaten: new Set(), fieldMoves: new Set(['cut']) }).moved).toBe(
      true,
    );
  });

  it('starts a puzzle room afresh on its first entry and keeps it on leaving', () => {
    registerPuzzle(createCountingPuzzle());

    const floor = puzzleFixture();
    const outside = walkFrom(floor, cellAt(12, 4));

    // Into the room through its doorway, then two moves the theme counts
    const entered = stepFloor(outside, 1, NOTHING_OPEN).walk;

    expect(entered.puzzle?.state).toEqual({ player: cellAt(13, 4), extra: 0 });

    const moved = walkAll(entered, [1, 3]);

    expect(moved.puzzle?.state.extra).toBe(2);

    // Out through the doorway and straight back in: the room stands as it was left
    const left = stepFloor(moved, 3, NOTHING_OPEN).walk;

    expect(left.puzzle).toBeNull();
    expect(left.cell).toBe(cellAt(12, 4));
    expect(stepFloor(left, 1, NOTHING_OPEN).walk.puzzle?.state.extra).toBe(2);

    // A new walk of the floor keeps no room
    const fresh = walkFrom(floor, cellAt(12, 4));

    expect(stepFloor(fresh, 1, NOTHING_OPEN).walk.puzzle?.state.extra).toBe(0);
  });

  it('enters a puzzle room only at a doorway', () => {
    registerPuzzle(createCountingPuzzle());

    const floor = puzzleFixture();
    const tiles = floor.tiles.slice();

    // A floor cell beside the room's side, off its two doorways
    tiles[cellAt(12, 3)] = FloorTile.Floor;

    const step = stepFloor(walkFrom({ ...floor, tiles }, cellAt(12, 3)), 1, NOTHING_OPEN);

    expect(step.moved).toBe(false);
  });
});

describe('behind', () => {
  it('starts on the cell below the entry, or on the entry where that is rock', () => {
    const floor = corridorFixture();
    const start = createFloorWalk(floor);

    expect(start.behind).toBe(start.cell + floor.width);

    const closed = createFloorWalk({ ...floor, entry: cellAt(2, 6) });

    expect(closed.behind).toBe(closed.cell);

    // A foe, a stash, the stairs or a door on that cell stands in the partner's way too
    const spot = cellAt(2, 5);
    const doored = floor.tiles.slice();

    doored[spot] = FloorTile.Door;
    expect(createFloorWalk({ ...floor, tiles: doored }).behind).toBe(floor.entry);
    expect(createFloorWalk({ ...floor, foes: [{ ...floor.foes[0], cell: spot }] }).behind).toBe(
      floor.entry,
    );
    expect(
      createFloorWalk({ ...floor, stashes: [{ ...floor.stashes[0], cell: spot }] }).behind,
    ).toBe(floor.entry);
    expect(createFloorWalk({ ...floor, stairs: spot }).behind).toBe(floor.entry);
  });

  it('is the cell a step left, and keeps it on a turn in place or a refused step', () => {
    const floor = corridorFixture();
    const start = createFloorWalk(floor);
    const stepped = stepFloor(start, 1, NOTHING_OPEN).walk;

    expect(stepped.behind).toBe(start.cell);

    const turned = stepFloor(stepped, 0, NOTHING_OPEN);

    expect(turned.moved).toBe(true);
    expect(turned.walk.behind).toBe(stepped.cell);

    // Rock above the room's top row: the step is refused and only turns
    const top = walkFrom(floor, cellAt(2, 2));
    const refused = stepFloor({ ...top, behind: cellAt(2, 3) }, 0, NOTHING_OPEN);

    expect(refused.moved).toBe(false);
    expect(refused.walk.behind).toBe(cellAt(2, 3));
  });

  it('follows a step inside a puzzle room and keeps still when the room refuses it', () => {
    registerPuzzle(createCountingPuzzle());

    const floor = puzzleFixture();
    const entered = stepFloor(walkFrom(floor, cellAt(12, 4)), 1, NOTHING_OPEN).walk;

    expect(entered.behind).toBe(cellAt(12, 4));

    const moved = stepFloor(entered, 1, NOTHING_OPEN).walk;

    expect(moved.behind).toBe(cellAt(13, 4));

    // Rock round the room's top: the theme refuses and the walker only turns
    const top = walkFrom(floor, cellAt(15, 2));
    const refused = stepFloor(
      {
        ...top,
        behind: cellAt(15, 3),
        puzzle: { index: 0, state: { player: cellAt(15, 2), extra: 0 } },
      },
      0,
      NOTHING_OPEN,
    );

    expect(refused.moved).toBe(false);
    expect(refused.walk.behind).toBe(cellAt(15, 3));
  });
});

describe('findFoesSeeing', () => {
  it('sees down the corridor up to its sight', () => {
    const floor = corridorFixture();

    expect(findFoesSeeing(floor, cellAt(9, 4))).toHaveLength(1);
    expect(findFoesSeeing(floor, cellAt(8, 4))).toHaveLength(0);
    expect(findFoesSeeing(floor, floor.entry)).toHaveLength(0);
  });

  it('is blocked by a wall', () => {
    const floor = walledFixture(11);

    expect(findFoesSeeing(floor, cellAt(12, 4))).toHaveLength(1);
    expect(findFoesSeeing(floor, cellAt(10, 4))).toHaveLength(0);
  });

  it('sees through a door only once it is open', () => {
    const floor = corridorFixture();
    const tiles = floor.tiles.slice();

    tiles[cellAt(11, 4)] = FloorTile.Door;
    tiles[cellAt(10, 4)] = FloorTile.Block;

    const doored: Floor = {
      ...floor,
      tiles,
      doors: [
        { id: '0:1:lock', kind: 'lock', room: 1, cells: [cellAt(11, 4)], pair: '0:0:key' },
        { id: '0:1:cut', kind: 'cut', room: 1, cells: [cellAt(10, 4)], pair: null },
      ],
    };
    const cutting: FloorOpenings = { beaten: new Set(), fieldMoves: new Set(['cut']) };

    expect(findFoesSeeing(doored, cellAt(9, 4))).toHaveLength(0);
    expect(findFoesSeeing(doored, cellAt(9, 4), cutting)).toHaveLength(0);
    expect(findFoesSeeing(doored, cellAt(9, 4), cutting, new Set(['0:1:lock']))).toHaveLength(1);
  });

  it('sees nobody once beaten, and a horde never does', () => {
    const floor = corridorFixture();

    expect(
      findFoesSeeing(floor, cellAt(12, 4), {
        beaten: new Set([floor.foes[0].id]),
        fieldMoves: new Set(),
      }),
    ).toHaveLength(0);
    expect(findFoesSeeing(hordeFixture(), cellAt(14, 4))).toHaveLength(0);
  });

  it('lets the ladder guard see the way to the stairs', () => {
    const floor = ladderFixture();
    const guard = floor.foes[0];

    expect(guard.tier).toBe('guard');
    expect(guard.sight).toBeGreaterThan(0);
    expect(findFoesSeeing(floor, findNextCell(floor, guard.cell, guard.facing))).toHaveLength(1);
  });
});

/** A walk's place and puzzle state as one key, for the search below */
function nameWalk(at: FloorWalk): string {
  return `${at.cell}|${JSON.stringify(at.puzzle?.state ?? null)}`;
}

/**
 * The shortest run of steps through `stepFloor` from `walk` to a step that
 * `goal` accepts, by a breadth-first search over the walker's cell and
 * puzzle state
 */
function findSteps(
  walk: FloorWalk,
  openings: FloorOpenings,
  goal: (step: ReturnType<typeof stepFloor>) => boolean,
): Direction[] | null {
  const seen = new Set([nameWalk(walk)]);
  let frontier: [FloorWalk, Direction[]][] = [[walk, []]];

  while (frontier.length > 0) {
    const next: [FloorWalk, Direction[]][] = [];

    for (const [at, ways] of frontier) {
      for (const way of [0, 1, 2, 3] as Direction[]) {
        const step = stepFloor(at, way, openings);

        if (goal(step)) {
          return [...ways, way];
        }
        if (step.moved && !seen.has(nameWalk(step.walk))) {
          seen.add(nameWalk(step.walk));
          next.push([step.walk, [...ways, way]]);
        }
      }
    }
    frontier = next;
  }
  return null;
}

describe('a floor-level theme', () => {
  registerPuzzle(createWingTestPuzzle());

  it('is walked from the entry to the stairs through its moves, meeting a foe', () => {
    const floor = generateFloor({
      seedKey: 'rules:wing',
      floor: 2,
      kind: 1,
      theme: WING_THEME,
      foes: [
        { tier: 'room', label: 'one' },
        { tier: 'horde', label: 'two' },
        { tier: 'guard', label: 'guard' },
      ],
    });
    const start = createFloorWalk(floor);

    expect(start.puzzle?.index).toBe(0);
    expect(start.behind).not.toBe(start.cell);

    // Walk until a step runs into a fight room's foe: the step is held and the foe engages
    const toFoe = findSteps(start, NOTHING_OPEN, (step) => step.contact?.tier === 'room');

    expect(toFoe).not.toBeNull();
    let at = start;

    for (const [index, way] of (toFoe ?? []).entries()) {
      const step = stepFloor(at, way, NOTHING_OPEN);

      if (index === (toFoe ?? []).length - 1) {
        expect(step.moved).toBe(false);
        expect(step.contact?.tier).toBe('room');
      } else {
        expect(step.moved).toBe(true);
        expect(step.walk.behind).not.toBe(step.walk.cell);
      }
      at = step.walk;
    }

    // With every foe beaten, the walk goes on to the stairs, still inside the wing
    const ids = new Set<string>();
    for (const foe of floor.foes) {
      ids.add(foe.id);
    }
    const beaten: FloorOpenings = { beaten: ids, fieldMoves: new Set() };
    const toStairs = findSteps(at, beaten, (step) => step.walk.cell === floor.stairs);

    expect(toStairs).not.toBeNull();
    const end = walkAll(at, toStairs ?? [], beaten);

    expect(end.cell).toBe(floor.stairs);
    expect(end.puzzle?.index).toBe(0);
  });
});
