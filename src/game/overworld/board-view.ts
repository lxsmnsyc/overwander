import type { SnapshotRecord } from '../../model/snapshot-record';
import { localNow } from '../../auth/clock';
import type Biome from '../../data/ids/biome';
import { Genders } from '../../data/ids/species';
import type Weather from '../../data/overworld/weather';
import type Decoration from '../../data/overworld/decoration';
import type { ItemStack } from '../../data/overworld/item-pool';
import Landmark from '../../data/overworld/landmark';
import type Npc from '../../data/overworld/npc';
import type Phenomenon from '../../data/overworld/phenomenon';
import ChunkSnapshot, { SNAPSHOT_INTERVAL, type Spawn } from '../../overworld/chunk-snapshot';
import { SLOT_COUNT } from '../../overworld/spawn-life';
import { type SpawnFade, isDrawn, wasStanding } from './spawn-radius';
import { liveSpawns } from '../../overworld/spawn-life/lifetimes';
import { getRoamArea } from '../../overworld/spawn-life/roam';
import { type SpawnWalk, stepSpawn } from '../../canvas/overworld/chunk-view/spawn-walk';
import { CHUNK_CELLS, cellInChunk, chunkOfCell } from '../../overworld/chunk';
import { type BoardGround, readBoardGround } from '../../overworld/board/ground';
import { blocksWalk } from '../../overworld/terrain/cliff';
import { isLavaAt } from '../../overworld/terrain/ground';
import type { Buddy } from '../../overworld/core';
import getWorld from '../../overworld/current';
import { dungeonAt, getEntranceStyle } from '../../overworld/dungeon/entrances';
import type { GateAnswer, GateRead } from '../../model/dungeon-record';
import { type BoardGate, GateState, hasGateStyle } from '../../canvas/gate/registry';
import { deriveGender, deriveShiny } from '../../overworld/encounter';
import namePlace from '../../overworld/place';
import { spawnKey } from '../../overworld/safari';
import { DARK_DAY_LAMP_CELLS } from '../../data/overworld/weather';
import { CAVE_DARK_CELLS } from '../../data/overworld/cave';
import { Depth } from '../../overworld/depth';
import { BOARD_COUNT, type BoardEdge } from '../../overworld/board';
import createOverworld from '../../overworld/setup';
import { isGigantamaxBoss } from '../../overworld/raid';
import { RaidBeacon } from '../../canvas/overworld/beacon';
import { BOARD_CELLS, BOARD_CENTER, BOARD_RADIUS, boardMargin } from './board-metrics';

/**
 * The board is a window on world cells rather than a chunk, so
 * everything it draws is keyed by where it sits in that window and
 * the chunk it came out of is looked up when the server has to be
 * told which cell was pressed.
 */

/**
 * A cell of the board, said in the words the server knows it by: the
 * window it belongs to and where it sits in that window's chunk
 */
export interface Placed {
  snapshot: ChunkSnapshot;
  cell: number;
}

/** One of the chunks the board window overlaps */
export interface BoardChunk {
  x: number;
  y: number;
  snapshot: ChunkSnapshot;
  /** Where one of its cells falls on the board, or null when off it */
  board: (cell: number) => number | null;
  /** The same cell as a world cell, which is how a claim is remembered */
  world: (cell: number) => [x: number, y: number];
}

/**
 * A window with the chunk it belongs to. The record itself says only
 * when it was rolled and what it rolled, so the coordinates ride
 * beside it rather than being read again where it is used
 */
export interface WatchedWindow {
  x: number;
  y: number;
  record: SnapshotRecord;
}

export interface BoardView {
  /** The world cell the board's own cell 0 sits on */
  originX: number;
  originY: number;
  /** The chunk the player is standing in, which is what names the place */
  chunkX: number;
  chunkY: number;
  /** The country under the player, which is now a fact about the cell */
  biome: Biome;
  weather: Weather;
  /**
   * How far the player sees in the dark here, in cells. It only means
   * anything under a sky that has put the lights out, and it is the
   * buddy's answer as much as the sky's
   */
  lamp: number;
  /**
   * Whether this board is underground, which is dark whatever the hour
   * and has no sky over it at all
   */
  underground: boolean;
  /** Whether a meeting shows what it is holding. A Frisk buddy is what looks */
  revealsHeld: boolean;
  /**
   * Whether how ready a meeting is to run is said before the first
   * ball. A Forewarn buddy is what knows
   */
  revealsFlight: boolean;
  /**
   * Whether what a meeting can do is read before it is caught. A Trace
   * buddy is what reads it
   */
  revealsAbility: boolean;
  /** The window of the chunk the player is standing in */
  snapshot: ChunkSnapshot;
  /** Every window the board overlaps, which is at most four */
  chunks: BoardChunk[];
  /**
   * Which window covers a board cell, and where the cell sits in it.
   * Null while the chunk that cell belongs to has no window yet, which
   * is also when nothing is drawn there to press
   */
  at: (cell: number) => Placed | null;
  landmarks: Map<number, Landmark>;
  /**
   * The ground the board draws, cell by cell and a little way past
   * its own edges, read out of the world's fields
   */
  ground: BoardGround;
  /** The board's solid rock, which a walk goes round */
  walls: Set<number>;
  decorations: Map<number, Decoration>;
  /**
   * The window's spawns by cell, each with the id it was published
   * under, so an interaction can derive the same encounter every
   * observer sees
   */
  spawns: Map<number, BoardSpawn>;
  caches: Map<number, ItemStack[]>;
  phenomena: Map<number, Phenomenon>;
  /** What every plant on the board is bearing: patches and trees together */
  berries: Map<number, ItemStack>;
  wanderers: Map<number, Npc>;
  coats: Map<number, string>;
  /** How each Max Raid's pillar burns this window: purple over a Gigantamax */
  beacons: Map<number, RaidBeacon>;
  /**
   * The dungeon gates standing on landmark cells, drawn as the gate in
   * place of a landmark. Every one is open here: `standGates` lays the
   * player's answers over them
   */
  gates: Map<number, BoardGate>;
  /** The entrance key of each gate, by the same board cell, which is what the server answers by */
  entrances: Map<number, string>;
}

/** A pokemon standing on the board, with what its fade reads */
export interface BoardSpawn {
  id: string;
  spawn: Spawn;
  shiny: boolean;
  female: boolean;
  fade: SpawnFade;
  /** Where it roams, and where its chunk sits on the board */
  walk: SpawnWalk;
}

/** A press lands a moment after the frame it was aimed at, so the last of this long counts too */
const PRESS_GRACE_MS = 250;

/**
 * The pokemon standing on a board cell at a local instant, or the one
 * drawn there a moment ago. Where two stand on one cell the lower slot
 * is on top, as the draw puts it
 */
export function findSpawnAt(view: BoardView, index: number, now: number): BoardSpawn | undefined {
  for (const at of [now, now - PRESS_GRACE_MS]) {
    let found: BoardSpawn | undefined;

    for (const spawn of view.spawns.values()) {
      if (stepSpawn(spawn.walk, at)?.index !== index) {
        continue;
      }
      if (found == null || spawn.walk.live.slot < found.walk.live.slot) {
        found = spawn;
      }
    }
    if (found != null) {
      return found;
    }
  }
  return undefined;
}

/** The board state each of the server's answers stands a gate in */
const GATE_STATES: Record<GateAnswer, GateState> = {
  cleared: GateState.Cleared,
  locked: GateState.Locked,
};

/**
 * The board's gates as they stand for the player: cleared this window
 * or locked where the server said so, open everywhere else, and open
 * throughout until the answers land
 */
export function standGates(
  view: Pick<BoardView, 'gates' | 'entrances'>,
  answers: ReadonlyMap<string, GateAnswer | null> | undefined,
): Map<number, BoardGate> {
  if (answers == null || answers.size === 0) {
    return view.gates;
  }

  const gates = new Map<number, BoardGate>();

  for (const [seat, gate] of view.gates) {
    const key = view.entrances.get(seat);
    const answer = key == null ? undefined : answers.get(key);

    gates.set(seat, answer == null ? gate : { style: gate.style, state: GATE_STATES[answer] });
  }
  return gates;
}

/**
 * What the board has been told about gates, kept across reads so a gate
 * walked back onto the board stands as it did. Every answer is of one
 * player and one shared window, and a new window drops them all
 */
export interface GateMemory {
  uid: string | null;
  /** The shared window the answers were read in, -1 before the first */
  windowAt: number;
  /** The ask the answers came from; a later ask reads every gate again */
  round: number;
  /** Every key asked: its answer, or null for an open gate */
  answers: ReadonlyMap<string, GateAnswer | null>;
}

export const NO_GATE_MEMORY: GateMemory = { uid: null, windowAt: -1, round: 0, answers: new Map() };

/**
 * The keys a board still has to ask after, sorted so an equal board
 * asks the same question: every gate on it for a new player or a new
 * round, otherwise only the gates never asked
 */
export function listGateQuestion(
  view: Pick<BoardView, 'entrances'>,
  memory: GateMemory,
  uid: string,
  round: number,
): string[] {
  const again = memory.uid !== uid || memory.round !== round;
  const keys = new Set<string>();

  for (const key of view.entrances.values()) {
    if (again || !memory.answers.has(key)) {
      keys.add(key);
    }
  }
  return [...keys].sort();
}

/**
 * Add a read to what the board remembers. A read of a later window, or
 * for another player, starts afresh; one from an older window or round
 * that lands late is dropped, and so is one asked for anybody but the
 * player signed in now (`current`)
 */
export function rememberGates(
  memory: GateMemory,
  asked: { uid: string; round: number; keys: string[] },
  read: GateRead,
  current: string | null,
): GateMemory {
  if (asked.uid !== current) {
    return memory;
  }

  const same = memory.uid === asked.uid;

  if (same && (read.windowAt < memory.windowAt || asked.round < memory.round)) {
    return memory;
  }

  const answers = new Map(same && read.windowAt === memory.windowAt ? memory.answers : []);

  for (const key of asked.keys) {
    answers.set(key, null);
  }
  for (const [key, answer] of read.gates) {
    answers.set(key, answer);
  }
  return { uid: asked.uid, windowAt: read.windowAt, round: asked.round, answers };
}

/** The window's Max Raids by the colour their pillar burns */
function raidBeacons(snapshot: ChunkSnapshot): Map<number, RaidBeacon> {
  const beacons = new Map<number, RaidBeacon>();

  for (const [cell, roll] of snapshot.getMaxRaids()) {
    beacons.set(cell, isGigantamaxBoss(roll.species) ? RaidBeacon.Gigantamax : RaidBeacon.Max);
  }
  return beacons;
}

/** Where a board is, in the words the game names it by */
export function naming(view: BoardView): string {
  // The player stands at the middle of the board, and a town is
  // named by the cell somebody is on rather than by the chunk
  return namePlace(
    view.chunkX,
    view.chunkY,
    view.originX + BOARD_CENTER,
    view.originY + BOARD_CENTER,
  );
}

/** How far a board cell is from the player, who stands in the middle */
function reachOf(cell: number): number {
  return Math.hypot(
    (cell % BOARD_CELLS) - BOARD_CENTER,
    Math.floor(cell / BOARD_CELLS) - BOARD_CENTER,
  );
}

/** The chunks a square of the board, laid at this origin, overlaps */
function chunksOver(
  originX: number,
  originY: number,
  from: number,
  span: number,
): [number, number][] {
  const chunks: [number, number][] = [];

  for (let y = chunkOfCell(originY + from); y <= chunkOfCell(originY + from + span - 1); y++) {
    for (let x = chunkOfCell(originX + from); x <= chunkOfCell(originX + from + span - 1); x++) {
      chunks.push([x, y]);
    }
  }
  return chunks;
}

/**
 * The chunks whose windows the board needs.
 *
 * Only the ones the player can reach into, not the ones they can see:
 * what a window holds is what stands on a cell this quarter hour, and
 * nothing out in the country is met until it has been walked up to.
 * The landmarks and the scenery further out are the chunk seeds' own
 * answer and cost nothing to derive
 */
export function boardChunks(originX: number, originY: number): [x: number, y: number][] {
  const reach = Math.ceil(BOARD_RADIUS);

  return chunksOver(originX, originY, BOARD_CENTER - reach, reach * 2 + 1);
}

/** And the chunks it draws country out of, which is the whole square */
export function viewChunks(originX: number, originY: number): [x: number, y: number][] {
  return chunksOver(originX, originY, 0, BOARD_CELLS);
}

/**
 * The spawns this player has already been shown, with the local instant
 * each one's cycle ends and the snapshot the server stages its meeting with.
 *
 * A lure decides how many slots are drawn, but what was drawn stays
 * standing for the rest of its cycle, so putting the lure buddy away
 * never takes a spawn back off the board
 */
const shown = new Map<
  string,
  { end: number; staged: ChunkSnapshot; distance: number; standing: boolean }
>();

/** The walls the last board carried, so a step only works out the edge it walks into */
let lastWalls: {
  world: ReturnType<typeof getWorld>;
  originX: number;
  originY: number;
  walls: Set<number>;
} | null = null;

/** Forget the spawns whose cycle is over */
function forgetShown(now: number): void {
  // Deleting while iterating a Map is safe: visited keys are not revisited
  for (const [held, { end }] of shown) {
    if (end <= now) {
      shown.delete(held);
    }
  }
}

/**
 * The windows still running at this local instant. One that has run out
 * is standing nothing, so its spawns leave the board until the next lands
 */
export function runningWindows(
  records: Map<string, WatchedWindow>,
  now: number,
): Map<string, WatchedWindow> {
  const running = new Map<string, WatchedWindow>();

  for (const [key, held] of records) {
    if (held.record.timestamp + SNAPSHOT_INTERVAL > now) {
      running.set(key, held);
    }
  }
  return running;
}

/**
 * Build the board's view from the windows the store currently holds.
 *
 * Everything but the spawns re-derives from the chunk seeds and the
 * windows, so the subscriptions only have to carry those two. A chunk
 * with no window yet contributes nothing: its ground is still drawn,
 * since the ground is the world's rather than the window's
 */
export function buildBoardView(
  originX: number,
  originY: number,
  records: Map<string, WatchedWindow>,
  offset: number,
  player: string | null,
  buddy: Buddy | null,
  fled: Set<string>,
  depth: Depth = Depth.Surface,
  /**
   * The local instant, for dressing the people in a chunk whose window
   * has not landed. Who stands where is the three-hour roll, which the
   * clock already names
   */
  now?: number,
  /** What the board shows past the country it keeps track of */
  edge: BoardEdge = 'haze',
): BoardView {
  const world = getWorld(depth);
  const playerX = chunkOfCell(originX + BOARD_CENTER);
  const playerY = chunkOfCell(originY + BOARD_CENTER);

  // The same engine the server stages encounters with: a lure decides
  // how many of a window's rolls are there for this player
  const overworld = createOverworld(player ?? '', player == null ? null : buddy);
  const visible = overworld.checkSpawnCount(SLOT_COUNT);
  const instant = now ?? localNow(offset);
  const nearby = new Set<string>();

  forgetShown(instant);
  for (const [x, y] of boardChunks(originX, originY)) {
    nearby.add(`${x},${y}`);
  }
  const landmarks = new Map<number, Landmark>();
  const decorations = new Map<number, Decoration>();
  const spawns = new Map<number, BoardSpawn>();
  const caches = new Map<number, ItemStack[]>();
  const phenomena = new Map<number, Phenomenon>();
  const berries = new Map<number, ItemStack>();
  const wanderers = new Map<number, Npc>();
  const coats = new Map<number, string>();
  const beacons = new Map<number, RaidBeacon>();
  const gates = new Map<number, BoardGate>();
  const entrances = new Map<number, string>();
  const chunks: BoardChunk[] = [];
  const covering = new Map<string, ChunkSnapshot>();
  /** The chunk's snapshot behind each standing spawn, which is all a meeting needs of it */
  const spots = new Map<string, ChunkSnapshot>();

  /**
   * Stand the chunk's pokemon on the board. Each one is derived from the
   * chunk, the zone and the clock alone, so two clients at one instant
   * see the same pokemon on the same cells
   */
  const standSpawns = (
    x: number,
    y: number,
    chunk: ReturnType<typeof world.getChunk>,
    board: (cell: number) => number | null,
    spot: ChunkSnapshot,
    shiftX: number,
    shiftY: number,
  ): void => {
    for (const live of liveSpawns(chunk, offset, instant)) {
      // A lure decides how many slots are drawn, the rare slot is
      // always drawn, and a spawn already shown stays for its cycle
      if (live.kind !== 'rare' && live.slot >= visible && !shown.has(live.id)) {
        continue;
      }

      const seat = board(live.home);

      // On the board rather than out in the country beyond it: what
      // is drawn past the board is a view, and nothing is standing in
      // a view
      if (seat == null || !isDrawn(reachOf(seat))) {
        continue;
      }

      const [species, individualValue, traitValue] = live.spawn;
      const staged =
        shown.get(live.id)?.staged ?? new ChunkSnapshot(chunk, live.cycle.start, offset);

      // One that has already run from this player is not standing
      // there any more, for them. It stays standing for everybody else
      if (fled.has(spawnKey(x, y, staged.timestamp, individualValue))) {
        continue;
      }
      // How far it was and whether it was already there the first time
      // the board saw it: the fade reads both and they never change
      const seen = shown.get(live.id) ?? {
        end: live.cycle.end,
        staged,
        distance: reachOf(seat),
        standing: wasStanding(live.cycle, instant),
      };

      shown.set(live.id, seen);
      spots.set(`${x},${y}`, spot);

      // Two pokemon may share a start cell, so the second takes a seat past the board
      let key = seat;

      while (spawns.has(key)) {
        key += BOARD_COUNT;
      }
      spawns.set(key, {
        id: live.id,
        walk: { live, area: getRoamArea(chunk, offset, live), shiftX, shiftY },
        spawn: live.spawn,
        fade: { cycle: live.cycle, distance: seen.distance, standing: seen.standing },
        // Whether it sparkles for *this* player, worked out the way the
        // server will work it out when the meeting is staged: the same
        // roll, the same species-day boost, the same sky, and the same
        // overworld engine asked what the buddy adds to the odds. A
        // shiny standing in a field is the one thing in the world worth
        // crossing it for, so it is drawn in its own coat rather than
        // left as a surprise sprung after the ball is thrown
        shiny:
          player != null &&
          deriveShiny(species, traitValue, staged.timestamp, player, {
            weather: staged.weather,
            shinyBoost: overworld.checkEncounterShiny(live.id),
          }),
        // Read off the roll the way the meeting reads it, so a species
        // drawn again for its females stands in the coat it is met in
        female: deriveGender(species, traitValue) === Genders.Female,
      });
    }
  };

  for (const [x, y] of viewChunks(originX, originY)) {
    const chunk = world.getChunk(x, y);
    // Where the chunk's own cell 0 sits on the board, so a chunk cell
    // is placed by two additions rather than a division apiece
    const shiftX = x * CHUNK_CELLS - originX;
    const shiftY = y * CHUNK_CELLS - originY;
    const board = (cell: number): number | null => {
      const bx = (cell % CHUNK_CELLS) + shiftX;
      const by = Math.floor(cell / CHUNK_CELLS) + shiftY;

      return bx < 0 || by < 0 || bx >= BOARD_CELLS || by >= BOARD_CELLS
        ? null
        : by * BOARD_CELLS + bx;
    };
    const carry = <T>(from: Map<number, T>, into: Map<number, T>): void => {
      for (const [cell, value] of from) {
        const seat = board(cell);

        if (seat != null) {
          into.set(seat, value);
        }
      }
    };

    // A legendary lair with nothing to host this window is a shadow lair
    const standFallenLairs = (standing: ChunkSnapshot): void => {
      for (const cell of standing.getFallenLairs()) {
        const seat = board(cell);

        if (seat != null) {
          landmarks.set(seat, Landmark.ShadowLair);
        }
      }
    };

    // The fixtures are the chunk seed's answer rather than a window's,
    // so they are drawn whether or not the window has landed. Pressing
    // one before it has says so
    carry(chunk.getLandmarkCells(), landmarks);
    carry(chunk.getDecorationCells(), decorations);

    // A landmark whose dungeon registered a gate style stands as that gate,
    // open until the player's answers are laid over it (`standGates`)
    for (const cell of chunk.getLandmarkCells().keys()) {
      const seat = board(cell);
      const style = seat == null ? null : getEntranceStyle(chunk, cell);
      const entrance = style == null ? null : dungeonAt(chunk, cell);

      if (seat != null && style != null && entrance != null && hasGateStyle(style)) {
        gates.set(seat, { style, state: GateState.Open });
        entrances.set(seat, entrance.key);
      }
    }

    const record = records.get(`${x},${y}`);

    // A window of the other layer at the same coordinates is not this chunk's
    if (record == null || record.record.seed !== chunk.seed) {
      // Pokemon need no window: they come off the clock, so they stand
      // while their chunk's window is still on its way
      if (nearby.has(`${x},${y}`)) {
        standSpawns(x, y, chunk, board, new ChunkSnapshot(chunk, instant, offset), shiftX, shiftY);
      }
      // Out past the live circle nothing is read, but the people there
      // are the clock's roll, so they are dressed as they stand rather
      // than as a stand-in grunt or ace trainer
      if (now != null) {
        const derived = new ChunkSnapshot(chunk, now, offset);

        carry(derived.getWanderingNpcs(), wanderers);
        carry(derived.getWandererCoats(), coats);
        carry(raidBeacons(derived), beacons);
        standFallenLairs(derived);
      }
      continue;
    }

    const snapshot = new ChunkSnapshot(chunk, record.record.timestamp, offset);
    chunks.push({
      x,
      y,
      snapshot,
      board,
      world: (cell) => [
        x * CHUNK_CELLS + (cell % CHUNK_CELLS),
        y * CHUNK_CELLS + Math.floor(cell / CHUNK_CELLS),
      ],
    });
    covering.set(`${x},${y}`, snapshot);
    carry(snapshot.getItemCaches(), caches);
    carry(snapshot.getPhenomena(), phenomena);
    carry(snapshot.getBerryPatches(), berries);
    carry(snapshot.getApricornTrees(), berries);
    carry(snapshot.getWanderingNpcs(), wanderers);
    carry(snapshot.getWandererCoats(), coats);
    carry(raidBeacons(snapshot), beacons);
    standFallenLairs(snapshot);

    if (nearby.has(`${x},${y}`)) {
      standSpawns(x, y, chunk, board, snapshot, shiftX, shiftY);
    }
  }

  const ground = readBoardGround(world, originX, originY, boardMargin(edge), BOARD_CELLS);
  const walls = new Set<number>();
  // Whether a cell stops a walk depends only on the world cell, so what the last
  // board worked out still holds for the cells both boards cover
  const before = lastWalls?.world === world ? lastWalls : null;
  const shiftX = before == null ? 0 : originX - before.originX;
  const shiftY = before == null ? 0 : originY - before.originY;

  for (let cell = 0; cell < BOARD_CELLS * BOARD_CELLS; cell++) {
    const x = cell % BOARD_CELLS;
    const y = Math.floor(cell / BOARD_CELLS);
    const oldX = x + shiftX;
    const oldY = y + shiftY;

    if (before != null && oldX >= 0 && oldY >= 0 && oldX < BOARD_CELLS && oldY < BOARD_CELLS) {
      if (before.walls.has(oldY * BOARD_CELLS + oldX)) {
        walls.add(cell);
      }
      continue;
    }
    // A tree stops a walk, and so does the face of a cliff: the cell
    // the rim is drawn on is the cliff itself, and only a road cut
    // through it opens a way up. A volcano's water is lava, and
    // stops one too
    if (
      ground.role(x, y) === 'wall' ||
      blocksWalk(world, originX + x, originY + y) ||
      (ground.role(x, y) === 'water' && isLavaAt(world, originX + x, originY + y))
    ) {
      walls.add(cell);
    }
  }
  lastWalls = { world, originX, originY, walls };

  // The window under the player, or the one it is about to be. A
  // window's instant snaps to its interval, so a snapshot rolled off
  // the clock is the same window the server publishes; walking into a
  // chunk is not a reason to take the whole board away while its
  // record crosses the wire
  const under =
    covering.get(`${playerX},${playerY}`) ??
    new ChunkSnapshot(world.getChunk(playerX, playerY), localNow(offset), offset);

  return {
    originX,
    originY,
    chunkX: playerX,
    chunkY: playerY,
    biome: world.getCellBiome(originX + BOARD_CENTER, originY + BOARD_CENTER),
    weather: world.getWeather(playerX, playerY, under.weatherWindow),
    lamp: overworld.checkLampReach(
      world.depth === Depth.Cave ? CAVE_DARK_CELLS : DARK_DAY_LAMP_CELLS,
    ),
    underground: world.depth === Depth.Cave,
    revealsHeld: overworld.checkRevealsHeld(),
    revealsFlight: overworld.checkRevealsFlight(),
    revealsAbility: overworld.checkRevealsAbility(),
    snapshot: under,
    chunks,
    at: (cell) => {
      const worldX = originX + (cell % BOARD_CELLS);
      const worldY = originY + Math.floor(cell / BOARD_CELLS);
      const where = `${chunkOfCell(worldX)},${chunkOfCell(worldY)}`;
      const snapshot = covering.get(where) ?? spots.get(where);

      return snapshot == null
        ? null
        : { snapshot, cell: cellInChunk(worldY) * CHUNK_CELLS + cellInChunk(worldX) };
    },
    landmarks,
    ground,
    walls,
    decorations,
    spawns,
    caches,
    phenomena,
    berries,
    wanderers,
    coats,
    beacons,
    gates,
    entrances,
  };
}
