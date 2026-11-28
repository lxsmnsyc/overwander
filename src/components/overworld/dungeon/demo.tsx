import { createEffect } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { FloorTile, isTile } from '../../../data/overworld/dungeon-floors';
import { createFloorWalk } from '../../../game/dungeon/rules';
import createDungeonStore from '../../../game/dungeon/store';
import { type Store, type WritableStore, createStore } from '../../../game/store';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import {
  type Floor,
  type FoeSpec,
  generateFloor,
  ladderFloor,
} from '../../../overworld/dungeon/floor';
import { PuzzleTheme } from '../../../overworld/dungeon/puzzles';
import DungeonLayer from './Layer';
import type { PartyMember } from './hud-text';
import type { DungeonBoard, DungeonTally } from './run';

/**
 * Dungeon floors for `/demo/board`, walked with no server: the walk is
 * set straight onto a store of the demo's own, and the floor is drawn by
 * the same layer the game mounts. Challenges are put and then declined,
 * since a fight needs a run the server knows
 */

export const enum DemoFloor {
  None = 0,
  Ladder = 1,
  Corridor = 2,
  Puzzle = 3,
  Lair = 4,
  Hideout = 5,
}

export const DEMO_FLOOR_OPTIONS: { value: DemoFloor; label: string }[] = [
  { value: DemoFloor.None, label: 'No floor' },
  { value: DemoFloor.Ladder, label: 'Ladder floor' },
  { value: DemoFloor.Corridor, label: 'Corridor floor' },
  { value: DemoFloor.Puzzle, label: 'Puzzle rooms' },
  { value: DemoFloor.Lair, label: 'Lair floor' },
  { value: DemoFloor.Hideout, label: 'Hideout floor' },
];

const FIGHTS: FoeSpec[] = [
  { tier: 'room', label: 'ace' },
  { tier: 'horde', label: 'horde' },
  { tier: 'guard', label: 'guard' },
];

/** Whether a store can be set, which every store `createStore` makes can */
function isWritable<T>(store: Store<T>): store is WritableStore<T> {
  return 'set' in store;
}

/** The mockup's locked party: six at level 58, from whole to down */
const DEMO_PARTY: PartyMember[] = [
  { level: 58, share: 1 },
  { level: 58, share: 0.82 },
  { level: 58, share: 0.64 },
  { level: 58, share: 1 },
  { level: 58, share: 0.3 },
  { level: 58, share: 0 },
];

/** The party read with no box behind it */
async function readDemoParty(): Promise<PartyMember[]> {
  return Promise.resolve(DEMO_PARTY);
}

/** The mockup's walker */
const DEMO_CHARSET = 'characters/hgss/ethan';

/** A run record for a floor the server never saw */
function createDemoRun(kind: DungeonKind, floor: number): DungeonRunRecord {
  return {
    id: `demo:${kind}:${floor}`,
    ref: { kind, key: `1:${kind}:0:0,0:0`, cell: 0, windowAt: 0 },
    floor,
    status: 'active',
    party: ['1', '2', '3', '4', '5', '6'],
    partner: null,
    seedKey: `demo:${kind}`,
    startedAt: 0,
    updatedAt: 0,
    beaten: [],
  };
}

/**
 * A puzzle room with boulders set in it, which no theme paints yet, so
 * the board's marked square shows where a missing painter would draw
 */
function setBoulders(floor: Floor): Floor {
  const tiles = new Uint8Array(floor.tiles);

  for (const puzzle of floor.puzzles) {
    const { room } = puzzle.built;

    for (let y = room.y + 1; y < room.y + room.h - 1; y += 3) {
      const cell = y * floor.width + room.x + Math.floor(room.w / 2);

      if (isTile(tiles, cell, FloorTile.Floor) && cell !== room.entry && cell !== room.exit) {
        tiles[cell] = FloorTile.Boulder;
      }
    }
  }
  return { ...floor, tiles };
}

/**
 * The corridor cell outside a floor's first puzzle room, by its entry
 * doorway, so the demo stands the player at the room rather than a long
 * walk from it. The floor's entry when it has no room
 */
function findRoomDoor(floor: Floor): number {
  const puzzle = floor.puzzles.at(0);

  if (puzzle == null) {
    return floor.entry;
  }

  const { room } = puzzle.built;
  const width = floor.width;

  for (const next of [room.entry - width, room.entry + width, room.entry - 1, room.entry + 1]) {
    const x = next % width;
    const y = Math.floor(next / width);
    const inside = x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;

    if (!inside && isTile(floor.tiles, next, FloorTile.Floor)) {
      return next;
    }
  }
  return floor.entry;
}

function drawDemoFloor(pick: DemoFloor): { kind: DungeonKind; floor: Floor; at: number } {
  if (pick === DemoFloor.Ladder) {
    return {
      kind: DungeonKind.EliteFour,
      at: 3,
      floor: ladderFloor({
        seedKey: 'demo',
        floor: 3,
        kind: DungeonKind.EliteFour,
        theme: null,
        foes: [{ tier: 'guard', label: 'guard' }],
      }),
    };
  }
  if (pick === DemoFloor.Puzzle) {
    return {
      kind: DungeonKind.EliteFour,
      at: 0,
      floor: setBoulders(
        generateFloor({
          seedKey: 'demo-puzzle',
          floor: 0,
          kind: DungeonKind.EliteFour,
          theme: PuzzleTheme.Boulders,
          foes: FIGHTS,
        }),
      ),
    };
  }

  let kind = DungeonKind.EliteFour;

  if (pick === DemoFloor.Lair) {
    kind = DungeonKind.Lair;
  } else if (pick === DemoFloor.Hideout) {
    kind = DungeonKind.Hideout;
  }

  return {
    kind,
    at: 1,
    floor: generateFloor({ seedKey: `demo-${kind}`, floor: 1, kind, theme: null, foes: FIGHTS }),
  };
}

export default function DungeonDemoLayer(props: { floor: DemoFloor }): JSX.Element {
  let board: DungeonBoard | null = null;
  const store = createDungeonStore({
    engage: async (foe, spotted) => {
      // Put to the player for the look of it, then declined: there is no run to fight in
      await board?.engage(foe, spotted);
      return false;
    },
    fight: () => undefined,
    found: (items) => {
      board?.found(items);
    },
    notify: (notice) => {
      board?.notify(notice);
    },
    closed: () => undefined,
  });
  const tally = createStore<DungeonTally>({ run: null, gold: 0, items: [], floor: 0 });
  // The store hands its walk out read-only. The demo has no server to open a
  // run with, so it stands the walk on the floor itself: the object is the
  // writable store `createStore` made
  const walk = store.walk;

  if (!isWritable(walk)) {
    throw new Error('the dungeon store walk is not writable');
  }

  createEffect(
    () => props.floor,
    (pick) => {
      if (pick === DemoFloor.None) {
        walk.set(null);
        return;
      }

      const { kind, floor, at } = drawDemoFloor(pick);

      walk.set({
        ...createFloorWalk(floor),
        cell: pick === DemoFloor.Puzzle ? findRoomDoor(floor) : floor.entry,
        run: createDemoRun(kind, at),
        beaten: new Set(),
        claimed: new Set(),
        engaged: new Set(),
        fighting: null,
        fieldMoves: new Set(),
      });
    },
  );

  return (
    <DungeonLayer
      store={store}
      attach={(next) => {
        board = next;
        return () => {
          board = null;
        };
      }}
      tally={tally}
      charset={DEMO_CHARSET}
      readParty={readDemoParty}
      onFight={() => undefined}
    />
  );
}
