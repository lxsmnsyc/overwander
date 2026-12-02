import { createEffect } from 'solid-js';
import type { JSX } from '@solidjs/web';
import Landmark from '../../../data/overworld/landmark';
import { createFloorWalk } from '../../../game/dungeon/rules';
import createDungeonStore from '../../../game/dungeon/store';
import { type Store, type WritableStore, createStore } from '../../../game/store';
import { DungeonKind, type DungeonRunRecord } from '../../../model/dungeon-record';
import {
  type Floor,
  type FloorPuzzle,
  type FoeSpec,
  generateFloor,
  ladderFloor,
} from '../../../overworld/dungeon/floor';
import { drawRunFloor } from '../../../overworld/dungeon/run-floor';
import { Species } from '../../../data/ids/species';
import type Chunk from '../../../overworld/chunk';
import getWorld from '../../../overworld/current';
import { dungeonAt } from '../../../overworld/dungeon/entrances';
import { findKeyPartner } from '../../../overworld/npcs/partners';
import { PuzzleTheme, getPuzzle } from '../../../overworld/dungeon/puzzles';
import { readBoulderRoom, readBoulderState } from '../../../overworld/dungeon/puzzles/boulders';
import { readGateRoom } from '../../../overworld/dungeon/puzzles/gates';
import { readLedgeRoom } from '../../../overworld/dungeon/puzzles/ledges';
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
  Ledges = 6,
  Gates = 7,
  Trail = 8,
  Ice = 9,
  Cracked = 10,
  Pads = 11,
  Conveyors = 12,
  Currents = 13,
  Barriers = 14,
  Stones = 15,
  /** The League's four member halls, in floor order, then the Champion's */
  League1 = 16,
  League2 = 17,
  League3 = 18,
  League4 = 19,
  Champion = 20,
  Summit = 21,
  Stair = 22,
  Frontier = 23,
  DarkLair = 24,
  /** The Summit's last floor: the foyer, the long stairs and the legend's room */
  SummitStairs = 25,
}

export const DEMO_FLOOR_OPTIONS: { value: DemoFloor; label: string }[] = [
  { value: DemoFloor.None, label: 'No floor' },
  { value: DemoFloor.Ladder, label: 'Ladder floor' },
  { value: DemoFloor.Corridor, label: 'Corridor floor' },
  { value: DemoFloor.Puzzle, label: 'Boulder rooms' },
  { value: DemoFloor.Ledges, label: 'Ledge rooms' },
  { value: DemoFloor.Gates, label: 'Gate rooms' },
  { value: DemoFloor.Ice, label: 'Ice rooms' },
  { value: DemoFloor.Cracked, label: 'Thin ice rooms' },
  { value: DemoFloor.Pads, label: 'Warp pad rooms' },
  { value: DemoFloor.Conveyors, label: 'Conveyor rooms' },
  { value: DemoFloor.Currents, label: 'Current rooms' },
  { value: DemoFloor.Barriers, label: 'Barrier rooms' },
  { value: DemoFloor.Stones, label: 'Sliding stone rooms' },
  { value: DemoFloor.Lair, label: 'Lair floor' },
  { value: DemoFloor.Hideout, label: 'Hideout floor' },
  { value: DemoFloor.Trail, label: 'Companion Trail floor' },
  { value: DemoFloor.League1, label: 'League floor, first hall (sealed stairs)' },
  { value: DemoFloor.League2, label: 'League floor, stairs between members' },
  { value: DemoFloor.League3, label: 'League floor, foot of the Champion stairs' },
  { value: DemoFloor.League4, label: 'League floor, Champion hall' },
  { value: DemoFloor.Champion, label: 'League floor, fourth hall' },
  { value: DemoFloor.Summit, label: 'Summit floor' },
  { value: DemoFloor.SummitStairs, label: 'Summit last floor, long stairs' },
  { value: DemoFloor.Stair, label: 'Endless Stair floor' },
  { value: DemoFloor.Frontier, label: 'Frontier floor' },
  { value: DemoFloor.DarkLair, label: 'Lair floor, dark room' },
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

/** A demo party member at level 58 */
function makeMember(species: Species, name: string, share: number): PartyMember {
  return { species, name, share, level: 58, female: false, shiny: false };
}

/** The mockup's locked party: six at level 58, from whole to down */
const DEMO_PARTY: PartyMember[] = [
  makeMember(Species.Charizard, 'Charizard', 1),
  makeMember(Species.Gengar, 'Gengar', 0.82),
  makeMember(Species.Lucario, 'Lucario', 0.64),
  makeMember(Species.Snorlax, 'Snorlax', 1),
  makeMember(Species.Garchomp, 'Garchomp', 0.3),
  makeMember(Species.Pikachu, 'Pikachu', 0),
];

/** The party read with no box behind it */
async function readDemoParty(): Promise<PartyMember[]> {
  return Promise.resolve(DEMO_PARTY);
}

/** The mockup's walker */
const DEMO_CHARSET = 'characters/hgss/ethan';

/**
 * The key of the nearest Companion Trail gate with a partner, read off
 * the rings of chunks round the origin, or null when none is in reach.
 * The trail's partner is the gate's own, so the demo needs a real one
 */
function findTrailKey(): string | null {
  for (let ring = 0; ring <= 40; ring++) {
    const key = findRingTrailKey(ring);

    if (key != null) {
      return key;
    }
  }
  return null;
}

/** The League towers' keys already found, by search: one scan of the rings a page */
let towerKey: string | null | undefined;

/**
 * The key of the nearest League tower, which names the league whose members
 * and Champion hold the halls. Null when none is in reach
 */
function findTowerKey(): string | null {
  if (towerKey !== undefined) {
    return towerKey;
  }

  const world = getWorld();

  towerKey = null;
  for (let ring = 0; ring <= 40 && towerKey == null; ring++) {
    for (let chunkY = -ring; chunkY <= ring && towerKey == null; chunkY++) {
      for (let chunkX = -ring; chunkX <= ring && towerKey == null; chunkX++) {
        if (Math.max(Math.abs(chunkX), Math.abs(chunkY)) === ring) {
          towerKey = findChunkTowerKey(world.getChunk(chunkX, chunkY));
        }
      }
    }
  }
  return towerKey;
}

/** The key of a League tower standing in the chunk, or null */
function findChunkTowerKey(chunk: Chunk): string | null {
  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    const ref = landmark === Landmark.EliteFour ? dungeonAt(chunk, cell) : null;

    if (ref?.kind === DungeonKind.EliteFour) {
      return ref.key;
    }
  }
  return null;
}

/** The first trail gate key with a partner among the chunks on one ring's own edge */
function findRingTrailKey(ring: number): string | null {
  const world = getWorld();

  for (let chunkY = -ring; chunkY <= ring; chunkY++) {
    for (let chunkX = -ring; chunkX <= ring; chunkX++) {
      const key =
        Math.max(Math.abs(chunkX), Math.abs(chunkY)) === ring
          ? findChunkTrailKey(world.getChunk(chunkX, chunkY))
          : null;

      if (key != null) {
        return key;
      }
    }
  }
  return null;
}

/** The key of a trail gate with a partner standing in the chunk, or null */
function findChunkTrailKey(chunk: Chunk): string | null {
  for (const [cell, landmark] of chunk.getLandmarkCells()) {
    const ref = landmark === Landmark.DungeonGate ? dungeonAt(chunk, cell) : null;

    if (ref?.kind === DungeonKind.CompanionTrail && findKeyPartner(ref.key) != null) {
      return ref.key;
    }
  }
  return null;
}

/** A run record for a floor the server never saw */
function createDemoRun(kind: DungeonKind, floor: number, key?: string): DungeonRunRecord {
  return {
    id: `demo:${kind}:${floor}`,
    ref: { kind, key: key ?? `1:${kind}:0:0,0:0`, cell: 0, windowAt: 0 },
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

/** The demo's puzzle floors, each Victory Road's floor of its theme */
const PUZZLE_FLOORS = new Map<DemoFloor, { theme: PuzzleTheme; floor: number }>([
  [DemoFloor.Puzzle, { theme: PuzzleTheme.Boulders, floor: 0 }],
  [DemoFloor.Ledges, { theme: PuzzleTheme.Ledges, floor: 1 }],
  [DemoFloor.Gates, { theme: PuzzleTheme.Gates, floor: 2 }],
  // The themes that move the walker or a piece, shown for their motion
  [DemoFloor.Ice, { theme: PuzzleTheme.Ice, floor: 2 }],
  [DemoFloor.Cracked, { theme: PuzzleTheme.Cracked, floor: 2 }],
  [DemoFloor.Pads, { theme: PuzzleTheme.Pads, floor: 2 }],
  [DemoFloor.Conveyors, { theme: PuzzleTheme.Conveyors, floor: 2 }],
  [DemoFloor.Currents, { theme: PuzzleTheme.Currents, floor: 2 }],
  [DemoFloor.Barriers, { theme: PuzzleTheme.Barriers, floor: 2 }],
  [DemoFloor.Stones, { theme: PuzzleTheme.Stones, floor: 1 }],
]);

/** The score of a room that shows its theme as well as the demo asks */
const FULL_SHOW: Partial<Record<number, number>> = {
  [PuzzleTheme.Boulders]: 3,
  [PuzzleTheme.Ledges]: 3,
  [PuzzleTheme.Gates]: 2,
};

/**
 * How well a puzzle room shows its theme, 0 for not at all: a boulder
 * room with two boulders and its holes or barriers, a ledge room with a
 * trench running across under the camera, a gate room with the most gates
 */
function scoreShowRoom(puzzle: FloorPuzzle): number {
  const { built } = puzzle;

  if (puzzle.theme === PuzzleTheme.Boulders) {
    const layout = readBoulderRoom(built);
    const goals = layout.pits.length + layout.barriers.length;

    return readBoulderState(built, null).boulders.length >= 2 && goals > 0 ? 1 + goals : 0;
  }
  if (puzzle.theme === PuzzleTheme.Ledges) {
    const { levels, ramps } = readLedgeRoom(built);
    const { w } = built.room;
    let across = false;

    for (let row = 0; row < levels.length; row += w) {
      let sunk = true;

      for (let at = row; at < row + w; at++) {
        sunk &&= levels[at] < 0;
      }
      across ||= sunk;
    }
    return ramps.length === 0 ? 0 : 1 + (across ? 2 : 0);
  }
  if (puzzle.theme === PuzzleTheme.Gates) {
    return readGateRoom(built).gates.length;
  }
  // The other themes show well in any room of theirs
  return 1;
}

/** The show floors drawn so far, by theme, so a pick draws its seeds once a page */
const SHOW_FLOORS = new Map<PuzzleTheme, Floor>();

/** How many seeds a show floor is drawn from, at most */
const SHOW_SEEDS = 24;

/**
 * A floor of a theme whose best room shows the theme well. Seeds are
 * drawn one at a time and the first room scoring full marks ends the
 * search; past `SHOW_SEEDS` the best floor so far is kept
 */
function drawShowFloor(theme: { theme: PuzzleTheme; floor: number }): Floor {
  const kept = SHOW_FLOORS.get(theme.theme);

  if (kept != null) {
    return kept;
  }

  let best: Floor | null = null;
  let bestScore = -1;

  for (let seed = 0; seed < SHOW_SEEDS && bestScore < (FULL_SHOW[theme.theme] ?? 1); seed++) {
    const floor = generateFloor({
      seedKey: `demo-puzzle-${seed}`,
      floor: theme.floor,
      kind: DungeonKind.VictoryRoad,
      theme: theme.theme,
      foes: FIGHTS,
    });

    for (const puzzle of floor.puzzles) {
      const score = scoreShowRoom(puzzle);

      if (score > bestScore) {
        best = floor;
        bestScore = score;
      }
    }
    best ??= floor;
  }

  // The loop runs at least once, so `best` is a floor; the first seed is the last resort
  const shown =
    best ??
    generateFloor({
      seedKey: 'demo-puzzle-0',
      floor: theme.floor,
      kind: DungeonKind.VictoryRoad,
      theme: theme.theme,
      foes: FIGHTS,
    });

  SHOW_FLOORS.set(theme.theme, shown);
  return shown;
}

/**
 * Where the demo stands the walker: on the cell nearest the middle of
 * the floor's best puzzle room that the walker reaches from its entry
 * doorway, through the theme's own step, so the camera has the whole
 * room in view and the walk is one a player could make. Null when the
 * floor has no puzzle room
 */
function findShowSpot(floor: Floor): { index: number; cell: number } | null {
  let index = -1;
  let score = -1;

  for (const [at, puzzle] of floor.puzzles.entries()) {
    const scored = scoreShowRoom(puzzle);

    if (scored > score) {
      index = at;
      score = scored;
    }
  }
  if (index < 0) {
    return null;
  }

  const { built, theme } = floor.puzzles[index];
  const spec = getPuzzle(theme);
  const { room } = built;
  const middleX = room.x + (room.w - 1) / 2;
  const middleY = room.y + (room.h - 1) / 2;
  let cell = room.entry;
  let nearest = Number.POSITIVE_INFINITY;

  // Every cell walked to from the entry with the room as it was built, pushing nothing
  const reached = new Set<number>([room.entry]);
  const queue = [room.entry];

  for (let head = 0; head < queue.length; head++) {
    for (const direction of [0, 1, 2, 3] as const) {
      const step = spec.step(built, { player: queue[head], extra: built.start.extra }, direction);
      const to = step.state.player;

      if (step.changed.length === 0 && !reached.has(to)) {
        reached.add(to);
        queue.push(to);
      }
    }
  }
  for (const at of reached) {
    const away = Math.hypot((at % floor.width) - middleX, Math.floor(at / floor.width) - middleY);

    if (away < nearest) {
      cell = at;
      nearest = away;
    }
  }
  return { index, cell };
}

/**
 * Where the demo stands the walker on the League floor for each pick, as a
 * room and the row of it (from the room's top), and which members are
 * beaten there. A flight is stood on by a row of the flight below room `n + 1`
 */
const LEAGUE_SPOTS = new Map<DemoFloor, { room: number; row: number; beaten: number }>([
  [DemoFloor.League1, { room: 0, row: 4, beaten: 0 }],
  [DemoFloor.League2, { room: 1, row: 4, beaten: 1 }],
  [DemoFloor.League3, { room: 3, row: 4, beaten: 4 }],
  [DemoFloor.League4, { room: 4, row: 4, beaten: 4 }],
  [DemoFloor.Champion, { room: 3, row: 5, beaten: 3 }],
]);

/** A floor of a run on the real drawing, the League's or the Summit's approach, with who is standing beaten */
function drawApproachDemo(pick: DemoFloor): {
  kind: DungeonKind;
  floor: Floor;
  at: number;
  key?: string;
  cell: number;
  beaten: string[];
} {
  const spot = LEAGUE_SPOTS.get(pick);

  if (spot == null) {
    const run = { ...createDemoRun(DungeonKind.Summit, 4), seedKey: 'demo:8' };
    const floor = drawRunFloor(run);
    const flight = floor.flights?.[0];

    // Standing at the foot of the long stairs
    return {
      kind: DungeonKind.Summit,
      at: 4,
      floor,
      cell: flight == null ? floor.entry : (flight.y + flight.h) * floor.width + flight.x + 2,
      beaten: [],
    };
  }

  // The tower nearest the origin, drawn from its own key so the members are the league's
  const key = findTowerKey() ?? undefined;
  const run = { ...createDemoRun(DungeonKind.EliteFour, 3, key), seedKey: `${key ?? 'demo'}:0` };
  const floor = drawRunFloor(run);
  const room = floor.rooms[spot.room];
  const beaten: string[] = [];

  for (let member = 0; member < spot.beaten; member++) {
    beaten.push(`3:${member}:0`);
  }
  return {
    kind: DungeonKind.EliteFour,
    at: 3,
    key,
    floor,
    cell: (room.y + spot.row) * floor.width + room.x + (room.w >> 1) - 2,
    beaten,
  };
}

function drawDemoFloor(pick: DemoFloor): {
  kind: DungeonKind;
  floor: Floor;
  at: number;
  key?: string;
  cell?: number;
  beaten?: string[];
} {
  if (LEAGUE_SPOTS.has(pick) || pick === DemoFloor.SummitStairs) {
    return drawApproachDemo(pick);
  }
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
  // Victory Road's three puzzle floors: boulders, ledges and rotating gates
  const theme = PUZZLE_FLOORS.get(pick);

  if (theme != null) {
    return { kind: DungeonKind.VictoryRoad, at: theme.floor, floor: drawShowFloor(theme) };
  }

  let kind = DungeonKind.EliteFour;

  if (pick === DemoFloor.Lair || pick === DemoFloor.DarkLair) {
    kind = DungeonKind.Lair;
  } else if (pick === DemoFloor.Hideout) {
    kind = DungeonKind.Hideout;
  } else if (pick === DemoFloor.Trail) {
    kind = DungeonKind.CompanionTrail;
  } else if (pick === DemoFloor.Summit) {
    kind = DungeonKind.Summit;
  } else if (pick === DemoFloor.Stair) {
    kind = DungeonKind.EndlessStair;
  } else if (pick === DemoFloor.Frontier) {
    kind = DungeonKind.Frontier;
  }

  return {
    kind,
    at: 1,
    floor: generateFloor({
      seedKey: `demo-${kind}`,
      floor: 1,
      kind,
      theme: pick === DemoFloor.DarkLair ? PuzzleTheme.Dark : null,
      foes: FIGHTS,
    }),
  };
}

export default function DungeonDemoLayer(props: { floor: DemoFloor }): JSX.Element {
  let board: DungeonBoard | null = null;
  const store = createDungeonStore({
    engage: async (foe, spotted, rental) => {
      // Put to the player for the look of it, then declined: there is no run to fight in
      await board?.engage(foe, spotted, rental);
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

      const { kind, floor, at, key, cell, beaten } = drawDemoFloor(pick);
      // A puzzle floor is shown from the middle of its best room
      const spot = PUZZLE_FLOORS.has(pick) ? findShowSpot(floor) : null;

      walk.set({
        ...createFloorWalk(floor),
        cell: spot?.cell ?? cell ?? floor.entry,
        puzzle:
          spot == null
            ? null
            : {
                index: spot.index,
                state: { player: spot.cell, extra: floor.puzzles[spot.index].built.start.extra },
              },
        run: createDemoRun(
          kind,
          at,
          pick === DemoFloor.Trail ? (findTrailKey() ?? undefined) : key,
        ),
        beaten: new Set(beaten ?? []),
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
