import type Biome from '../../data/ids/biome';
import { isFace, isSeam } from '../terrain/cliff';
import { type GroundRole, isShelfAt, readGround, roleAt } from '../terrain/ground';
import { isRouteAt } from '../route';
import { levelAt } from '../terrain/terrace';
import { Depth } from '../depth';
import { isPlotAt, isRoadAt, isTownAt } from '../town';
import type World from '../world';

/**
 * One window of ground, read for the board that draws it.
 *
 * Apart from `ground.ts` because a seam is a fact about roads and
 * routes, and a route is planned over the ground, which cannot then
 * ask the route about itself
 */

/** A 16-pixel picture laid over a cell's ground, named so a cell's cache tells two apart */
export interface CellMark {
  key: string;
  art: HTMLCanvasElement;
  /** Pixels of the cell's tile this picture cuts clean through, where something stands behind it */
  cut?: HTMLCanvasElement;
}

/** One flat face of a solid standing on a cell: corners as [across, height, down] */
export interface SolidFace {
  points: readonly (readonly [number, number, number])[];
  colour: readonly [number, number, number];
}

/**
 * Geometry standing in a cell, in cells: across from the cell's west edge, down from its
 * north edge, and height above the ground south of the cell. The laid-back boards draw it
 * as real faces, since a tile cannot hold treads that rise
 */
export interface BoardSolid {
  x: number;
  y: number;
  /** How high the ground the faces are measured from stands, in cells */
  base: number;
  faces: readonly SolidFace[];
}

/**
 * The ground a board draws, read once for the window it shows.
 *
 * The window is a square of world cells with an apron round it, and
 * nothing about it is aligned to a chunk: the board follows the
 * player rather than the grid, so its corner is wherever they are
 * standing. Read once because a frame asks every cell what it is
 * several times over, and the fields do not change between frames
 */
export interface BoardGround {
  /** How far past the board the window reaches, in cells */
  margin: number;
  role: (x: number, y: number) => GroundRole;
  biome: (x: number, y: number) => Biome;
  /**
   * The id of a drawn terrain at a cell, where the board draws one in place of
   * the country's ground: a dungeon's own look. Left out, the country is drawn
   */
  terrain?: (x: number, y: number) => number;
  /** Whether the water here is drawn with the lighter shelf tiles */
  shelf: (x: number, y: number) => boolean;
  /**
   * Whether a town's street or a building's plot is paved here. It is drawn over the
   * ground rather than being a kind of ground, so nothing about
   * walking, spawning or building reads it
   */
  road: (x: number, y: number) => boolean;
  /** Whether a route between towns runs through here, drawn as a trail */
  route: (x: number, y: number) => boolean;
  /** Whether a town stands here, whose open ground is drawn worn */
  town: (x: number, y: number) => boolean;
  /**
   * How high the ground stands, in terrace levels. The face between
   * two of them is where a cliff is drawn, so the board wants it per
   * cell rather than as a rule about the world
   */
  level: (x: number, y: number) => number;
  /**
   * Whether a dry way through a step runs here: a road, a route or a
   * natural pass. The board draws one as a ramp between the levels rather
   * than as a wall, so a step a player can climb looks like one
   */
  seam: (x: number, y: number) => boolean;
  /**
   * Whether nothing is drawn here but a cliff and the ground under it.
   * A cave's rock stands a level above its floor and shows its face
   */
  bare?: (x: number, y: number) => boolean;
  /**
   * How low the ground lies at the corner that is the top left of a cell, in levels, where
   * the board's own rule (the lowest of the four cells that meet there) is not it: a
   * dungeon's chasm and ramps. Null leaves the rule to hold
   */
  corner?: (x: number, y: number) => number | null;
  /**
   * A mark laid into the ground of a cell, where the board has one: a
   * dungeon's hole, switch or floor barrier, drawn as part of the floor
   */
  mark?: (x: number, y: number, standing: boolean) => CellMark | null;
  /**
   * Whether a wall cell stands upright, as a built place's wall does: flat at its own height
   * with a face standing on each side that drops away, rather than a slope down to the floor
   */
  upright?: (x: number, y: number) => boolean;
  /** A mark on the south face of an upright wall, such as the window a stair is cut through */
  faceMark?: (x: number, y: number) => CellMark | null;
  /** Whether a cell of rock inside a wall draws its top all the same, to roof a flight running through it */
  covered?: (x: number, y: number) => boolean;
  /** Solids standing in cells of the window, drawn on the laid-back board only */
  solids?: readonly BoardSolid[];
  /**
   * Names the marks as they stand now. A change to it repaints the whole
   * window, since a mark can change without the window moving
   */
  marks?: string;
  /** Dev overlay only: a face nobody passes, a face with a way through, or neither. Read on demand */
  step?: (x: number, y: number) => 'cliff' | 'seam' | null;
}

const ROLE_ORDER: GroundRole[] = ['ground', 'water', 'wall'];

/** What one read filled, kept so the next read can carry over the cells both windows share */
interface WindowRead {
  world: World;
  originX: number;
  originY: number;
  margin: number;
  cells: number;
  roles: Uint8Array;
  biomes: Uint8Array;
  shelves: Uint8Array;
  roads: Uint8Array;
  routes: Uint8Array;
  towns: Uint8Array;
  seams: Uint8Array;
  levels: Uint8Array;
}

let lastRead: WindowRead | null = null;

/**
 * The ground under a board window, in board coordinates: `0, 0` is
 * the cell at `originX, originY` of the world
 */
export function readBoardGround(
  world: World,
  originX: number,
  originY: number,
  margin: number,
  cells: number,
): BoardGround {
  const span = cells + margin * 2;
  const roles = new Uint8Array(span * span);
  const biomes = new Uint8Array(span * span);
  const shelves = new Uint8Array(span * span);
  const roads = new Uint8Array(span * span);
  const routes = new Uint8Array(span * span);
  const towns = new Uint8Array(span * span);
  const seams = new Uint8Array(span * span);
  const levels = new Uint8Array(span * span);
  const cave = world.depth === Depth.Cave;
  // Underground the rock is a raised block rather than a wall of trees
  const rockAt = (x: number, y: number): boolean =>
    cave && roleAt(world, originX + x, originY + y) === 'wall';
  const inside = (x: number, y: number): boolean =>
    x >= -margin && y >= -margin && x < cells + margin && y < cells + margin;
  const key = (x: number, y: number): number => (y + margin) * span + (x + margin);
  // A step moves the window a cell, so nearly all of it was read a moment ago. Every
  // field is a pure function of the world cell, so a carried cell is what a read would give
  const before =
    lastRead?.world === world && lastRead.margin === margin && lastRead.cells === cells
      ? lastRead
      : null;
  const shiftX = before == null ? 0 : originX - before.originX;
  const shiftY = before == null ? 0 : originY - before.originY;

  for (let y = -margin; y < cells + margin; y++) {
    for (let x = -margin; x < cells + margin; x++) {
      const at = key(x, y);

      if (before != null && inside(x + shiftX, y + shiftY)) {
        const from = key(x + shiftX, y + shiftY);

        roles[at] = before.roles[from];
        biomes[at] = before.biomes[from];
        shelves[at] = before.shelves[from];
        roads[at] = before.roads[from];
        routes[at] = before.routes[from];
        towns[at] = before.towns[from];
        seams[at] = before.seams[from];
        levels[at] = before.levels[from];
        continue;
      }
      const { biome, role } = readGround(world, originX + x, originY + y);

      roles[at] = ROLE_ORDER.indexOf(role);
      biomes[at] = biome;
      roads[at] =
        isRoadAt(world, originX + x, originY + y) || isPlotAt(world, originX + x, originY + y)
          ? 1
          : 0;
      routes[at] = isRouteAt(world, originX + x, originY + y) ? 1 : 0;
      towns[at] = isTownAt(world, originX + x, originY + y) ? 1 : 0;
      const rock = cave && role === 'wall';

      seams[at] = role !== 'water' && !rock && isSeam(world, originX + x, originY + y) ? 1 : 0;
      levels[at] = levelAt(world, originX + x, originY + y) + (rock ? 1 : 0);
      shelves[at] = role === 'water' && isShelfAt(world, originX + x, originY + y) ? 1 : 0;
    }
  }
  // Fresh arrays every read, so a board still holding the last ground never sees it change
  lastRead = {
    world,
    originX,
    originY,
    margin,
    cells,
    roles,
    biomes,
    shelves,
    roads,
    routes,
    towns,
    seams,
    levels,
  };

  return {
    margin,
    // Past the window the world is asked directly: a frame reaches
    // one cell further than it draws when it works out an edge
    role: (x, y) =>
      inside(x, y) ? ROLE_ORDER[roles[key(x, y)]] : roleAt(world, originX + x, originY + y),
    biome: (x, y) =>
      inside(x, y) ? biomes[key(x, y)] : world.getCellBiome(originX + x, originY + y),
    shelf: (x, y) =>
      inside(x, y) ? shelves[key(x, y)] === 1 : isShelfAt(world, originX + x, originY + y),
    road: (x, y) =>
      inside(x, y)
        ? roads[key(x, y)] === 1
        : isRoadAt(world, originX + x, originY + y) || isPlotAt(world, originX + x, originY + y),
    route: (x, y) =>
      inside(x, y) ? routes[key(x, y)] === 1 : isRouteAt(world, originX + x, originY + y),
    town: (x, y) =>
      inside(x, y) ? towns[key(x, y)] === 1 : isTownAt(world, originX + x, originY + y),
    level: (x, y) =>
      inside(x, y)
        ? levels[key(x, y)]
        : levelAt(world, originX + x, originY + y) + (rockAt(x, y) ? 1 : 0),
    bare: (x, y) =>
      inside(x, y) ? cave && roles[key(x, y)] === ROLE_ORDER.indexOf('wall') : rockAt(x, y),
    seam: (x, y) =>
      inside(x, y)
        ? seams[key(x, y)] === 1
        : roleAt(world, originX + x, originY + y) !== 'water' &&
          !rockAt(x, y) &&
          isSeam(world, originX + x, originY + y),
    step: (x, y) => {
      // Cave rock is a wall rather than a step, whatever its terrace level says
      if (rockAt(x, y) || !isFace(world, originX + x, originY + y)) {
        return null;
      }
      return isSeam(world, originX + x, originY + y) ? 'seam' : 'cliff';
    },
  };
}
