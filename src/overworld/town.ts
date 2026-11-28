import type Biome from '../data/ids/biome';
import type { SettledBiome } from '../data/ids/biome';
import { isOpenSea, isSettledBiome } from '../data/ids/biome';
import nameTown from '../data/overworld/town-names';
import { isRock, isWaterAt } from './fields';
import Landmark from '../data/overworld/landmark';
import { CHUNK_CELLS, ORTHOGONAL, SQUARES } from './grid';
import type World from './world';
import { Depth } from './depth';

/**
 * The towns: the one place in the world that is laid out rather than
 * rolled.
 *
 * Everything else a player walks up to is scattered over the country
 * by the chunk it fell in, which made a chunk a shopping list and a
 * walk between two of them pointless. The services live in towns now,
 * and the country between them holds what you actually go out for:
 * things to forage, things to fight and lairs.
 *
 * Sited by region rather than searched for. The world is divided into
 * squares of chunks and each one hashes a single candidate spot, kept
 * well inside its own square, so a town never crosses a region
 * boundary and any cell need only ask about the one region it is in.
 */

/**
 * How many chunks to a region, which is how far apart towns stand:
 * about a minute's walk, so there is country between them worth
 * crossing and never so much that a player is lost in it
 */
export const TOWN_REGION = 8;

/** How wide a town is, from its middle out, in cells */
export const TOWN_RADIUS = 14;

/** How wide a region is, in cells */
const REGION_CELLS = TOWN_REGION * CHUNK_CELLS;

/**
 * How far from a region's edge a town's middle may be sited. Wide
 * enough that the footprint stays inside the region, so the region a
 * cell falls in is the only one that can hold the town covering it
 */
const SITE_INSET = REGION_CELLS / 4;

/**
 * How far the plaza reaches out of the middle, as a square. Nothing is
 * built on it but the portal at its centre, which is what a plaza is:
 * where a town is arrived in
 */
const PLAZA_RADIUS = 2;

/** How many lots a town holds */
const MIN_LOTS = 9;
const MAX_LOTS = 14;

/**
 * How many spots in a region are tried before it is left without a
 * town. A region is a hundred and twenty-eight cells across and much
 * of the world is ocean, so one hashed candidate landing in the sea
 * left whole stretches of good land unsettled
 */
const SITE_TRIES = 4;

/**
 * How much of the footprint may be water before the site is refused.
 * Some is fine, and a town with a lake at the end of the street is
 * better than one that could only ever be sited on a plain
 */
const WET_LIMIT = 4;
const WET_SAMPLES = 12;

/**
 * The landmarks a town holds. Services and the people who run them:
 * everything somebody stands behind a counter for, the region's title
 * fights, and the portals, which makes a town somewhere you travel
 * from as well as to
 */
export const TOWN_LANDMARKS: Landmark[] = [
  Landmark.PokemonCenter,
  Landmark.Market,
  Landmark.AuctionBoard,
  Landmark.GymSeat,
  Landmark.GymLeader,
  Landmark.EliteFour,
  Landmark.WanderingNpc,
  Landmark.Portal,
];

/**
 * Landmarks no town or open country lays any more. The ids stay, so
 * stored rows that name them stay readable: the Champion's lot left the
 * towns when the League tower took its fight
 */
export const RETIRED_LANDMARKS: Landmark[] = [Landmark.Champion];

/**
 * What a town may hold, and how often it does.
 *
 * A town is the whole ladder: it patches a party up, it holds a seat
 * and a board to trade at, and it stands somebody from every rung
 * between a badge and a crown. Only the second gym is a chance, and
 * it is what makes one town worth walking to over another, since a
 * town with two gyms is two badges in one walk. Whatever lots are
 * left over are stalls and people passing through
 */
const SECOND_GYM_CHANCE = 0.35;

const CHARTER: [kind: Landmark | null, chance: number][] = [
  // Certain, and chartered first so a town with barely any room still
  // has one: being patched up is the service the rest of the game
  // assumes, and a town without it is a town a player has to leave
  [Landmark.PokemonCenter, 1],
  [Landmark.GymSeat, 1],
  [Landmark.AuctionBoard, 1],
  // The ladder, whole, in every town: a badge run is a walk between
  // towns rather than a search for the one town with a leader in it.
  // The `EliteFour` lot is the League gate and the Champion is the top
  // of that tower, so the Champion's lot is retired. Its entry stays as
  // null: its draw is still taken and its lot goes to the trades
  [Landmark.GymLeader, 1],
  [Landmark.EliteFour, 1],
  [null, 1],
  // And the one thing a town may have that its neighbour does not.
  // Chartered last, so it is the first lot a cramped site loses
  [Landmark.GymLeader, SECOND_GYM_CHANCE],
];

/** And what fills whatever lots the charter left over */
const TRADES: Landmark[] = [Landmark.Market, Landmark.WanderingNpc];

/** One thing standing in a town, at the world cell it stands on */
export interface Lot {
  x: number;
  y: number;
  landmark: Landmark;
}

export interface Town {
  /** The world cell its middle sits on */
  x: number;
  y: number;
  /** The region it was sited in, which is the key everything holds it by */
  regionX: number;
  regionY: number;
  /** The country it stands on, which is where its name comes from */
  biome: SettledBiome;
  seed: string;
}

/** Which region a world cell falls in */
function regionOf(cell: number): number {
  return Math.floor(cell / REGION_CELLS);
}

/**
 * Whether a site has enough dry, flat ground under it to build on.
 * Sampled rather than swept: a dozen points across the footprint says
 * as much as nine hundred, and this is asked of every region a player
 * walks through
 */
function isBuildable(world: World, x: number, y: number, overWater: boolean): boolean {
  const biome = world.getCellBiome(x, y);

  // Nothing is built at sea, and nothing is built on the one cell the
  // whole town is measured from being water or rock
  if (
    isOpenSea(biome) ||
    isUnbuildableWater(world, x, y, biome, overWater) ||
    isRock(world, x, y, biome)
  ) {
    return false;
  }

  let wet = 0;

  for (let step = 0; step < WET_SAMPLES; step++) {
    const angle = (step / WET_SAMPLES) * Math.PI * 2;
    const px = Math.round(x + Math.cos(angle) * TOWN_RADIUS * 0.7);
    const py = Math.round(y + Math.sin(angle) * TOWN_RADIUS * 0.7);
    const around = world.getCellBiome(px, py);

    if (isUnbuildableWater(world, px, py, around, overWater) || isRock(world, px, py, around)) {
      wet += 1;
    }
  }
  return wet <= WET_LIMIT;
}

/**
 * Water a town cannot be built over. A town drains every lake and
 * wetland it covers, as a route does, so built over water only the sea
 * is left
 */
function isUnbuildableWater(
  world: World,
  x: number,
  y: number,
  biome: Biome,
  overWater: boolean,
): boolean {
  if (overWater && !isOpenSea(biome)) {
    return false;
  }
  return isWaterAt(world, x, y, biome);
}

/**
 * What each world has worked out about its regions. Held against the
 * world rather than in the module so that two worlds in one page — a
 * demo beside the game — do not answer each other's questions
 */
const sited = new WeakMap<World, Map<number, Town | null>>();
const laid = new WeakMap<World, Map<number, Lot[]>>();
const paved = new WeakMap<World, Map<number, Set<number>>>();

/**
 * A region as one number. Every cell of the world asks this on its
 * way to being read, so it is arithmetic rather than a string: a key
 * built with a template is an allocation per cell, and the ground is
 * read a couple of thousand cells at a time
 */
const REGION_SPAN = 4096;

function regionKey(regionX: number, regionY: number): number {
  return (regionX + REGION_SPAN) * REGION_SPAN * 2 + (regionY + REGION_SPAN);
}

/** The town of one region, or null where the ground refused one */
export function townOfRegion(world: World, regionX: number, regionY: number): Town | null {
  return townIn(world, regionX, regionY);
}

/** Which region a world cell falls in, for anything walking them */
export function regionOfCell(cell: number): number {
  return regionOf(cell);
}

/** How many regions out a search for the nearest town looks, on each side */
export const NEAREST_TOWN_REACH = 8;

/**
 * The town whose middle is closest to a world cell, or null when none
 * stands within reach. Searched ring by ring, and stopped once a ring
 * is too far out to hold anything closer than the best found
 */
export function nearestTown(world: World, x: number, y: number): Town | null {
  const surface = world.at(Depth.Surface);
  const originX = regionOf(x);
  const originY = regionOf(y);
  let best: Town | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let ring = 0; ring <= NEAREST_TOWN_REACH; ring++) {
    // Anything in this ring is at least this far off
    if ((ring - 1) * REGION_CELLS > bestDistance) {
      break;
    }
    for (let regionY = originY - ring; regionY <= originY + ring; regionY++) {
      for (let regionX = originX - ring; regionX <= originX + ring; regionX++) {
        const onRing = Math.abs(regionX - originX) === ring || Math.abs(regionY - originY) === ring;
        const town = onRing ? townIn(surface, regionX, regionY) : null;

        if (town == null) {
          continue;
        }

        const distance = Math.hypot(town.x - x, town.y - y);

        if (distance < bestDistance) {
          best = town;
          bestDistance = distance;
        }
      }
    }
  }
  return best;
}

function townIn(world: World, regionX: number, regionY: number): Town | null {
  // Nobody has built anything underground. A cave has no towns, so it
  // has no lots, no streets and no portal in a plaza either
  if (world.depth !== Depth.Surface) {
    return null;
  }

  const known = sited.get(world) ?? new Map<number, Town | null>();
  const key = regionKey(regionX, regionY);

  sited.set(world, known);
  if (known.has(key)) {
    return known.get(key) ?? null;
  }

  const seed = `${world.seed}town(${regionX}, ${regionY})`;
  const draws = world.draws(seed);
  const spread = REGION_CELLS - SITE_INSET * 2;
  let dry: Town | null = null;
  let wet: Town | null = null;

  // Every draw is taken whether or not it is used, so the ground
  // deciding a site is unbuildable does not shift the ones after it
  for (let tried = 0; tried < SITE_TRIES; tried++) {
    const x = regionX * REGION_CELLS + SITE_INSET + Math.floor(draws.random('x') * spread);
    const y = regionY * REGION_CELLS + SITE_INSET + Math.floor(draws.random('y') * spread);

    const biome = world.getCellBiome(x, y);

    // A town is named after its own country, so the country has to be
    // one a town can stand on. `isBuildable` refuses the open seas
    // anyway; this is the same refusal said in the type
    if (!isSettledBiome(biome)) {
      continue;
    }
    if (dry == null && isBuildable(world, x, y, false)) {
      dry = { x, y, regionX, regionY, biome, seed };
    }
    if (wet == null && world.sitesTownsOnWater && isBuildable(world, x, y, true)) {
      wet = { x, y, regionX, regionY, biome, seed };
    }
  }

  // A dry site wins wherever there is one, so a town that stood before
  // water was allowed stands where it did
  const town = dry ?? wet;

  known.set(key, town);
  return town;
}

/**
 * The town covering a world cell, if one does. A footprint never
 * leaves its own region, so this is one region's question
 */
export function townAt(world: World, x: number, y: number): Town | null {
  const town = townIn(world, regionOf(x), regionOf(y));

  if (town == null) {
    return null;
  }
  // The first generation's towns keep the round edge they were built with
  const inside = world.flattensTowns
    ? withinSquared(town, x, y, TOWN_RADIUS)
    : Math.hypot(x - town.x, y - town.y) <= TOWN_RADIUS;

  return inside ? town : null;
}

/**
 * Where the region's portal stands, as a world cell, or null where the
 * region has no town.
 *
 * A portal stands dead centre of a town's plaza, where every one of
 * its streets begins, and nowhere else: a gate out in the country is
 * somewhere to leave from that nobody can name, arrive at or talk
 * about, which is the whole of what the network is for
 */
export function portalSpot(
  world: World,
  regionX: number,
  regionY: number,
): [x: number, y: number] | null {
  const town = townIn(world, regionX, regionY);

  return town == null ? null : [town.x, town.y];
}

/**
 * Which cell of a chunk the region's portal stands on, or null when it
 * stands somewhere else. Asked without rolling anything the chunk
 * holds, since the portal network is walked a great many chunks at a
 * time and a landmark roll is not free
 */
export function portalCellIn(world: World, chunkX: number, chunkY: number): number | null {
  // The network is the surface's. A portal in a cave would be a way
  // out that skipped the walk back to a mouth
  if (world.depth !== Depth.Surface) {
    return null;
  }

  const spot = portalSpot(world, regionOf(chunkX * CHUNK_CELLS), regionOf(chunkY * CHUNK_CELLS));

  if (spot == null) {
    return null;
  }

  const [x, y] = spot;
  const cellX = x - chunkX * CHUNK_CELLS;
  const cellY = y - chunkY * CHUNK_CELLS;

  return cellX < 0 || cellY < 0 || cellX >= CHUNK_CELLS || cellY >= CHUNK_CELLS
    ? null
    : cellY * CHUNK_CELLS + cellX;
}

/**
 * What a town is called.
 *
 * Worked out from where it stands, so every client answers the same
 * thing without asking anybody and a town has a name before anyone has
 * been to it. Two towns can never share one: see
 * [`town-names.ts`](../data/overworld/town-names.ts), where the
 * county is what makes that true
 */
export function townName(town: Town): string {
  return nameTown(town.regionX, town.regionY, town.biome);
}

/**
 * How far past its footprint a town's ground is levelled. Two cells
 * clears every neighbour of every town cell, diagonals included, so
 * the cliff where the slope resumes is outside the town
 */
const PLATEAU_APRON = 2;

/** How far out a town's levelled ground can reach, in cells */
const PLATEAU_REACH = TOWN_RADIUS + PLATEAU_APRON;

/**
 * Whether a cell is inside a circle round a town, counting only cells
 * in a 2x2 block wholly inside it. A plain circle leaves a lone cell
 * at each of its four points, and neither the ground nor a cliff has a
 * one-tile piece to draw it with
 */
function withinSquared(town: Town, x: number, y: number, reach: number): boolean {
  const inside = (cx: number, cy: number): boolean => Math.hypot(cx - town.x, cy - town.y) <= reach;

  if (!inside(x, y)) {
    return false;
  }
  // Two cells in from the rim, every block round the cell is inside
  if (Math.hypot(x - town.x, y - town.y) <= reach - 2) {
    return true;
  }
  for (const [ox, oy] of SQUARES) {
    if (
      inside(x + ox, y + oy) &&
      inside(x + ox + 1, y + oy) &&
      inside(x + ox, y + oy + 1) &&
      inside(x + ox + 1, y + oy + 1)
    ) {
      return true;
    }
  }
  return false;
}

/** The town whose levelled ground covers a world cell, if one does */
export function plateauAt(world: World, x: number, y: number): Town | null {
  const town = townIn(world, regionOf(x), regionOf(y));

  return town != null && withinSquared(town, x, y, PLATEAU_REACH) ? town : null;
}

/**
 * How far past its levelled ground a town eases the slope, in steps of
 * one cell and one level each. It covers the tallest wall a town was
 * measured to need with room over, and stays inside the town's region
 */
const SKIRT_REACH = 16;

/** How far a skirt reaches past its own region's edge, since a town stands `SITE_INSET` inside it */
const SKIRT_SPILL = Math.max(0, PLATEAU_REACH + SKIRT_REACH - SITE_INSET);

/**
 * How many king's moves a cell is from the circle round a town: the
 * fewest steps, diagonals counting as one, that reach it. Rings counted
 * this way are one cell wide all round, so a level a ring never leaves
 * a neighbour two levels off, diagonally or not
 */
function stepsFrom(town: Town, x: number, y: number, reach: number): number {
  const across = Math.abs(x - town.x);
  const down = Math.abs(y - town.y);
  // Where the square of that many steps round the cell first touches
  // the circle: on its corner while both offsets are still outside it
  const room = 2 * reach * reach - (across - down) ** 2;

  if (room >= 0) {
    const steps = (across + down - Math.sqrt(room)) / 2;

    if (steps <= Math.min(across, down)) {
      return Math.max(0, steps);
    }
  }
  return Math.max(0, Math.max(across, down) - reach);
}

/** One town's say over a cell: its level, and how far the ground there may stand from it */
export interface Skirt {
  town: Town;
  give: number;
}

/** Reused between calls, since this is asked for every cell the terraces read */
const SKIRTS: Skirt[] = [];

/**
 * Every town whose ground reaches a cell, with how far the ground may
 * stand from its level there: zero on its levelled ground and one more
 * each step out, so a town meets the slope in a staircase of single
 * cliffs with no ledge between them to put anything on. The list is
 * reused, so read it before asking again
 */
export function townSkirts(world: World, x: number, y: number): readonly Skirt[] {
  SKIRTS.length = 0;

  const regionX = regionOf(x);
  const regionY = regionOf(y);
  const alongX = x - regionX * REGION_CELLS;
  const alongY = y - regionY * REGION_CELLS;
  // A neighbour's town can only reach a cell near the side they share
  const fromX = alongX < SKIRT_SPILL ? -1 : 0;
  const toX = alongX >= REGION_CELLS - SKIRT_SPILL ? 1 : 0;
  const fromY = alongY < SKIRT_SPILL ? -1 : 0;
  const toY = alongY >= REGION_CELLS - SKIRT_SPILL ? 1 : 0;

  for (let dy = fromY; dy <= toY; dy++) {
    for (let dx = fromX; dx <= toX; dx++) {
      const town = townIn(world, regionX + dx, regionY + dy);

      if (town == null) {
        continue;
      }
      const steps = stepsFrom(town, x, y, PLATEAU_REACH);

      if (steps > SKIRT_REACH) {
        continue;
      }
      SKIRTS.push({
        town,
        give: withinSquared(town, x, y, PLATEAU_REACH) ? 0 : Math.max(1, Math.ceil(steps)),
      });
    }
  }
  return SKIRTS;
}

/** Whether a world cell is inside a town */
export function isTownAt(world: World, x: number, y: number): boolean {
  return townAt(world, x, y) != null;
}

/** The town a chunk stands in, if the chunk touches one */
export function townOverChunk(world: World, chunkX: number, chunkY: number): Town | null {
  const town = townIn(world, regionOf(chunkX * CHUNK_CELLS), regionOf(chunkY * CHUNK_CELLS));

  if (town == null) {
    return null;
  }

  // The corner of the chunk nearest the town's middle: if that is
  // outside the footprint then no cell of the chunk is inside it
  const nearest = (middle: number, from: number): number =>
    Math.min(Math.max(middle, from), from + CHUNK_CELLS - 1);
  const cellX = nearest(town.x, chunkX * CHUNK_CELLS);
  const cellY = nearest(town.y, chunkY * CHUNK_CELLS);

  return Math.hypot(cellX - town.x, cellY - town.y) <= TOWN_RADIUS ? town : null;
}

/** The cells a lot keeps clear around itself, in world cells */
function ringOf(x: number, y: number): string[] {
  const cells: string[] = [];

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      cells.push(`${x + dx},${y + dy}`);
    }
  }
  return cells;
}

/**
 * Where a town's lots stand, as world cells.
 *
 * Laid out from the town's own seed the way a chunk lays out its
 * landmarks: an order over the buildable ground, and each lot keeping
 * the ring around it clear so there is always somewhere to stand
 * beside whatever a player walked over to. The middle is left as a
 * plaza, since arriving in a town on top of the gym is not arriving
 */
export function getTownLots(world: World, town: Town): Lot[] {
  const held = laid.get(world) ?? new Map<number, Lot[]>();
  const key = regionKey(regionOf(town.x), regionOf(town.y));

  laid.set(world, held);

  const known = held.get(key);

  if (known != null) {
    return known;
  }

  const draws = world.draws(`${town.seed}lots`);
  const open: [number, number][] = [];

  for (let dy = -TOWN_RADIUS; dy <= TOWN_RADIUS; dy++) {
    for (let dx = -TOWN_RADIUS; dx <= TOWN_RADIUS; dx++) {
      // Off the rim, and off the whole of the paved plaza rather than
      // a circle inside it: a stall on a paved corner would be a stall
      // in the middle of the square
      if (
        Math.hypot(dx, dy) > TOWN_RADIUS - 1 ||
        Math.max(Math.abs(dx), Math.abs(dy)) <= PLAZA_RADIUS
      ) {
        continue;
      }

      const x = town.x + dx;
      const y = town.y + dy;

      // A town levels everything it stands on but the sea, so a lot
      // on the water is a stall nobody could reach
      if (isOpenSea(world.getCellBiome(x, y))) {
        continue;
      }
      open.push([x, y]);
    }
  }
  for (let at = open.length - 1; at > 0; at -= 1) {
    const pick = Math.floor(draws.random('order') * (at + 1));

    [open[at], open[pick]] = [open[pick], open[at]];
  }

  const count = MIN_LOTS + Math.floor(draws.random('count') * (MAX_LOTS - MIN_LOTS + 1));
  // What this town is: its charter first, so a town short of room
  // keeps what makes it worth walking to and loses a stall. The portal
  // is no lot of theirs, it stands on the plaza
  // A retired slot keeps its place in the charter, so every lot after
  // it is laid where it was
  const chartered: (Landmark | null)[] = [];

  for (const [kind, chance] of CHARTER) {
    if (draws.random('charter') < chance) {
      chartered.push(kind);
    }
  }

  const wanted: (Landmark | null)[] = chartered.slice(0, count);

  for (let at = chartered.length; at < count; at += 1) {
    wanted.push(TRADES[Math.floor(draws.random('trade') * TRADES.length)]);
  }

  // The retired slots go to the trades last, so the filler trades keep
  // the draws they always had and only the retired lot changes kind
  const filled: Landmark[] = [];

  for (const kind of wanted) {
    filled.push(kind ?? TRADES[Math.floor(draws.random('trade') * TRADES.length)]);
  }

  const lots: Lot[] = [];
  const taken = new Set<string>();

  for (const landmark of filled) {
    let spot: [number, number] | undefined;

    for (const candidate of open) {
      if (!taken.has(`${candidate[0]},${candidate[1]}`)) {
        spot = candidate;
        break;
      }
    }
    if (spot == null) {
      break;
    }
    lots.push({ x: spot[0], y: spot[1], landmark });
    for (const cell of ringOf(spot[0], spot[1])) {
      taken.add(cell);
    }
  }
  held.set(key, lots);
  return lots;
}

/** How wide a town's own square of cells is, roads and all */
const FOOTPRINT = TOWN_RADIUS * 2 + 1;

/** A cell of a town as an offset into its footprint, so roads pack into numbers */
function pavedKey(town: Town, x: number, y: number): number {
  return (y - town.y + TOWN_RADIUS) * FOOTPRINT + (x - town.x + TOWN_RADIUS);
}

/**
 * The streets of a town, as offsets into its footprint.
 *
 * The plaza is paved whole and a street runs out of it to each lot,
 * stopping at the door rather than paving it, so a town is read by
 * following a road rather than by crossing an open field looking for
 * what is on it and nobody is ever standing in one. Streets only run
 * north, south, east or west, turning a square corner where they turn
 * at all, and no street crosses a lot: one that would goes round.
 *
 * They are laid over the ground rather than cut into it, so a road is
 * a thing to walk along and never a thing that decides where a player
 * may walk
 */
export function getTownRoads(world: World, town: Town): Set<number> {
  const held = paved.get(world) ?? new Map<number, Set<number>>();
  const key = regionKey(regionOf(town.x), regionOf(town.y));

  paved.set(world, held);

  const known = held.get(key);

  if (known != null) {
    return known;
  }

  const roads = new Set<number>();
  const lots = getTownLots(world, town);
  const doors = new Set<number>();

  for (const lot of lots) {
    doors.add(pavedKey(town, lot.x, lot.y));
  }

  /**
   * Whether a street may run here: inside the town, off the water for
   * the reason the town stops at the shore, and off every lot. A
   * street that ran under a building would be a street a building
   * stood in the middle of
   */
  const open = (x: number, y: number): boolean =>
    Math.hypot(x - town.x, y - town.y) <= TOWN_RADIUS &&
    !isOpenSea(world.getCellBiome(x, y)) &&
    !doors.has(pavedKey(town, x, y));

  const lay = (path: [x: number, y: number][]): void => {
    for (const [x, y] of path) {
      roads.add(pavedKey(town, x, y));
    }
  };

  // A square rather than a disc: the streets meeting it are square,
  // and a round plaza between them reads as a mistake
  for (let dy = -PLAZA_RADIUS; dy <= PLAZA_RADIUS; dy++) {
    for (let dx = -PLAZA_RADIUS; dx <= PLAZA_RADIUS; dx++) {
      if (open(town.x + dx, town.y + dy)) {
        roads.add(pavedKey(town, town.x + dx, town.y + dy));
      }
    }
  }

  /** One straight run of street, ends included, which is the only kind a town has */
  const run = (
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
  ): [x: number, y: number][] => {
    const stepX = Math.sign(toX - fromX);
    const stepY = Math.sign(toY - fromY);
    // Every run is along one axis, so the two distances never add up
    // to anything but the one that moved
    const steps = Math.abs(toX - fromX) + Math.abs(toY - fromY);
    const cells: [number, number][] = [];

    for (let step = 0; step <= steps; step++) {
      cells.push([fromX + stepX * step, fromY + stepY * step]);
    }
    return cells;
  };

  /**
   * The plaza to a lot's door in two straight runs, turning once. The
   * long side first is what makes a town read as avenues out of the
   * plaza with short branches off them, rather than a lane per lot
   * fanning out of the middle
   */
  const elbow = (lot: Lot, alongX: boolean): [x: number, y: number][] => {
    const cornerX = alongX ? lot.x : town.x;
    const cornerY = alongX ? town.y : lot.y;

    return [
      ...run(town.x, town.y, cornerX, cornerY),
      ...run(cornerX, cornerY, lot.x, lot.y),
      // The door itself is never paved: whoever stands at a lot
      // stands at their own place rather than in the road
    ].slice(0, -1);
  };

  /**
   * A way round, for a lot neither elbow can reach: the street from
   * the plaza to its door that crosses the least fresh ground, and the
   * shortest of those. Paving already laid is free to walk, so a way
   * round joins the street it meets and runs along it rather than
   * laying a second lane one cell over
   */
  const around = (lot: Lot): [x: number, y: number][] | null => {
    const start = pavedKey(town, town.x, town.y);
    const fresh = new Map<number, number>([[start, 0]]);
    const walked = new Map<number, number>([[start, 0]]);
    const from = new Map<number, number>();
    // A deque: a step onto paving costs nothing and goes to the front,
    // so the cheapest ways out are always the ones walked next
    const queue: [x: number, y: number][] = [[town.x, town.y]];

    while (queue.length > 0) {
      const step = queue.shift();

      if (step == null) {
        break;
      }

      const [x, y] = step;
      const here = pavedKey(town, x, y);

      for (const [offX, offY] of ORTHOGONAL) {
        const stepX = x + offX;
        const stepY = y + offY;

        if (!open(stepX, stepY)) {
          continue;
        }

        const next = pavedKey(town, stepX, stepY);
        const paving = roads.has(next);
        const price = (fresh.get(here) ?? 0) + (paving ? 0 : 1);
        const steps = (walked.get(here) ?? 0) + 1;
        const cheapest = fresh.get(next);

        if (
          cheapest != null &&
          (cheapest < price || (cheapest === price && (walked.get(next) ?? 0) <= steps))
        ) {
          continue;
        }
        fresh.set(next, price);
        walked.set(next, steps);
        from.set(next, here);
        if (paving) {
          queue.unshift([stepX, stepY]);
        } else {
          queue.push([stepX, stepY]);
        }
      }
    }

    // The door is not walked to, it is arrived beside: the cheapest
    // cell that touches it is where the street ends
    let door: number | null = null;
    let cheapestDoor = Number.POSITIVE_INFINITY;
    let shortestDoor = Number.POSITIVE_INFINITY;

    for (const [offX, offY] of ORTHOGONAL) {
      const beside = pavedKey(town, lot.x + offX, lot.y + offY);
      const price = fresh.get(beside);
      const steps = walked.get(beside);

      if (price == null || steps == null) {
        continue;
      }
      if (price < cheapestDoor || (price === cheapestDoor && steps < shortestDoor)) {
        door = beside;
        cheapestDoor = price;
        shortestDoor = steps;
      }
    }
    if (door == null) {
      return null;
    }

    const path: [number, number][] = [];

    for (let cell = door; ; cell = from.get(cell) ?? start) {
      path.push([
        town.x + ((cell % FOOTPRINT) - TOWN_RADIUS),
        town.y + (Math.floor(cell / FOOTPRINT) - TOWN_RADIUS),
      ]);
      if (cell === start) {
        return path;
      }
    }
  };

  for (const lot of lots) {
    const alongX = Math.abs(lot.x - town.x) >= Math.abs(lot.y - town.y);
    let straight: [x: number, y: number][] | undefined;

    for (const path of [elbow(lot, alongX), elbow(lot, !alongX)]) {
      let clear = true;

      for (const [x, y] of path) {
        if (!open(x, y)) {
          clear = false;
          break;
        }
      }
      if (clear) {
        straight = path;
        break;
      }
    }

    lay(straight ?? around(lot) ?? []);
  }
  held.set(key, roads);
  return roads;
}

/** Whether a street runs through this world cell */
export function isRoadAt(world: World, x: number, y: number): boolean {
  const town = townAt(world, x, y);

  return town != null && getTownRoads(world, town).has(pavedKey(town, x, y));
}

const plotted = new WeakMap<World, Map<number, Set<number>>>();

/**
 * The paved plots of a town, as offsets into its footprint: each lot and
 * the ring it keeps clear, which the street to its door already touches.
 * Only a look, and not a street, so a plot opens no way through a cliff
 */
function getTownPlots(world: World, town: Town): Set<number> {
  const held = plotted.get(world) ?? new Map<number, Set<number>>();
  const key = regionKey(regionOf(town.x), regionOf(town.y));

  plotted.set(world, held);

  const known = held.get(key);

  if (known != null) {
    return known;
  }
  const plots = new Set<number>();

  for (const lot of getTownLots(world, town)) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = lot.x + dx;
        const y = lot.y + dy;

        if (
          Math.hypot(x - town.x, y - town.y) <= TOWN_RADIUS &&
          !isOpenSea(world.getCellBiome(x, y))
        ) {
          plots.add(pavedKey(town, x, y));
        }
      }
    }
  }
  held.set(key, plots);
  return plots;
}

/** Whether a building's paved plot covers this world cell */
export function isPlotAt(world: World, x: number, y: number): boolean {
  const town = townAt(world, x, y);

  return town != null && getTownPlots(world, town).has(pavedKey(town, x, y));
}
