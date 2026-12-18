import projectField, {
  type FieldPoint,
  type FieldView,
  horizonOf,
  unprojectField,
} from '../../../canvas/battle/projection';
import type { Painter, QuadPoint } from '../../../canvas/gl/quad-batch';
import { SKY_BANDS, getSkybox, mixHex } from '../../../canvas/overworld/daylight';
import { localNow } from '../../../auth/clock';
import { ditherAt } from '../../pixel-look';

/**
 * The ground a fight is standing on, drawn from the biome's own
 * ground tile.
 *
 * The same tile the overworld fills a chunk's country with, put
 * through the battle's projection instead of the board's: a raid in a
 * bog is fought on the bog. A battle with no biome of its own, and one
 * whose biome has no ground packed, keeps the plain field colour that
 * was there before any of this.
 *
 * One tile from end to end. A chunk has a map to read and edges to
 * blend; a battlefield is all one terrain, so what it wants is the
 * country's plain fill and nothing else.
 */

/** The one tile a field is laid with, cut from whatever holds it. */
export interface FloorTile {
  sheet: CanvasImageSource;
  x: number;
  y: number;
  /** How many pixels square it is */
  tile: number;
}

/**
 * How many field units one tile covers.
 *
 * Chosen so a tile lands at about twice its own size on the screen at
 * the middle of the field, which is the scale the overworld draws its
 * ground at on an ordinary window
 */
const TILE_UNITS = 8;

/**
 * How far out the ground is laid, in field units.
 *
 * The plane runs to the horizon, and the horizon is off the top of the
 * picture at the ordinary camera, so a bound is needed or the loop is
 * unbounded. This is comfortably past the far edge of the canvas
 */
const REACH = 300;

/**
 * How many points along each side of the picture are put back through
 * the projection to find what ground is in shot
 */
const SAMPLES = 6;

/**
 * How much larger than the middle of the field a tile may be drawn.
 *
 * The projection guards the horizon but not the camera's own back: the
 * ground plane runs behind the viewer, and a point there comes back
 * with a negative scale and a place on the canvas that is a reflection
 * rather than a position. Between the two is ground so close to the
 * lens that one tile covers the screen. Neither is worth drawing, and
 * both are ruinous to draw: this is what says so
 */
const NEAREST = 4;

/**
 * The part of the canvas the ground has to cover, in the drawing's own
 * coordinates. It is larger than the picture: the canvas is the whole
 * page with the field centred in it, and the margins are field too
 */
export interface FloorRegion {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The patch of ground in shot, in field units. */
interface Patch {
  fromX: number;
  toX: number;
  fromZ: number;
  toZ: number;
}

/**
 * What ground the picture is looking at, read by putting the corners
 * of the canvas back through the projection.
 *
 * Sampling rather than solving, because the camera turns: the visible
 * ground is a trapezoid at any yaw, and its bounding box in the
 * world's own axes is what the tiling loop needs. Where any sample
 * lands above the horizon the ground runs past the picture on that
 * side, and the whole reach is taken instead
 */
function coverage(view: FieldView, region: FloorRegion): Patch | null {
  let fromX = Number.POSITIVE_INFINITY;
  let toX = Number.NEGATIVE_INFINITY;
  let fromZ = Number.POSITIVE_INFINITY;
  let toZ = Number.NEGATIVE_INFINITY;
  let sky = false;

  for (let across = 0; across <= SAMPLES; across++) {
    const x = region.left + ((region.right - region.left) * across) / SAMPLES;

    for (let down = 0; down <= SAMPLES; down++) {
      const y = region.top + ((region.bottom - region.top) * down) / SAMPLES;
      const place = unprojectField(x, y, view);

      if (place == null) {
        sky = true;
        continue;
      }
      fromX = Math.min(fromX, place.x);
      toX = Math.max(toX, place.x);
      fromZ = Math.min(fromZ, place.z);
      toZ = Math.max(toZ, place.z);
    }
  }

  if (sky) {
    return { fromX: -REACH, toX: REACH, fromZ: -REACH, toZ: REACH };
  }
  if (fromX > toX) {
    return null;
  }
  // One tile past what was measured, since the samples are points and
  // the tiles they fall in reach further than they do
  const clamp = (value: number): number => Math.max(-REACH, Math.min(REACH, value));

  return {
    fromX: clamp(fromX - TILE_UNITS),
    toX: clamp(toX + TILE_UNITS),
    fromZ: clamp(fromZ - TILE_UNITS),
    toZ: clamp(toZ + TILE_UNITS),
  };
}

/**
 * The ground's own colour, worked out once per tileset by shrinking one
 * of its tiles to a single pixel.
 *
 * It is laid under the tiles as far back as the ground goes. Tiles meet
 * the horizon on a stepped line, being square and the horizon not, and
 * a step that showed the field colour through would read as a hole in
 * the world rather than as distance
 */
const HAZE = new WeakMap<CanvasImageSource, string>();

function hazeOf(ground: FloorTile): string {
  const known = HAZE.get(ground.sheet);

  if (known != null) {
    return known;
  }
  const patch = document.createElement('canvas');

  patch.width = 1;
  patch.height = 1;

  const into = patch.getContext('2d', { willReadFrequently: true });
  let colour = 'transparent';

  if (into != null) {
    into.drawImage(ground.sheet, ground.x, ground.y, ground.tile, ground.tile, 0, 0, 1, 1);

    const [red, green, blue] = into.getImageData(0, 0, 1, 1).data;

    colour = `rgb(${red} ${green} ${blue})`;
  }
  HAZE.set(ground.sheet, colour);
  return colour;
}

/**
 * The longer of two edges pointing the same way round the cell, as a
 * vector. Both run the same direction, so taking either keeps the tile
 * the right way up
 */
function longer(
  fromOne: { x: number; y: number },
  toOne: { x: number; y: number },
  fromOther: { x: number; y: number },
  toOther: { x: number; y: number },
): { x: number; y: number } {
  const one = { x: toOne.x - fromOne.x, y: toOne.y - fromOne.y };
  const other = { x: toOther.x - fromOther.x, y: toOther.y - fromOther.y };

  return one.x * one.x + one.y * one.y >= other.x * other.x + other.y * other.y ? one : other;
}

/** How far past its own cell a tile is drawn, as a fraction of one. */
const OVERLAP = 0.06;

/**
 * How far inside its own edges a tile is sampled, in the sheet's
 * pixels. Half of one, which is where a linear sampler stops reaching
 * past the rectangle it was asked for
 */
const INSET = 0.5;

/**
 * The cell's corners pushed out by the overlap, read across the quad
 * rather than along its axes. A tilted cell is not a parallelogram, so
 * its far edge grows by less than its near one
 */
function grown(corners: QuadPoint[]): QuadPoint[] {
  const [farLeft, farRight, nearRight, nearLeft] = corners;
  const spot = (u: number, v: number): QuadPoint => ({
    x:
      (1 - u) * (1 - v) * farLeft.x +
      u * (1 - v) * farRight.x +
      u * v * nearRight.x +
      (1 - u) * v * nearLeft.x,
    y:
      (1 - u) * (1 - v) * farLeft.y +
      u * (1 - v) * farRight.y +
      u * v * nearRight.y +
      (1 - u) * v * nearLeft.y,
  });
  const low = -OVERLAP;
  const high = 1 + OVERLAP;

  return [spot(low, low), spot(high, low), spot(high, high), spot(low, high)];
}

/**
 * One tile laid on a patch of ground.
 *
 * A canvas draws an image through an affine transform, which gives a
 * parallelogram, and a cell of a tilted plane is not one: its far edge
 * is shorter than its near edge. The board can ignore that, being
 * barely tilted across a cell. A battlefield cannot, and which
 * parallelogram is chosen is the whole difference between a floor and
 * a floor full of holes.
 *
 * So it is built from the longer of each pair of opposite edges. Fitted
 * to the shorter one, every tile falls short of the one beside it and
 * the field shows through in wedges; fitted to the longer one it laps
 * over instead, and an overlap on ground is nothing at all. Which of
 * the two is longer changes as the camera walks round, so it is
 * measured rather than assumed
 */
function layTile(
  context: CanvasRenderingContext2D,
  ground: FloorTile,
  corners: { x: number; y: number }[],
): void {
  const [farLeft, farRight, nearRight, nearLeft] = corners;
  const across = longer(farLeft, farRight, nearLeft, nearRight);
  const down = longer(farLeft, nearLeft, farRight, nearRight);
  const acrossX = across.x;
  const acrossY = across.y;
  const downX = down.x;
  const downY = down.y;

  // A tile the camera is looking at edge-on has no area to draw into,
  // and its transform cannot be inverted
  if (Math.abs(acrossX * downY - acrossY * downX) < 1) {
    return;
  }

  context.save();
  context.transform(acrossX, acrossY, downX, downY, farLeft.x, farLeft.y);
  context.drawImage(
    ground.sheet,
    ground.x,
    ground.y,
    ground.tile,
    ground.tile,
    -OVERLAP,
    -OVERLAP,
    1 + OVERLAP * 2,
    1 + OVERLAP * 2,
  );
  context.restore();
}

/**
 * Lay the biome's ground over the picture.
 *
 * Drawn before anything standing on it, so there is nothing to sort:
 * the floor is under the whole fight by definition
 */
export default function drawFloor(
  context: CanvasRenderingContext2D,
  ground: FloorTile,
  view: FieldView,
  region: FloorRegion,
  onto?: Painter,
): void {
  const patch = coverage(view, region);

  if (patch == null) {
    return;
  }
  // Everything from the horizon down is ground, whatever the tiles
  // manage to cover of it
  const skyline = Math.max(region.top, horizonOf(view));

  const haze = hazeOf(ground);

  if (onto == null) {
    context.fillStyle = haze;
    context.fillRect(region.left, skyline, region.right - region.left, region.bottom - skyline);
  } else {
    onto.solid(haze, [
      { x: region.left, y: skyline },
      { x: region.right, y: skyline },
      { x: region.right, y: region.bottom },
      { x: region.left, y: region.bottom },
    ]);
  }

  const first = Math.floor(patch.fromX / TILE_UNITS);
  const last = Math.floor(patch.toX / TILE_UNITS);
  const nearest = Math.floor(patch.fromZ / TILE_UNITS);
  const furthest = Math.floor(patch.toZ / TILE_UNITS);
  const corners: FieldPoint[] = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];

  for (let column = first; column <= last; column++) {
    for (let row = nearest; row <= furthest; row++) {
      const x = column * TILE_UNITS;
      const z = row * TILE_UNITS;
      // The middle of the cell first, and the corners only for the
      // cells that middle puts anywhere near the picture. A field runs
      // far enough past the frame that most of what this walks over is
      // nowhere in shot, and finding that out four projections at a
      // time is most of the work
      const middle = projectField({ x: x + TILE_UNITS / 2, z: z + TILE_UNITS / 2 }, view);

      if (!middle.visible || middle.scale <= 0 || middle.scale > NEAREST) {
        continue;
      }
      // Generous: a cell is drawn as a slanted quad, and how far that
      // reaches from its middle depends on where the camera is
      const room = TILE_UNITS * view.unit * middle.scale;

      if (
        middle.x + room < region.left ||
        middle.x - room > region.right ||
        middle.y + room < region.top ||
        middle.y - room > region.bottom
      ) {
        continue;
      }

      // The far edge first and then round, which is the winding
      // `layTile` lays its tile along
      corners[0] = { x, z: z + TILE_UNITS };
      corners[1] = { x: x + TILE_UNITS, z: z + TILE_UNITS };
      corners[2] = { x: x + TILE_UNITS, z };
      corners[3] = { x, z };

      const laid: ReturnType<typeof projectField>[] = [];
      let hidden = false;
      // Whether any of it is in shot. A field is deeper than the
      // picture and the camera turns inside it, so most of the ground
      // the loop walks over is off the edge
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;

      for (const corner of corners) {
        const point = projectField(corner, view);

        if (!point.visible || point.scale <= 0 || point.scale > NEAREST) {
          hidden = true;
          break;
        }
        laid.push(point);
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
        bottom = Math.max(bottom, point.y);
      }
      if (hidden) {
        continue;
      }

      if (
        right < region.left ||
        left > region.right ||
        bottom < region.top ||
        top > region.bottom
      ) {
        continue;
      }

      // The tile is never turned: the ground is a surface rather than
      // a picture of one, so it swings with the camera the way the
      // pokemon standing on it do
      if (onto == null || !(ground.sheet instanceof HTMLCanvasElement)) {
        layTile(context, ground, laid);
        continue;
      }
      // Written as the quad it actually covers. A 2D context can only
      // fit a parallelogram to a tilted cell, which is what `layTile`
      // measures the longer edges for; a pair of triangles takes the
      // cell as it is
      onto.quad(
        ground.sheet,
        // Half a texel in on every side. A 2D context samples inside
        // the rectangle it was given; a sampler does not, and these
        // tiles are packed against each other, so the edge of one
        // reads as a stripe of whatever was packed beside it
        {
          x: ground.x + INSET,
          y: ground.y + INSET,
          width: ground.tile - INSET * 2,
          height: ground.tile - INSET * 2,
        },
        grown(laid),
        1,
        undefined,
        'smooth',
      );
    }
  }
}

/** A patch of ground one side of the fight stands on, in field units */
export interface Arena {
  x: number;
  z: number;
  radius: number;
  /** The colour of the terrain laid on it, or null for bare ground */
  tint: string | null;
}

const SHADE = '#05080d';
const ARENA_SEGMENTS = 48;
/** The ring's width as a share of its radius */
const ARENA_BAND = 0.06;
/** A terrain's ring: wider and brighter than a bare one, breathing on this period */
const TERRAIN_BAND = 0.12;
const TERRAIN_BREATH = 1600;
/** How often a terrain sends a ring out across its ground, in milliseconds */
const TERRAIN_WAVE = 2200;

/** One flat-coloured quad, on whichever surface is drawing */
function fillQuad(
  context: CanvasRenderingContext2D,
  corners: { x: number; y: number }[],
  colour: string,
  alpha: number,
  onto?: Painter,
): void {
  if (alpha <= 0) {
    return;
  }
  if (onto != null) {
    onto.solid(colour, corners, alpha);
    return;
  }
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = colour;
  context.beginPath();
  for (const [index, corner] of corners.entries()) {
    context[index === 0 ? 'moveTo' : 'lineTo'](corner.x, corner.y);
  }
  context.closePath();
  context.fill();
  context.restore();
}

/** A ring lying on an arena's ground, from `outer` in to `inner` */
function arenaBand(
  context: CanvasRenderingContext2D,
  view: FieldView,
  arena: Arena,
  outer: number,
  inner: number,
  colour: string,
  alpha: number,
  onto?: Painter,
): void {
  if (outer <= 0 || alpha <= 0) {
    return;
  }
  for (let segment = 0; segment < ARENA_SEGMENTS; segment += 1) {
    const from = (segment / ARENA_SEGMENTS) * Math.PI * 2;
    const to = ((segment + 1) / ARENA_SEGMENTS) * Math.PI * 2;
    const points = [
      { x: arena.x + Math.cos(from) * outer, z: arena.z + Math.sin(from) * outer },
      { x: arena.x + Math.cos(to) * outer, z: arena.z + Math.sin(to) * outer },
      { x: arena.x + Math.cos(to) * inner, z: arena.z + Math.sin(to) * inner },
      { x: arena.x + Math.cos(from) * inner, z: arena.z + Math.sin(from) * inner },
    ];
    const laid: { x: number; y: number }[] = [];

    for (const point of points) {
      const projected = projectField(point, view);

      if (!projected.visible || projected.scale <= 0 || projected.scale > NEAREST) {
        break;
      }
      laid.push({ x: projected.x, y: projected.y });
    }
    if (laid.length === 4) {
      fillQuad(context, laid, colour, alpha, onto);
    }
  }
}

/** An arena's ground filled out to `radius`, skipped where any of its edge is off the picture */
function arenaFloor(
  context: CanvasRenderingContext2D,
  view: FieldView,
  arena: Arena,
  radius: number,
  colour: string,
  alpha: number,
  onto?: Painter,
): void {
  const middle: { x: number; y: number }[] = [];

  for (let segment = 0; segment < ARENA_SEGMENTS; segment += 1) {
    const angle = (segment / ARENA_SEGMENTS) * Math.PI * 2;
    const projected = projectField(
      { x: arena.x + Math.cos(angle) * radius, z: arena.z + Math.sin(angle) * radius },
      view,
    );

    if (projected.visible && projected.scale > 0 && projected.scale <= NEAREST) {
      middle.push({ x: projected.x, y: projected.y });
    }
  }
  const centre = projectField({ x: arena.x, z: arena.z }, view);

  if (!centre.visible || middle.length !== ARENA_SEGMENTS) {
    return;
  }
  for (let segment = 0; segment < ARENA_SEGMENTS; segment += 1) {
    const next = middle[(segment + 1) % ARENA_SEGMENTS];

    fillQuad(
      context,
      [{ x: centre.x, y: centre.y }, middle[segment], next, next],
      colour,
      alpha,
      onto,
    );
  }
}

/**
 * What makes the ground sit behind the fight rather than compete with
 * it: a fog that thickens toward the horizon, darker edges, and a faint
 * ring under each side so the arena has a shape. A side standing on a
 * terrain gets its ring and floor in the terrain's colour. Stepped in
 * bands, since the batch draws flat colour only.
 */
export function drawGroundShade(
  context: CanvasRenderingContext2D,
  view: FieldView,
  region: FloorRegion,
  arenas: Arena[],
  clock: number,
  /** Drawing units per sheet pixel at the front slot: the size of the haze's squares */
  pixel: number,
  onto?: Painter,
): void {
  // A ring under each side, drawn first so the fog lies over the far ones
  for (const arena of arenas) {
    const band = arena.tint == null ? ARENA_BAND : TERRAIN_BAND;
    const inner = arena.radius * (1 - band);

    // A soft dark floor inside the ring, so the side's bars read on it
    arenaFloor(context, view, arena, inner, SHADE, 0.18, onto);
    if (arena.tint == null) {
      arenaBand(context, view, arena, arena.radius, inner, '#ffffff', 0.16, onto);
      continue;
    }
    const breath = 0.8 + 0.2 * Math.sin((clock / TERRAIN_BREATH) * Math.PI * 2);
    const wave = (clock % TERRAIN_WAVE) / TERRAIN_WAVE;
    const out = inner * wave;

    arenaFloor(context, view, arena, inner, arena.tint, 0.2 * breath, onto);
    arenaBand(
      context,
      view,
      arena,
      out,
      out * (1 - ARENA_BAND),
      arena.tint,
      0.35 * (1 - wave),
      onto,
    );
    arenaBand(context, view, arena, arena.radius, inner, arena.tint, 0.55 * breath, onto);
  }

  drawHaze(context, view, region, arenas, pixel, onto);
}

/**
 * How far past the furthest side the ground starts to go to sky, and
 * how far it takes to be gone, in field units. The overworld's haze,
 * measured from the fight rather than from the player
 */
const HAZE_GAP = 4;
const HAZE_SPAN = 14;

/**
 * How big a square of the picture is sky or ground, in drawing units,
 * while nobody stands on the field to measure a sprite pixel by
 */
const HAZE_CELL = 3;

/** A run of one row that has gone to sky, and how far down the picture the row is */
interface HazeRun {
  top: number;
  left: number;
  right: number;
  /** How tall the run is, one square */
  size: number;
  /** Where the row sits between the top of the picture and the bottom, from 0 to 1 */
  down: number;
}

/**
 * The runs for the last camera. Worked out again only when the field
 * is turned, resized or regrouped: the dither is fixed to the picture,
 * and it is only the sky's colours that move with the hour
 */
let hazed: { key: string; runs: HazeRun[] } | null = null;

/**
 * Whether one square has gone to sky, from the squared distance of its
 * ground point and the squared distance its dither threshold falls at
 */
function isSky(
  point: FieldPoint | null,
  limits: readonly number[],
  column: number,
  row: number,
): boolean {
  return (
    point == null || point.x * point.x + point.z * point.z > limits[(row & 3) * 4 + (column & 3)]
  );
}

function hazeRuns(view: FieldView, region: FloorRegion, reach: number, pixel: number): HazeRun[] {
  const key = `${view.yaw}:${view.unit}:${view.width}:${view.height}:${region.left}:${region.top}:${region.right}:${region.bottom}:${reach}:${pixel}`;

  if (hazed?.key === key) {
    return hazed.runs;
  }

  const runs: HazeRun[] = [];
  const start = reach + HAZE_GAP;
  const height = region.bottom - region.top;
  // Squares of the effects' pixel grid, counted from the drawing's own
  // origin, so a square of haze is a texel of the moves drawn over it
  const cell = pixel > 0 ? pixel : HAZE_CELL;
  const firstRow = Math.floor(region.top / cell);
  const lastRow = Math.ceil(region.bottom / cell);
  const firstColumn = Math.floor(region.left / cell);
  const lastColumn = Math.ceil(region.right / cell);

  // Each square is wholly sky or wholly ground, as each pixel of the
  // overworld's art is: an ordered dither decides which. A square is sky
  // once its share of the haze passes its threshold, which is a distance
  // from the fight, compared squared so no square takes a root
  const limits: number[] = [];

  for (let at = 0; at < 16; at++) {
    const distance = start + ditherAt(at % 4, Math.floor(at / 4)) * HAZE_SPAN;

    limits.push(distance * distance);
  }

  // The camera never rolls, so along one row of the picture the ground
  // point moves in a straight line, and two ends of the row give every
  // square between them. A row crossing the horizon is asked square by square
  const span = Math.max(1, lastColumn - 1 - firstColumn);
  const point = { x: 0, z: 0 };

  for (let row = firstRow; row < lastRow; row += 1) {
    const top = row * cell;
    const middle = top + cell / 2;
    const down = (Math.floor(((middle - region.top) / height) * SKY_BANDS) + 0.5) / SKY_BANDS;
    const first = unprojectField((firstColumn + 0.5) * cell, middle, view);
    const last = unprojectField((lastColumn - 0.5) * cell, middle, view);
    const straight = first != null && last != null;
    let from: number | null = null;

    for (let column = firstColumn; column <= lastColumn; column += 1) {
      let sky = false;

      if (column < lastColumn) {
        if (straight) {
          const along = (column - firstColumn) / span;

          point.x = first.x + (last.x - first.x) * along;
          point.z = first.z + (last.z - first.z) * along;
          sky = isSky(point, limits, column, row);
        } else {
          sky = isSky(unprojectField((column + 0.5) * cell, middle, view), limits, column, row);
        }
      }
      if (sky && from == null) {
        from = column;
      } else if (!sky && from != null) {
        runs.push({ top, left: from * cell, right: column * cell, size: cell, down });
        from = null;
      }
    }
  }
  hazed = { key, runs };
  return runs;
}

/**
 * The ground past the fight dissolving into the hour's sky, the way the
 * overworld's country does at the edge of its view, rather than being
 * darkened at the rim of the picture
 */
function drawHaze(
  context: CanvasRenderingContext2D,
  view: FieldView,
  region: FloorRegion,
  arenas: Arena[],
  pixel: number,
  onto?: Painter,
): void {
  let reach = 0;

  for (const arena of arenas) {
    reach = Math.max(reach, Math.hypot(arena.x, arena.z) + arena.radius);
  }

  const { zenith, horizon } = getSkybox(localNow());

  for (const run of hazeRuns(view, region, reach, pixel)) {
    fillQuad(
      context,
      [
        { x: run.left, y: run.top },
        { x: run.right, y: run.top },
        { x: run.right, y: run.top + run.size },
        { x: run.left, y: run.top + run.size },
      ],
      mixHex(zenith, horizon, run.down),
      1,
      onto,
    );
  }
}
