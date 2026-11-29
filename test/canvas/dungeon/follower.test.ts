import { beforeAll, describe, expect, it } from 'vitest';
import { readFloorBoard } from '../../../src/canvas/dungeon/board-floor';
import { getFloorLook } from '../../../src/canvas/dungeon/look';
import registerGameData from '../../../src/data/index';
import { TRAIL_PARTNERS } from '../../../src/data/overworld/dungeon-trail';
import Landmark from '../../../src/data/overworld/landmark';
import { createFloorWalk, stepFloor } from '../../../src/game/dungeon/rules';
import type { DungeonWalk } from '../../../src/game/dungeon/store';
import { DungeonKind, type DungeonRunRecord } from '../../../src/model/dungeon-record';
import getWorld from '../../../src/overworld/current';
import { getPartnerNpc } from '../../../src/overworld/npcs/partners';
import type { Floor } from '../../../src/overworld/dungeon/floor';
import { corridorFixture } from '../../dungeon/fixture-floors';
import { type TrailGate, findTrailGates } from '../../overworld/dungeon/trail/gates';

/** The Companion Trail's partner is handed to the board as a follower, never stood on a cell */

let gate: TrailGate | undefined;

beforeAll(() => {
  registerGameData();
  gate = findTrailGates(getWorld(), [TRAIL_PARTNERS[0]]).get(TRAIL_PARTNERS[0]);
}, 120_000);

function createWalk(floor: Floor, kind: DungeonKind, key: string): DungeonWalk {
  const run: DungeonRunRecord = {
    id: 'run',
    ref: { kind, key, cell: 0, windowAt: 0 },
    floor: 0,
    status: 'active',
    party: ['a'],
    partner: null,
    seedKey: 'seed',
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  };

  return {
    ...createFloorWalk(floor),
    run,
    beaten: new Set(),
    claimed: new Set(),
    engaged: new Set(),
    fighting: null,
    fieldMoves: new Set(),
  };
}

describe('the trail follower', () => {
  it('stands on the cell the player left, in the partner own sheet', () => {
    const floor = corridorFixture();

    expect(gate?.partner).not.toBeNull();

    const key = gate?.ref.key ?? '';
    const walk = createWalk(floor, DungeonKind.CompanionTrail, key);
    const look = getFloorLook(DungeonKind.CompanionTrail, floor);
    const start = readFloorBoard(walk, look);

    // Behind the entry, one row down; nobody is stood as a trainer on the board
    expect(start.follower?.sheet).toBe(getPartnerNpc(gate?.partner ?? TRAIL_PARTNERS[0]).sheet);
    expect(start.follower?.at).toEqual([
      start.place + (walk.behind % floor.width),
      Math.floor(walk.behind / floor.width),
    ]);
    expect([...start.landmarks.values()].includes(Landmark.Trainer)).toBe(floor.foes.length > 0);

    // A step on: the follower is the entry cell, and the board's own place moved with the player
    const next = {
      ...walk,
      ...stepFloor(walk, 1, { beaten: new Set(), fieldMoves: new Set() }).walk,
    };
    const after = readFloorBoard(next, look);

    expect(after.follower?.at).toEqual([
      after.place + (walk.cell % floor.width),
      Math.floor(walk.cell / floor.width),
    ]);
  });

  it('is left out on every other kind of run', () => {
    const floor = corridorFixture();

    for (const kind of [DungeonKind.EliteFour, DungeonKind.Hideout, DungeonKind.Lair]) {
      const board = readFloorBoard(createWalk(floor, kind, 'key'), getFloorLook(kind, floor));

      expect(board.follower).toBeNull();
    }
  });
});
