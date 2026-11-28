import { describe, expect, it } from 'vitest';
import {
  DUNGEON_KINDS,
  type DungeonKind,
  type DungeonRef,
  type DungeonRunRecord,
  getSeedKey,
} from '../../../src/model/dungeon-record';
import {
  drawRunFloor,
  getRunFloorKinds,
  registerRunFloor,
} from '../../../src/overworld/dungeon/run-floor';
import { type Floor, ladderFloor } from '../../../src/overworld/dungeon/floor';
import { getRunFloor } from '../../../src/server/dungeons';

function createRun(kind: DungeonKind, seed: number, floor: number): DungeonRunRecord {
  const ref: DungeonRef = { kind, key: `1:${kind}:${seed},0:5`, cell: 5, windowAt: 0 };

  return {
    id: `run-${seed}`,
    ref,
    floor,
    status: 'active',
    party: ['a'],
    partner: null,
    seedKey: getSeedKey(ref),
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  };
}

/** A floor without its puzzles' `solved` closures, which are fresh on every draw */
function readFloorData(floor: Floor): unknown {
  const puzzles: unknown[] = [];

  for (const puzzle of floor.puzzles) {
    puzzles.push({
      room: puzzle.room,
      theme: puzzle.theme,
      gate: puzzle.gate,
      built: puzzle.built,
    });
  }
  return { ...floor, puzzles };
}

function expectSameFloors(kinds: Iterable<DungeonKind>): void {
  for (const kind of kinds) {
    for (let seed = 0; seed < 3; seed++) {
      for (let floor = 0; floor < 3; floor++) {
        const run = createRun(kind, seed, floor);

        expect(readFloorData(drawRunFloor(run))).toEqual(readFloorData(getRunFloor(run)));
      }
    }
  }
}

describe('the run floor registry', () => {
  it('draws the floor the server checks against, for every kind', () => {
    expectSameFloors(new Set([...getRunFloorKinds(), ...DUNGEON_KINDS]));
  });

  it('follows a kind registered after the server kept its floors', () => {
    const kind = DUNGEON_KINDS[0];
    const run = createRun(kind, 9, 0);

    getRunFloor(run);
    registerRunFloor(kind, (drawn) =>
      ladderFloor({
        seedKey: drawn.seedKey,
        floor: drawn.floor,
        kind: drawn.ref.kind,
        theme: null,
        foes: [{ tier: 'boss', label: 'boss' }],
      }),
    );
    expect(getRunFloor(run).stairs).toBeNull();
    expectSameFloors(getRunFloorKinds());
  });
});
