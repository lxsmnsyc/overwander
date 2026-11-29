import type { GateStyle } from '../../canvas/gate/registry';
import { type RandomSource, sourceOf } from '../../core/draws';
import Landmark from '../../data/overworld/landmark';
import {
  type DungeonGate,
  DungeonKind,
  type DungeonRef,
  getDungeonKey,
  getDungeonWindow,
  readDungeonKey,
} from '../../model/dungeon-record';
import type Chunk from '../chunk';
import { CELL_COUNT, CHUNK_CELLS, SURROUNDING, worldCell } from '../grid';
import { levelAt } from '../terrain/terrace';
import type World from '../world';

/**
 * Where the dungeons stand on the map.
 *
 * Every kind registers a resolver, which says which of its dungeons, if
 * any, stands on a landmark cell. A kind that stands on a landmark the
 * world already lays (a town's `EliteFour` lot, a `FrontierBrain`, a
 * `TeamRocket` stop, a lair) needs nothing else. A kind with no landmark
 * of its own also registers where its gates go, and this module places
 * each one as a `Landmark.DungeonGate` after the rolled landmarks and the
 * scenery, through draws of its own. So nothing the world already rolled
 * moves, and a world with no gate plan places no gate at all.
 */

/** Which of a kind's dungeons stands on a landmark cell, or null for none of its own */
export type EntranceResolver = (
  chunk: Chunk,
  cell: number,
  landmark: Landmark,
) => DungeonRef | null;

/** One gate a kind asks for in a chunk */
export interface GateSite {
  /** Names the gate's draws, so one kind's gates never move another's */
  label: string;
  /** The landmark cell the gate stands beside. Left out, it stands anywhere free in the chunk */
  anchor?: number;
  /** The share of the chunks asked that hold the gate, 1 when left out */
  chance?: number;
  /**
   * How far from the anchor the gate may stand, in cells, 2 when left
   * out: the cells two steps away are tried first, then each ring
   * beyond them up to this one. Only meaningful with an `anchor`
   */
  reach?: number;
}

/**
 * The gates a kind asks for in a chunk, given what the chunk already laid.
 * It reads `landmarks` and never `chunk.getLandmarkCells()` or
 * `chunk.getLandmarkArea()`: the plan runs while those are being built,
 * so asking for them recurses
 */
export type GatePlan = (chunk: Chunk, landmarks: ReadonlyMap<number, Landmark>) => GateSite[];

/** What the chunk tells the placement about its own cells, before any gate */
export interface GateGround {
  /** The landmarks the chunk laid and rolled, by cell */
  landmarks: ReadonlyMap<number, Landmark>;
  /** Whether a gate may stand here: dry, clear, off every landmark's ring and off the scenery's */
  isFree(cell: number): boolean;
  /** Whether anything stands here: a landmark or a piece of scenery */
  isStoodOn(cell: number): boolean;
}

/**
 * How many cells north of a gate its emblem hangs over as the laid-back
 * board draws it (about 3.3 to 4 cells up, `GATE_REACH` in
 * `src/canvas/gate/parts.ts`). Nothing may stand there, or the emblem
 * would cover it
 */
export const GATE_SHADE = 4;

/**
 * What a kind file in `kinds/` may export beside its floors, as
 * `createEntrance`: its resolver, and where its gates go and how they
 * look when it has them. Read by the same eager glob as `run-floor.ts`
 * and called once, before the first chunk is read
 */
export interface KindEntrance {
  kind: DungeonKind;
  resolve: EntranceResolver;
  plan?: GatePlan;
  style?: GateStyle;
  /**
   * Whether the entrance on a cell stands open in a dungeon window. Left
   * out, an entrance is always open. A kind that stands on a cell the
   * world already lays (a Team Rocket cell) uses it so the cell offers
   * the dungeon only in the windows it rolled one
   */
  isOpen?: (chunk: Chunk, cell: number, windowAt: number) => boolean;
}

const KIND_FILES = import.meta.glob<{ createEntrance?: () => KindEntrance }>('./kinds/*.ts', {
  eager: true,
});

/** Whether the kind files have registered, or a test has asked for an empty registry */
let kindsLoaded = false;

const resolvers = new Map<DungeonKind, EntranceResolver>();
const plans = new Map<DungeonKind, GatePlan>();
const styles = new Map<DungeonKind, GateStyle>();
const openings = new Map<DungeonKind, NonNullable<KindEntrance['isOpen']>>();

/** The resolvers by kind, lowest first, so the answer never depends on import order */
let resolverOrder: [DungeonKind, EntranceResolver][] = [];
/**
 * The order kinds place their gates in: the order the kinds were added.
 * A gate takes its cell before every gate of a kind later in the list,
 * so a kind added later never moves another kind's gates. Append-only:
 * a new kind with a gate plan goes at the end, whatever its number
 */
export const GATE_ORDER: readonly DungeonKind[] = [
  DungeonKind.Summit,
  DungeonKind.CompanionTrail,
  DungeonKind.EndlessStair,
  DungeonKind.Lair,
];

/** The kinds with both a plan and a resolver, in `GATE_ORDER`, then any other by number */
let planOrder: [DungeonKind, GatePlan][] = [];
/** Moved by every registration, so a kept answer is dropped */
let version = 0;
/**
 * Set by the first placement. A chunk keeps its landmarks once read, so a
 * kind registered after that would leave the chunks already read without
 * its gates while later ones have them
 */
let sealed = false;

/**
 * Registers what each kind file exports as `createEntrance`. Runs once,
 * on the first registration, read or placement, so a kind file's
 * entrance is in before the seal however the registry is first reached
 */
function loadKinds(): void {
  if (kindsLoaded) {
    return;
  }
  kindsLoaded = true;
  for (const file of Object.values(KIND_FILES)) {
    const entrance = file.createEntrance?.();

    if (entrance == null) {
      continue;
    }
    registerDungeonEntrance(entrance.kind, entrance.resolve);
    if (entrance.plan != null) {
      registerDungeonGate(entrance.kind, entrance.plan);
    }
    if (entrance.style != null) {
      registerEntranceStyle(entrance.kind, entrance.style);
    }
    if (entrance.isOpen != null) {
      openings.set(entrance.kind, entrance.isOpen);
    }
  }
}

function checkOpen(kind: DungeonKind): void {
  loadKinds();
  if (sealed) {
    throw new Error(`Dungeon kind ${kind} registered after the first chunk was read`);
  }
}

function sortByKind<T>(entries: Map<DungeonKind, T>): [DungeonKind, T][] {
  return [...entries].sort((one, two) => one[0] - two[0]);
}

function refreshOrder(): void {
  resolverOrder = sortByKind(resolvers);

  const placing = new Map<DungeonKind, GatePlan>();

  // A gate nobody resolves would be a cell with nothing to draw, so a
  // plan counts only once its kind resolves its gates too
  for (const [kind, plan] of plans) {
    if (resolvers.has(kind)) {
      placing.set(kind, plan);
    }
  }
  planOrder = sortByGateOrder(placing);
  version += 1;
}

/** Where a kind's gates are placed: its place in `GATE_ORDER`, or after them all */
function readGateRank(kind: DungeonKind): number {
  const at = GATE_ORDER.indexOf(kind);

  return at < 0 ? GATE_ORDER.length : at;
}

/**
 * Plans in `GATE_ORDER`. A kind left out of it (a test's own plan) comes
 * after every listed kind, lowest number first
 */
function sortByGateOrder(entries: Map<DungeonKind, GatePlan>): [DungeonKind, GatePlan][] {
  return [...entries].sort(
    (one, two) => readGateRank(one[0]) - readGateRank(two[0]) || one[0] - two[0],
  );
}

/** The kinds whose gates are placed, in the order they are placed */
export function listGateKinds(): DungeonKind[] {
  loadKinds();

  const kinds: DungeonKind[] = [];

  for (const [kind] of planOrder) {
    kinds.push(kind);
  }
  return kinds;
}

/**
 * Registers which of a kind's dungeons stands on a landmark cell. Called
 * once per kind, before the first chunk is read, and throws after it
 */
export function registerDungeonEntrance(kind: DungeonKind, resolve: EntranceResolver): void {
  checkOpen(kind);
  if (resolvers.has(kind)) {
    throw new Error(`Dungeon kind ${kind} already resolves its entrances`);
  }
  resolvers.set(kind, resolve);
  refreshOrder();
}

/**
 * Registers where a kind's gates go, for a kind with no landmark of its
 * own. Its gates are placed only while the kind also has a resolver, and
 * the resolver is asked for each with `Landmark.DungeonGate`. Called
 * before the first chunk is read, and throws after it
 */
export function registerDungeonGate(kind: DungeonKind, plan: GatePlan): void {
  checkOpen(kind);
  if (plans.has(kind)) {
    throw new Error(`Dungeon kind ${kind} already places its gates`);
  }
  plans.set(kind, plan);
  refreshOrder();
}

/**
 * Forgets every registration, the kind files' included, and opens the
 * registries again. For tests only: the kind files are not loaded again
 */
export function resetDungeonEntrances(): void {
  kindsLoaded = true;
  resolvers.clear();
  plans.clear();
  styles.clear();
  openings.clear();
  sealed = false;
  refreshOrder();
}

/**
 * Forgets one kind's entrance, so a test can open that kind's runs at keys
 * that name no cell. For tests only
 */
export function dropDungeonEntrance(kind: DungeonKind): void {
  loadKinds();
  resolvers.delete(kind);
  plans.delete(kind);
  styles.delete(kind);
  openings.delete(kind);
  refreshOrder();
}

/** Registers the gate style a kind's entrances are drawn in */
export function registerEntranceStyle(kind: DungeonKind, style: GateStyle): void {
  loadKinds();
  if (styles.has(kind)) {
    throw new Error(`Dungeon kind ${kind} already has a gate style`);
  }
  styles.set(kind, style);
}

/** The ref a resolver answers for its own entrance on a cell. `windowAt` is filled by `dungeonAt` */
export function createEntranceRef(chunk: Chunk, cell: number, kind: DungeonKind): DungeonRef {
  return {
    kind,
    key: getDungeonKey(chunk.world.generation, kind, chunk.world.depth, chunk.x, chunk.y, cell),
    cell,
    windowAt: 0,
  };
}

/** The stage's own seeded ordering of its candidate cells, as `chunk.ts` shuffles its own */
function shuffleCells(rng: RandomSource, cells: number[]): number[] {
  const order = [...cells];

  for (let at = order.length - 1; at > 0; at -= 1) {
    const pick = Math.floor(rng.random() * (at + 1));

    [order[at], order[pick]] = [order[pick], order[at]];
  }
  return order;
}

/** Every cell of the chunk, in row-major order */
const ALL_CELLS = ((): number[] => {
  const cells: number[] = [];

  for (let cell = 0; cell < CELL_COUNT; cell++) {
    cells.push(cell);
  }
  return cells;
})();

/**
 * The cells `distance` steps from the anchor, diagonals included, clipped
 * to the chunk. Two steps is just outside the ring the anchor keeps clear,
 * so the gate's own ring meets the anchor's and neither stands on the
 * other's
 */
function getOuterRing(anchor: number, distance = 2): number[] {
  const x = anchor % CHUNK_CELLS;
  const y = Math.floor(anchor / CHUNK_CELLS);
  const cells: number[] = [];

  for (let dy = -distance; dy <= distance; dy++) {
    for (let dx = -distance; dx <= distance; dx++) {
      const nx = x + dx;
      const ny = y + dy;

      if (
        (Math.abs(dx) === distance || Math.abs(dy) === distance) &&
        nx >= 0 &&
        nx < CHUNK_CELLS &&
        ny >= 0 &&
        ny < CHUNK_CELLS
      ) {
        cells.push(ny * CHUNK_CELLS + nx);
      }
    }
  }
  return cells;
}

/** The cells touching one, diagonals included, clipped to the chunk */
function getRing(cell: number): number[] {
  const x = cell % CHUNK_CELLS;
  const y = Math.floor(cell / CHUNK_CELLS);
  const cells: number[] = [];

  for (const [dx, dy] of SURROUNDING) {
    const nx = x + dx;
    const ny = y + dy;

    if (nx >= 0 && nx < CHUNK_CELLS && ny >= 0 && ny < CHUNK_CELLS) {
      cells.push(ny * CHUNK_CELLS + nx);
    }
  }
  return cells;
}

/** The cells north of a gate that its emblem hangs over, nearest first */
export function getGateShade(cell: number): number[] {
  const cells: number[] = [];

  for (let step = 1; step <= GATE_SHADE && cell - step * CHUNK_CELLS >= 0; step++) {
    cells.push(cell - step * CHUNK_CELLS);
  }
  return cells;
}

/** Whether a cell and all eight around it stand on one level, so the dais sits flat */
function isFlatAt(chunk: Chunk, cell: number): boolean {
  const x = worldCell(chunk.x, cell % CHUNK_CELLS);
  const y = worldCell(chunk.y, Math.floor(cell / CHUNK_CELLS));
  const level = levelAt(chunk.world, x, y);

  for (const [dx, dy] of SURROUNDING) {
    if (levelAt(chunk.world, x + dx, y + dy) !== level) {
      return false;
    }
  }
  return true;
}

/** What the placement has laid so far in one chunk */
interface Laying {
  /** The gates, by cell, and the kind each belongs to */
  owners: Map<number, DungeonKind>;
  /** The gates, their rings and their shade, which no later gate takes */
  taken: Set<number>;
}

/** Whether a gate may stand on this cell, given what the chunk and the gates before it hold */
function canStandAt(chunk: Chunk, ground: GateGround, laying: Laying, cell: number): boolean {
  // The cell itself: free of every landmark's approach, the scenery and
  // the gates already laid, and with its whole shade inside the chunk
  if (laying.taken.has(cell) || !ground.isFree(cell) || cell < GATE_SHADE * CHUNK_CELLS) {
    return false;
  }

  // The stairwell opens to the south, so the cell in front is walked ground
  const south = cell + CHUNK_CELLS;

  if (
    south >= CELL_COUNT ||
    chunk.getCellRole(south) !== 'ground' ||
    chunk.getFaceCells().has(south) ||
    chunk.getLavaCells().has(south)
  ) {
    return false;
  }

  // Nothing stands where the emblem hangs
  for (const shaded of getGateShade(cell)) {
    if (ground.isStoodOn(shaded) || laying.owners.has(shaded)) {
      return false;
    }
  }
  return isFlatAt(chunk, cell);
}

/**
 * Places one gate, or answers null where it does not stand. Its draws are
 * its own stream, `${chunk.seed}dungeon-gates` with the kind, the site's
 * label and its anchor, so the `landmarks` stream is never read again and
 * one site's gate never moves another's
 */
function placeGate(
  chunk: Chunk,
  kind: DungeonKind,
  site: GateSite,
  ground: GateGround,
  laying: Laying,
): number | null {
  const draws = chunk.world.draws(
    `${chunk.seed}dungeon-gates:${kind}:${site.label}:${site.anchor ?? ''}`,
  );

  // Whether this chunk holds the gate, drawn first and always, so the
  // cell's draws are the same whatever the chance says
  const stands = draws.random('gate-kind') < (site.chance ?? 1);
  const candidates = site.anchor == null ? ALL_CELLS : getOuterRing(site.anchor);
  const order = shuffleCells(sourceOf(draws, 'gate-cell'), candidates);

  if (!stands) {
    return null;
  }
  for (const cell of order) {
    if (canStandAt(chunk, ground, laying, cell)) {
      return cell;
    }
  }

  // A site that may reach further tries each ring beyond the first, nearest
  // first, each in a seeded order of its own; a site that may not stops here
  if (site.anchor != null) {
    for (let distance = 3; distance <= (site.reach ?? 2); distance++) {
      const ring = shuffleCells(
        sourceOf(draws, `gate-cell-${distance}`),
        getOuterRing(site.anchor, distance),
      );

      for (const cell of ring) {
        if (canStandAt(chunk, ground, laying, cell)) {
          return cell;
        }
      }
    }
  }
  return null;
}

/** The gates each chunk was given, by cell, and the kind each belongs to */
const placed = new WeakMap<Chunk, Map<number, DungeonKind>>();

/** No gates, shared, for every chunk no plan asks anything of */
const NO_GATES: ReadonlyMap<number, DungeonKind> = new Map();

/**
 * Places every registered kind's gates in a chunk, after its landmarks and
 * its scenery. Called once per chunk, by `Chunk.getLandmarkCells`, which
 * adds each as a `Landmark.DungeonGate`. With no plan registered it
 * returns at once and asks the ground nothing
 */
export function placeDungeonGates(
  chunk: Chunk,
  ground: GateGround,
): ReadonlyMap<number, DungeonKind> {
  loadKinds();
  sealed = true;
  if (planOrder.length === 0) {
    return NO_GATES;
  }

  // Each kind's sites in kind order, each placed around what is laid
  // before it
  const laying: Laying = { owners: new Map(), taken: new Set() };

  for (const [kind, plan] of planOrder) {
    for (const site of plan(chunk, ground.landmarks)) {
      const cell = placeGate(chunk, kind, site, ground, laying);

      if (cell == null) {
        continue;
      }
      laying.owners.set(cell, kind);
      laying.taken.add(cell);
      for (const near of getRing(cell)) {
        laying.taken.add(near);
      }
      for (const shaded of getGateShade(cell)) {
        laying.taken.add(shaded);
      }
    }
  }
  placed.set(chunk, laying.owners);
  return laying.owners;
}

/** Which dungeon stands on a landmark cell, from the resolvers alone */
function findEntrance(chunk: Chunk, cell: number): DungeonRef | null {
  const landmark = chunk.getLandmarkCells().get(cell);

  if (landmark == null) {
    return null;
  }

  // A gate belongs to the kind that placed it, and only that kind is asked
  if (landmark === Landmark.DungeonGate) {
    const owner = placed.get(chunk)?.get(cell);
    const resolve = owner == null ? undefined : resolvers.get(owner);

    return resolve?.(chunk, cell, landmark) ?? null;
  }

  // Any other landmark is the first kind's that claims it
  for (const [, resolve] of resolverOrder) {
    const ref = resolve(chunk, cell, landmark);

    if (ref != null) {
      return ref;
    }
  }
  return null;
}

/** What each chunk's cells resolved to, kept until a registration moves the version */
const resolved = new WeakMap<Chunk, { version: number; refs: Map<number, DungeonRef | null> }>();

function resolveEntrance(chunk: Chunk, cell: number): DungeonRef | null {
  loadKinds();

  let held = resolved.get(chunk);

  if (held?.version !== version) {
    held = { version, refs: new Map() };
    resolved.set(chunk, held);
  }
  if (held.refs.has(cell)) {
    return held.refs.get(cell) ?? null;
  }

  const ref = findEntrance(chunk, cell);

  held.refs.set(cell, ref);
  return ref;
}

/**
 * Whether a ref's entrance stands open in the window of `now`: always for a
 * kind with no opening rule, otherwise as the kind says
 */
function isRefOpen(chunk: Chunk, ref: DungeonRef, now: number): boolean {
  const opening = openings.get(ref.kind);

  return opening == null || opening(chunk, ref.cell, getDungeonWindow(ref.kind, now));
}

/**
 * Which dungeon, if any, stands on a landmark cell. Pure, from the chunk.
 * `windowAt` is the window open at `now`, for the browser's own use, since
 * the server sets its own. The folder reads no clock, so a caller that
 * wants the window passes the time; left out, `windowAt` is 0 and a kind
 * that opens only in some windows answers its entrance at any time. With
 * `now`, a cell whose dungeon is shut in that window answers null
 */
export function dungeonAt(chunk: Chunk, cell: number, now?: number): DungeonRef | null {
  const ref = resolveEntrance(chunk, cell);

  if (ref == null) {
    return null;
  }
  if (now == null) {
    return ref;
  }
  return isRefOpen(chunk, ref, now) ? { ...ref, windowAt: getDungeonWindow(ref.kind, now) } : null;
}

/**
 * The dungeon a cell holds in any window, shut or open, with `windowAt` set
 * for `now`. For finding a run left open on a cell whose window has turned
 */
export function heldDungeonAt(chunk: Chunk, cell: number, now: number): DungeonRef | null {
  const ref = resolveEntrance(chunk, cell);

  return ref == null ? null : { ...ref, windowAt: getDungeonWindow(ref.kind, now) };
}

/** The gate style the dungeon on a cell is drawn in, or null where none stands or none is registered */
export function getEntranceStyle(chunk: Chunk, cell: number): GateStyle | null {
  const ref = resolveEntrance(chunk, cell);

  return ref == null ? null : (styles.get(ref.kind) ?? null);
}

/** Whether a kind resolves its entrances, so the server can check a gate stands at a key */
export function hasDungeonEntrance(kind: DungeonKind): boolean {
  loadKinds();
  return resolvers.has(kind);
}

/**
 * The entrance a gate the browser sent names, or null where its key does
 * not name one standing in this world, on the layer the key names, and
 * with `now` one open in that window. For the server, before it opens a run
 */
export function findDungeonEntrance(
  world: World,
  gate: DungeonGate,
  now?: number,
): DungeonRef | null {
  const parts = readDungeonKey(gate.key);

  if (
    parts == null ||
    parts.generation !== world.generation ||
    parts.kind !== gate.kind ||
    parts.cell !== gate.cell ||
    parts.cell >= CELL_COUNT
  ) {
    return null;
  }

  const chunk = world.at(parts.depth).getChunk(parts.chunkX, parts.chunkY);

  // A key past the world's edge reads a clamped chunk, which is another one
  if (chunk.x !== parts.chunkX || chunk.y !== parts.chunkY) {
    return null;
  }

  const ref = resolveEntrance(chunk, parts.cell);

  if (ref?.key !== gate.key || ref.kind !== gate.kind) {
    return null;
  }
  // With a clock, an entrance shut in that window is not one that stands
  return now == null || isRefOpen(chunk, ref, now) ? ref : null;
}
