import { type RandomSource, sourceOf } from '../core/draws';
import { CELL_COUNT, CHUNK_CELLS, SURROUNDING, worldCell } from './grid';
import Biome, {
  SpawnSurface,
  growsBerries,
  growsHoneyTrees,
  growsTrees,
  isIceBiome,
  isOpenSea,
  isWaterBiome,
} from '../data/ids/biome';
import { type GroundRole, isShelfAt, roleAt } from './terrain/ground';
import type World from './world';
import type Decoration from '../data/overworld/decoration';
import {
  MAX_DECORATIONS,
  MIN_DECORATIONS,
  getBiomeDecorations,
  getIslandDecorations,
} from '../data/overworld/decoration';
import Landmark, { LANDMARKS, LANDMARK_WEIGHTS } from '../data/overworld/landmark';
import {
  RETIRED_LANDMARKS,
  TOWN_LANDMARKS,
  getTownLots,
  isTownAt,
  portalCellIn,
  townOverChunk,
} from './town';
import { caveMouthCellIn } from './cave';
import { placeDungeonGates } from './dungeon/entrances';
import { isFace, isSeam } from './terrain/cliff';
import { isRouteAt } from './route';
import { Depth } from './depth';

export { CELL_COUNT, CHUNK_CELLS, cellInChunk, chunkOfCell, worldCell } from './grid';

/**
 * How much of the chunk anything may be placed in: all of it.
 *
 * It used to be the central 14x14, leaving a clear cell all the way
 * round for a player walking in from the chunk next door. Nobody walks
 * in any more, since the board is a window that follows the player
 * rather than the chunk they are in, and a clear rim on every chunk
 * drew a lattice of bare corridors across the world every sixteen
 * cells
 */
export const PLACEMENT_AREA = CHUNK_CELLS;

/**
 * Row-major cell indices of a size x size square centered on the
 * chunk grid. A window that cannot sit dead centre on an even grid is
 * pushed off the **near** edge — the low rows and columns — rather
 * than the far one, so the corner a chunk is read from is clear
 */
export function centeredCells(size: number): number[] {
  const offset = Math.ceil((CHUNK_CELLS - size) / 2);
  const cells: number[] = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      cells.push((offset + y) * CHUNK_CELLS + (offset + x));
    }
  }
  return cells;
}

/**
 * How many landmarks a chunk of open country holds.
 *
 * Thin on purpose. The services moved into the towns, so what is left
 * out here is what a player actually goes out for, and a couple of
 * them to a chunk is the difference between country worth crossing
 * and a shopping list laid over the whole world
 */
const MIN_LANDMARKS = 2;
const MAX_LANDMARKS = 4;

/**
 * The landmarks carved out of another one's rolls rather than rolled
 * themselves: `share` of the rolls that land on `from` become this one
 * instead, where the cell is dry ground and the chunk holds none yet.
 * Two carved from one landmark take its band in the order listed, so
 * adding a later one never moves an earlier one's share.
 *
 * Carving rather than weighing them into the pool keeps every other
 * roll where it was: a weight of their own would move the band every
 * later landmark is read from, and with it every chunk's landmarks
 */
const CARVED_LANDMARKS: { kind: Landmark; from: Landmark; share: number; caves: boolean }[] = [
  // Worth 3 of the cache's 15, which leaves the cache 12
  { kind: Landmark.MaxRaid, from: Landmark.ItemCache, share: 3 / 15, caves: false },
  // Worth 2 of the duel's 10: a trial is a trainer's challenge
  { kind: Landmark.Totem, from: Landmark.Trainer, share: 2 / 10, caves: true },
  // The next 2 of the cache's 15, which leaves the cache 10. Open
  // country only: an Alpha roams under the sky
  { kind: Landmark.AlphaRaid, from: Landmark.ItemCache, share: 2 / 15, caves: false },
  // The next 1 of the duel's 10, which leaves the duel 7. Open country
  // only: a Noble is a lord of the land under the sky
  { kind: Landmark.NobleArena, from: Landmark.Trainer, share: 1 / 10, caves: false },
  // The next 1 of the cache's 15, which leaves the cache 9. Underground
  // too: a Tera crystal grows out of rock wherever there is some
  { kind: Landmark.TeraRaid, from: Landmark.ItemCache, share: 1 / 15, caves: true },
];

/**
 * What a rolled landmark becomes, given where in its own band the roll
 * fell (0 to 1). Null where it stays itself
 */
function carvedFrom(kind: Landmark, within: number, depth: Depth): Landmark | null {
  let floor = 0;

  for (const carved of CARVED_LANDMARKS) {
    if (carved.from !== kind) {
      continue;
    }
    if (within >= floor && within < floor + carved.share) {
      return carved.caves || depth !== Depth.Cave ? carved.kind : null;
    }
    floor += carved.share;
  }
  return null;
}

/**
 * What the open country still holds: everything a town does not, less
 * the cave mouths, which are cut where the ground has a hillside to
 * cut them into rather than rolled anywhere, and the carved ones
 */
const WILD_LANDMARKS = ((): Landmark[] => {
  // A retired landmark is laid nowhere, out here included
  const town = new Set([...TOWN_LANDMARKS, ...RETIRED_LANDMARKS]);
  const carved = new Set<Landmark>();
  const wild: Landmark[] = [];

  for (const entry of CARVED_LANDMARKS) {
    carved.add(entry.kind);
  }
  for (const kind of LANDMARKS) {
    if (!town.has(kind) && kind !== Landmark.CaveMouth && !carved.has(kind)) {
      wild.push(kind);
    }
  }
  return wild;
})();

/**
 * What the caves hold.
 *
 * Everything that belongs under a hill and nothing that wants a sky
 * over it: no bushes, no trees, no stalls, no seats of the league.
 * What is left is what a player goes underground for, which is the
 * same list the open country keeps minus everything that grows
 */
const CAVE_LANDMARKS: Landmark[] = [
  Landmark.ItemCache,
  Landmark.Nest,
  Landmark.TeamRocket,
  Landmark.Trainer,
  Landmark.LegendaryLair,
  Landmark.ShadowLair,
];

/**
 * The roll pool on the open seas: a berry bush cannot grow on water
 * and people have nowhere to stand, so neither bushes nor any of the
 * landmarks somebody stands at is rolled there.
 *
 * The duel is the exception. A trainer out here is a swimmer, a
 * sailor or somebody on a float, which `getBiomeTrainers` narrows the
 * country's list down to, and none of them needs ground
 */
const SEA_PEOPLE = new Set([
  Landmark.BerryPatch,
  Landmark.ApricornTree,
  Landmark.WanderingNpc,
  Landmark.TeamRocket,
  Landmark.GymLeader,
  Landmark.EliteFour,
  Landmark.Champion,
  Landmark.Market,
  Landmark.GymSeat,
  Landmark.AuctionBoard,
  Landmark.FrontierBrain,
  Landmark.PokemonCenter,
]);

/**
 * Whether this landmark may take a water cell, given the country that
 * cell is in.
 *
 * Everybody in `SEA_PEOPLE` needs ground under them wherever they
 * are, and a lake in a field is as wet as the ocean. The duel is the
 * same exception it is out at sea and for the same reason: a trainer
 * on water is a swimmer, and only the open sea narrows the country's
 * list down to the people who could be standing there
 */
export function landmarkFloats(landmark: Landmark, biome: Biome): boolean {
  if (landmark === Landmark.Trainer) {
    return isOpenSea(biome);
  }
  return !SEA_PEOPLE.has(landmark);
}

const BIOME_LANDMARKS = new Map<number, Landmark[]>();

/**
 * The pool a biome rolls its open country from: what cannot stand or
 * grow there is out. A barren or frozen chunk bears no berries and a
 * treeless one no apricorns, so those rolls go to something else
 * rather than putting a bush on the lava. What belongs to a town is
 * never in it, since a town lays its own lots
 */
function biomeLandmarks(biome: Biome, depth: Depth): Landmark[] {
  const key = biome * 2 + depth;
  const held = BIOME_LANDMARKS.get(key);

  if (held != null) {
    return held;
  }
  if (depth === Depth.Cave) {
    BIOME_LANDMARKS.set(key, CAVE_LANDMARKS);
    return CAVE_LANDMARKS;
  }

  const pool: Landmark[] = [];

  for (const kind of WILD_LANDMARKS) {
    if (isOpenSea(biome) && SEA_PEOPLE.has(kind)) {
      continue;
    }
    if (kind === Landmark.BerryPatch && !growsBerries(biome)) {
      continue;
    }
    if (kind === Landmark.ApricornTree && !growsTrees(biome)) {
      continue;
    }
    if (kind === Landmark.HoneyTree && !growsHoneyTrees(biome)) {
      continue;
    }
    pool.push(kind);
  }

  BIOME_LANDMARKS.set(key, pool);
  return pool;
}

/**
 * The wild landmarks a chunk holds at most one of. A lair is a place
 * rather than a patrol, and two of the same one in sight of each
 * other is one raid offered twice
 */
const SINGLETON_LANDMARKS = new Set([Landmark.LegendaryLair, Landmark.ShadowLair]);

/** The lairs, which stand on the water as readily as on the ground */
const LAIR_LANDMARKS = new Set([Landmark.LegendaryLair, Landmark.ShadowLair]);

/**
 * The cells touching one, diagonals included, clipped to the chunk.
 * A landmark keeps this ring clear of everything else, so there is
 * always somewhere to stand beside it.
 *
 * Clipped, so a fixture on a chunk's edge only holds its own chunk's
 * side of the ring clear: two of them either side of a boundary may
 * end up touching, which is the price of a chunk that is a unit of
 * bookkeeping rather than of walking
 */
export function neighborCells(cell: number): number[] {
  const x = cell % CHUNK_CELLS;
  const y = Math.floor(cell / CHUNK_CELLS);
  const cells: number[] = [];

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;

      if ((dx !== 0 || dy !== 0) && nx >= 0 && nx < CHUNK_CELLS && ny >= 0 && ny < CHUNK_CELLS) {
        cells.push(ny * CHUNK_CELLS + nx);
      }
    }
  }
  return cells;
}

/**
 * The stage's own seeded ordering of its candidate cells. Every stage
 * walks one of these and skips what is already claimed, rather than
 * inheriting a pruned list from the stage before — so a change to one
 * stage shifts the others only where a collision actually moves
 */
function shuffled(rng: RandomSource, cells: number[]): number[] {
  const order = [...cells];

  for (let at = order.length - 1; at > 0; at -= 1) {
    const pick = Math.floor(rng.random() * (at + 1));

    [order[at], order[pick]] = [order[pick], order[at]];
  }
  return order;
}

/**
 * Cells and the rings around them, as one set
 */
function spread(cells: Iterable<number>): Set<number> {
  const area = new Set<number>();

  for (const cell of cells) {
    area.add(cell);
    for (const neighbor of neighborCells(cell)) {
      area.add(neighbor);
    }
  }
  return area;
}

/**
 * One overworld cell: its coordinates, the biome its climate
 * resolved to, and the seed that deterministically drives everything
 * generated inside it
 */
export default class Chunk {
  constructor(
    public readonly x: number,
    public readonly y: number,
    public readonly seed: string,
    public readonly biome: Biome,
    /** The fields the ground under it is read out of */
    public readonly world: World,
  ) {}

  private readonly roles: (GroundRole | undefined)[] = new Array<GroundRole | undefined>(
    CELL_COUNT,
  );

  /**
   * What a player finds underfoot on one of the chunk's cells, read
   * out of the world's own fields rather than grown here.
   *
   * A chunk knows nothing about where a lake or a ridge begins, which
   * is the point: the same field answers for the cell on the far side
   * of the boundary, so two chunks agree on a shore without being
   * told. Read one cell at a time and kept, since placing the
   * landmarks asks about a few dozen of the 256 and nothing else
   */
  getCellRole(cell: number): GroundRole {
    const known = this.roles[cell];

    if (known != null) {
      return known;
    }

    const role = roleAt(
      this.world,
      worldCell(this.x, cell % CHUNK_CELLS),
      worldCell(this.y, Math.floor(cell / CHUNK_CELLS)),
    );

    this.roles[cell] = role;
    return role;
  }

  /** Every cell whose role is this one */
  private cellsWhere(wanted: GroundRole): Set<number> {
    const cells = new Set<number>();

    for (let cell = 0; cell < CELL_COUNT; cell++) {
      if (this.getCellRole(cell) === wanted) {
        cells.add(cell);
      }
    }
    return cells;
  }

  private cellBiomes: Uint8Array | null = null;

  /**
   * The country every cell belongs to, by row-major index. A chunk
   * holds as many as the borders running through it leave it with,
   * and `biome` is only the one in the middle
   */
  getCellBiomes(): Uint8Array {
    if (this.cellBiomes == null) {
      const biomes = new Uint8Array(CELL_COUNT);

      for (let cell = 0; cell < CELL_COUNT; cell++) {
        biomes[cell] = this.world.getCellBiome(
          worldCell(this.x, cell % CHUNK_CELLS),
          worldCell(this.y, Math.floor(cell / CHUNK_CELLS)),
        );
      }
      this.cellBiomes = biomes;
    }
    return this.cellBiomes;
  }

  private waterCells: Set<number> | null = null;

  /** Every cell of the chunk that is swum rather than walked */
  getWaterCells(): Set<number> {
    this.waterCells ??= this.cellsWhere('water');
    return this.waterCells;
  }

  /** Which pool a spawn on this cell draws from, read off the water drawn there */
  getCellSurface(cell: number): SpawnSurface {
    if (this.getCellRole(cell) !== 'water') {
      return SpawnSurface.Land;
    }
    return isIceBiome(this.getCellBiomes()[cell]) ? SpawnSurface.Ice : SpawnSurface.Water;
  }

  private lavaCells: Set<number> | null = null;

  /** The water cells that are a volcano's lava, which nothing walks on or stands on */
  getLavaCells(): Set<number> {
    if (this.lavaCells == null) {
      const biomes = this.getCellBiomes();
      const lava = new Set<number>();

      for (const cell of this.getWaterCells()) {
        // The cell biomes are a byte array, so the enum is widened to compare
        // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
        if (biomes[cell] === (Biome.Volcano as number)) {
          lava.add(cell);
        }
      }
      this.lavaCells = lava;
    }
    return this.lavaCells;
  }

  private spotCells: Set<number> | null = null;

  /**
   * The cells that are the other ground: pools and rivers on a land
   * chunk, banks in a wetland. What counts as a spot depends on the
   * country the chunk is mostly in, since a spot is what the ground
   * around it is not
   */
  getSpotCells(): Set<number> {
    this.spotCells ??= this.cellsWhere(isWaterBiome(this.biome) ? 'ground' : 'water');
    return this.spotCells;
  }

  private rockCells: Set<number> | null = null;

  /**
   * The chunk's solid rock, which only a cave has: above ground the
   * stone field walls nothing off. Nothing may stand in one and
   * nothing walks through one
   */
  getRockCells(): Set<number> {
    this.rockCells ??= this.cellsWhere('wall');
    return this.rockCells;
  }

  private faceCells: Set<number> | null = null;

  /**
   * The chunk's cliff edges, seamed or not. The cliff art takes the
   * whole tile and the laid-back board tilts it between two levels, so
   * nothing is placed on one
   */
  getFaceCells(): Set<number> {
    if (this.faceCells == null) {
      const cells = new Set<number>();

      for (let cell = 0; cell < CELL_COUNT; cell++) {
        const x = worldCell(this.x, cell % CHUNK_CELLS);
        const y = worldCell(this.y, Math.floor(cell / CHUNK_CELLS));

        if (isFace(this.world, x, y)) {
          cells.add(cell);
        }
      }
      this.faceCells = cells;
    }
    return this.faceCells;
  }

  private shallowCells: Set<number> | null = null;

  /**
   * The water drawn with the lighter shelf tiles: the ring at the
   * foot of every outcrop, and the water the rock is about to come
   * through. Purely a look, and only in the seas and the wetlands
   */
  getShallowCells(): Set<number> {
    if (this.shallowCells == null) {
      const cells = new Set<number>();

      for (const cell of this.getWaterCells()) {
        if (
          isShelfAt(
            this.world,
            worldCell(this.x, cell % CHUNK_CELLS),
            worldCell(this.y, Math.floor(cell / CHUNK_CELLS)),
          )
        ) {
          cells.add(cell);
        }
      }
      this.shallowCells = cells;
    }
    return this.shallowCells;
  }

  /**
   * Whether a fixture may stand on this cell: anything but rock, and
   * nothing with rock in reach, so nothing is ever placed against a
   * wall.
   *
   * The ring is read out of the world rather than out of the chunk. A
   * cell on the chunk's own edge has half its neighbours in the chunk
   * next door, and one placed against a ridge that begins over there
   * is walled in just the same
   */
  /** Whether this cell has been built on: a town lays out its own */
  isTownCell(cell: number): boolean {
    return isTownAt(
      this.world,
      worldCell(this.x, cell % CHUNK_CELLS),
      worldCell(this.y, Math.floor(cell / CHUNK_CELLS)),
    );
  }

  private readonly clear: (boolean | undefined)[] = new Array<boolean | undefined>(CELL_COUNT);

  private isClear(cell: number): boolean {
    const known = this.clear[cell];

    if (known != null) {
      return known;
    }

    const column = cell % CHUNK_CELLS;
    const row = Math.floor(cell / CHUNK_CELLS);
    const x = worldCell(this.x, column);
    const y = worldCell(this.y, row);
    let clear = this.getCellRole(cell) !== 'wall';

    for (let dy = -1; clear && dy <= 1; dy++) {
      for (let dx = -1; clear && dx <= 1; dx++) {
        if (dx === 0 && dy === 0) {
          continue;
        }

        const near = column + dx;
        const down = row + dy;
        // The chunk's own cells are kept as they are read; only the
        // ring that falls in the chunk next door costs a fresh look
        const role =
          near >= 0 && down >= 0 && near < CHUNK_CELLS && down < CHUNK_CELLS
            ? this.getCellRole(down * CHUNK_CELLS + near)
            : roleAt(this.world, x + dx, y + dy);

        clear = role !== 'wall';
      }
    }
    this.clear[cell] = clear;
    return clear;
  }

  /** Whether a route between towns runs over this cell */
  private isRouteCell(cell: number): boolean {
    return isRouteAt(
      this.world,
      worldCell(this.x, cell % CHUNK_CELLS),
      worldCell(this.y, Math.floor(cell / CHUNK_CELLS)),
    );
  }

  /** Whether a way through a cliff touches this cell, so scenery there would block the way up */
  private isBesideSeam(cell: number): boolean {
    const x = worldCell(this.x, cell % CHUNK_CELLS);
    const y = worldCell(this.y, Math.floor(cell / CHUNK_CELLS));

    for (const [dx, dy] of SURROUNDING) {
      if (isFace(this.world, x + dx, y + dy) && isSeam(this.world, x + dx, y + dy)) {
        return true;
      }
    }
    return false;
  }

  /** The first cell in the order that scenery may still grow on */
  private firstDecorationCell(
    order: number[],
    taken: Set<number>,
    landmarks: Set<number>,
    sea: boolean,
  ): number | undefined {
    for (const candidate of order) {
      if (
        !taken.has(candidate) &&
        !landmarks.has(candidate) &&
        (sea || this.getCellRole(candidate) === 'ground') &&
        !this.getFaceCells().has(candidate) &&
        this.isClear(candidate) &&
        // Nothing grows in the street: a town is swept, and its
        // scenery is the buildings on it
        !this.isTownCell(candidate) &&
        !this.isBesideSeam(candidate) &&
        // nor on a route, which is walked like a street
        !this.isRouteCell(candidate)
      ) {
        return candidate;
      }
    }
    return undefined;
  }

  private decorationCells: Map<number, Decoration> | null = null;

  /**
   * The chunk's 8-12 pieces of scenery, each on its own cell, keyed by
   * row-major cell index.
   *
   * Placed **after** the landmarks: scenery is dressing, and the
   * landmarks carry the gameplay promise, so they take their cells
   * first and the scenery fills what is left
   */
  getDecorationCells(): Map<number, Decoration> {
    if (this.decorationCells == null) {
      // Nothing grows in the dark. The scenery is the country's own,
      // and underground there is no country: a cave has the biome
      // overhead so that its spawns and its lairs know where they are,
      // not so that it can sprout that biome's trees
      const kinds = this.world.depth === Depth.Cave ? [] : getBiomeDecorations(this.biome);
      const cells = new Map<number, Decoration>();

      if (kinds.length > 0) {
        const draws = this.world.draws(`${this.seed}decorations`);
        const count =
          MIN_DECORATIONS +
          Math.floor(draws.random('count') * (MAX_DECORATIONS - MIN_DECORATIONS + 1));
        // Nothing grows out of a pool, a rock's reach, or a
        // landmark's approach. The rolled ones only: the dungeon gates
        // are placed after the scenery and fit round it
        const landmarks = this.getRolledArea();
        const taken = new Set<number>();
        const order = shuffled(sourceOf(draws, 'order'), centeredCells(PLACEMENT_AREA));

        // Out at sea the scenery stands in the water, and an island grows
        // its own rather than coral on the sand
        const sea = isOpenSea(this.biome);

        for (let i = 0; i < count; i++) {
          // The draws land in pair order: the kind, then its cell
          const roll = draws.random('kind');
          // On land scenery keeps to dry ground, so a chunk under a lake
          // simply has less of it
          const cell = this.firstDecorationCell(order, taken, landmarks, sea);

          if (cell == null) {
            break;
          }
          const grows =
            sea && this.getCellRole(cell) === 'ground' ? getIslandDecorations(this.biome) : kinds;

          cells.set(cell, grows[Math.floor(roll * grows.length)]);
          taken.add(cell);
          for (const neighbor of neighborCells(cell)) {
            taken.add(neighbor);
          }
        }
      }
      this.decorationCells = cells;
    }
    return this.decorationCells;
  }

  private decorationArea: Set<number> | null = null;

  /**
   * Every cell scenery occupies or keeps clear
   */
  getDecorationArea(): Set<number> {
    this.decorationArea ??= spread(this.getDecorationCells().keys());
    return this.decorationArea;
  }

  private landmarkCells: Map<number, Landmark> | null = null;

  /**
   * The chunk's landmarks, each on its own cell, keyed by row-major cell
   * index: the ones the chunk lays and rolls, then the dungeon gates.
   *
   * The gates come last, after the scenery as well, and only where a
   * dungeon kind has registered where its gates go
   * (`src/overworld/dungeon/entrances.ts`). They take their own draws
   * and fit round everything already here, so nothing rolled moves, and
   * a world with no gate plan is the rolled landmarks alone
   */
  getLandmarkCells(): Map<number, Landmark> {
    if (this.landmarkCells == null) {
      const rolled = this.getRolledLandmarkCells();
      const gates = placeDungeonGates(this, {
        landmarks: rolled,
        isFree: (cell) => this.isGateFree(cell),
        isStoodOn: (cell) => rolled.has(cell) || this.getDecorationCells().has(cell),
      });

      if (gates.size === 0) {
        this.landmarkCells = rolled;
      } else {
        const cells = new Map(rolled);

        for (const cell of gates.keys()) {
          cells.set(cell, Landmark.DungeonGate);
        }
        this.landmarkCells = cells;
      }
    }
    return this.landmarkCells;
  }

  /**
   * Whether a dungeon gate may stand on this cell: dry ground clear of
   * rock, off every rolled landmark's approach and the scenery's, and off
   * a cliff, the lava, a town, a route and a way up a cliff
   */
  private isGateFree(cell: number): boolean {
    return (
      !this.getRolledArea().has(cell) &&
      !this.getDecorationArea().has(cell) &&
      this.getCellRole(cell) === 'ground' &&
      this.isClear(cell) &&
      !this.getFaceCells().has(cell) &&
      !this.getLavaCells().has(cell) &&
      !this.isTownCell(cell) &&
      !this.isRouteCell(cell) &&
      !this.isBesideSeam(cell)
    );
  }

  private rolledCells: Map<number, Landmark> | null = null;

  /**
   * The chunk's 5-8 landmarks (duplicates allowed, the singletons
   * aside), each on its own cell, keyed by row-major cell index.
   * Rolled from the chunk seed alone — no clock or snapshot involved
   * — so the same chunk yields the same landmarks on the same cells
   * forever.
   *
   * Placed first of the fixtures — the landmarks carry the gameplay
   * promise, so the scenery fits around them. Every landmark keeps
   * the ring of cells around it clear: no two of them touch, and
   * nothing else is placed there either. Only a genuinely full board
   * takes fewer than the roll asked
   */
  private getRolledLandmarkCells(): Map<number, Landmark> {
    if (this.rolledCells == null) {
      const draws = this.world.draws(`${this.seed}landmarks`);
      const count =
        MIN_LANDMARKS + Math.floor(draws.random('count') * (MAX_LANDMARKS - MIN_LANDMARKS + 1));
      // Nothing stands in a rock's reach, and each biome rolls from a
      // pool without the landmarks that cannot be there
      const base = biomeLandmarks(this.biome, this.world.depth);
      const order = shuffled(sourceOf(draws, 'order'), centeredCells(PLACEMENT_AREA));
      const cells = new Map<number, Landmark>();
      const taken = new Set<number>();
      const rolled = new Set<Landmark>();
      // Whatever of the town falls in this chunk, laid before anything
      // is rolled: a town is planned and the country around it is not,
      // so the country fits round the town rather than the other way
      const town = townOverChunk(this.world, this.x, this.y);
      // The region's portal, wherever it fell: the middle of the plaza
      // in a town, and out in the country where the region has none
      const gate = portalCellIn(this.world, this.x, this.y);
      // And the way between the layers, which is cut into the ground
      // rather than rolled onto it, so it goes down before anything
      // else is placed
      const mouth = caveMouthCellIn(this.world, this.x, this.y);

      if (gate != null) {
        cells.set(gate, Landmark.Portal);
        taken.add(gate);
        for (const neighbor of neighborCells(gate)) {
          taken.add(neighbor);
        }
      }
      // After the gate, and only where the gate left room: a region's
      // portal is one to a region and a mouth is one to a chunk, so
      // the rarer of the two keeps the cell
      if (mouth != null && !taken.has(mouth)) {
        cells.set(mouth, Landmark.CaveMouth);
        taken.add(mouth);
        for (const neighbor of neighborCells(mouth)) {
          taken.add(neighbor);
        }
      }
      if (town != null) {
        for (const lot of getTownLots(this.world, town)) {
          const cellX = lot.x - worldCell(this.x, 0);
          const cellY = lot.y - worldCell(this.y, 0);

          if (cellX < 0 || cellY < 0 || cellX >= CHUNK_CELLS || cellY >= CHUNK_CELLS) {
            continue;
          }

          const cell = cellY * CHUNK_CELLS + cellX;

          cells.set(cell, lot.landmark);
          taken.add(cell);
          for (const neighbor of neighborCells(cell)) {
            taken.add(neighbor);
          }
        }
      }

      for (let i = 0; i < count; i++) {
        // The draws land in pair order: the landmark, then its cell.
        // A singleton already rolled leaves the pool for the rest of
        // the chunk: a second portal, gym or champion is never rolled
        const pool: Landmark[] = [];
        let total = 0;

        for (const kind of base) {
          if (!(SINGLETON_LANDMARKS.has(kind) && rolled.has(kind))) {
            pool.push(kind);
            total += LANDMARK_WEIGHTS[kind];
          }
        }

        // Weighted rather than flat: a raid is worth travelling for
        // and a bush is what a walk turns up, and a flat roll made
        // them equally common
        let target = draws.random('kind') * total;
        let landmark = pool[pool.length - 1];
        // Where in its own band the roll fell, which is what a carved
        // landmark takes its share of. No new draw, so nothing moves
        let within = 1;

        for (const kind of pool) {
          target -= LANDMARK_WEIGHTS[kind];

          if (target < 0) {
            landmark = kind;
            within = 1 + target / LANDMARK_WEIGHTS[kind];
            break;
          }
        }
        // Everything that is a landmark now needs ground under it. The
        // one that did not was the phenomenon, which is no longer one:
        // something happening is rolled over the chunk by the hour
        // Nothing of the country is rolled onto a town's own ground:
        // what stands in a town is the town's to say. Nor onto a route,
        // which is walked like a street and would be blocked by one
        const free = (candidate: number): boolean =>
          !taken.has(candidate) &&
          this.isClear(candidate) &&
          !this.getFaceCells().has(candidate) &&
          !this.getLavaCells().has(candidate) &&
          !this.isTownCell(candidate) &&
          !this.isRouteCell(candidate);
        // Dry ground first and the water only where there is none: a
        // landmark stands beside the pool rather than in it, and a
        // chunk one lake covers is stood on all the same rather than
        // left with nothing on it. Only what can be afloat takes that
        // fallback, so a flooded field puts nobody on its lake. A lair
        // takes either alike, since a lake's lair is on the lake
        const anywhere = LAIR_LANDMARKS.has(landmark);
        let cell: number | undefined;
        let wet: number | undefined;

        for (const candidate of order) {
          if (!free(candidate)) {
            continue;
          }
          if (this.getCellRole(candidate) === 'ground') {
            cell = candidate;
            break;
          }
          if (landmarkFloats(landmark, this.getCellBiomes()[candidate])) {
            if (anywhere) {
              cell = candidate;
              break;
            }
            wet ??= candidate;
          }
        }
        cell ??= wet;
        // Nowhere this one may stand. The roll is spent rather than
        // the chunk given up on, since the next kind may still fit
        if (cell == null) {
          continue;
        }

        // Chosen after the cell, so the cell is the one the rolled kind
        // would have taken. Dry ground only, and one of each to a chunk
        const carved = carvedFrom(landmark, within, this.world.depth);

        if (carved != null && !rolled.has(carved) && this.getCellRole(cell) === 'ground') {
          landmark = carved;
        }
        cells.set(cell, landmark);
        rolled.add(landmark);

        // Its own approach is now spoken for, so the next landmark
        // goes somewhere with room of its own
        taken.add(cell);
        for (const neighbor of neighborCells(cell)) {
          taken.add(neighbor);
        }
      }
      this.rolledCells = cells;
    }
    return this.rolledCells;
  }

  private rolledArea: Set<number> | null = null;

  /** Every cell a rolled or laid landmark occupies or keeps clear, which the scenery fits round */
  private getRolledArea(): Set<number> {
    this.rolledArea ??= spread(this.getRolledLandmarkCells().keys());
    return this.rolledArea;
  }

  private landmarkArea: Set<number> | null = null;

  /**
   * Every cell a landmark occupies or keeps clear: the landmarks
   * themselves plus the ring around each. Nothing else in the chunk
   * may stand here — it is what a player walks through to reach one
   */
  getLandmarkArea(): Set<number> {
    if (this.landmarkArea == null) {
      const cells = this.getLandmarkCells();

      // With no gates the map is the rolled one, whose area is already kept
      this.landmarkArea =
        cells === this.getRolledLandmarkCells() ? this.getRolledArea() : spread(cells.keys());
    }
    return this.landmarkArea;
  }

  /**
   * The scenery standing on a given cell, if any
   */
  getDecorationAt(cellX: number, cellY: number): Decoration | null {
    return this.getDecorationCells().get(cellY * CHUNK_CELLS + cellX) ?? null;
  }

  /**
   * The chunk's landmarks in roll order
   */
  getLandmarks(): Landmark[] {
    return [...this.getLandmarkCells().values()];
  }

  /**
   * The landmark occupying the given cell, if any
   */
  getLandmarkAt(cellX: number, cellY: number): Landmark | null {
    return this.getLandmarkCells().get(cellY * CHUNK_CELLS + cellX) ?? null;
  }
}
