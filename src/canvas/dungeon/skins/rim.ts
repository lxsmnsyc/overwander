import type { Around, Entry, Piece } from '../../overworld/terrain-tiles';
import { Terrain } from '../../overworld/terrain-tiles';
import { type Pixel, type Rgb, shadeRgb } from './pixels';

/**
 * A drawn terrain: the same thirteen tiles the sheet holds for a country
 * (a 3x3 patch, a 2x2 inner corner and a fill), made from a material
 * instead of cut from art, so the board's own edge picking, cliffs and
 * wall faces work on it as they do on a country's.
 *
 * A rim is a block's top with its edge worked in: an outline and a lit
 * line on the sides that drop away, and on the south side, where the
 * camera looks, a face of ten rows under the top
 */
export interface RimSpec {
  name: string;
  top: Pixel;
  /** The face under the south edge, or null where every side is only trimmed alike */
  face: Pixel | null;
  lip: Rgb;
  lipLit: Rgb;
}

/** How many rows of the tile the face takes, which the wall's cut-away keeps */
const FACE_ROWS = 10;
const FACE_TOP = 16 - FACE_ROWS;

/** One pixel of the tile a neighbourhood asks for */
export function readRimPixel(spec: RimSpec, near: Around, x: number, y: number): Rgb {
  const { face } = spec;

  // The face: the rock side of the block under its top
  if (!near.s && face != null && y >= FACE_TOP) {
    if ((!near.w && x === 0) || (!near.e && x === 15)) {
      return spec.lip;
    }

    const colour = face(x, y);

    return y === 15 ? shadeRgb(colour, -0.35) : colour;
  }
  if (!near.s && face != null && y === FACE_TOP - 1) {
    return spec.lipLit;
  }

  // How far the pixel is from the nearest edge that drops away
  let away = 99;

  if (!near.n) {
    away = Math.min(away, y);
  }
  if (!near.w) {
    away = Math.min(away, x);
  }
  if (!near.e) {
    away = Math.min(away, 15 - x);
  }
  if (!near.s && face == null) {
    away = Math.min(away, 15 - y);
  }
  // An inner corner: both sides stand and the diagonal drops away
  if (near.n && near.w && !near.nw) {
    away = Math.min(away, x < 2 && y < 2 ? Math.max(x, y) : 99);
  }
  if (near.n && near.e && !near.ne) {
    away = Math.min(away, 15 - x < 2 && y < 2 ? Math.max(15 - x, y) : 99);
  }
  if (face == null && near.s && near.w && !near.sw) {
    away = Math.min(away, x < 2 && 15 - y < 2 ? Math.max(x, 15 - y) : 99);
  }
  if (face == null && near.s && near.e && !near.se) {
    away = Math.min(away, 15 - x < 2 && 15 - y < 2 ? Math.max(15 - x, 15 - y) : 99);
  }
  if (away === 0) {
    return spec.lip;
  }
  return away === 1 ? spec.lipLit : spec.top(x, y);
}

/** The width and height of the sheet a terrain's tiles are drawn on */
const SHEET_WIDTH = 80;
const SHEET_HEIGHT = 64;

/** The neighbourhood a column and row of the patch stand for: a side missing at the edge of the patch */
function readPatchAround(column: number, row: number): Around {
  return {
    n: row > 0,
    s: row < 2,
    w: column > 0,
    e: column < 2,
    nw: row > 0 && column > 0,
    ne: row > 0 && column < 2,
    sw: row < 2 && column > 0,
    se: row < 2 && column < 2,
  };
}

/** A neighbourhood with every side standing and one diagonal dropped away */
function readCornerAround(missing: 'nw' | 'ne' | 'sw' | 'se'): Around {
  return {
    n: true,
    s: true,
    w: true,
    e: true,
    nw: missing !== 'nw',
    ne: missing !== 'ne',
    sw: missing !== 'sw',
    se: missing !== 'se',
  };
}

/** Where the corner patch keeps each missing diagonal, by column and row */
const CORNER_AT = {
  se: [0, 0],
  sw: [1, 0],
  ne: [0, 1],
  nw: [1, 1],
} as const;

function writeTile(
  image: ImageData,
  at: readonly [number, number],
  read: (x: number, y: number) => Rgb,
): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const [red, green, blue] = read(x, y);
      const index = ((at[1] + y) * SHEET_WIDTH + at[0] + x) * 4;

      image.data[index] = red;
      image.data[index + 1] = green;
      image.data[index + 2] = blue;
      image.data[index + 3] = 255;
    }
  }
}

/**
 * The terrain a rim is drawn as, for the id and role it answers to. The
 * art is flagged upright, so a cliff of it is never turned on its side
 */
export function drawRimTerrain(
  spec: RimSpec,
  biome: number,
  role: Entry['role'],
  fill: Pixel,
): Terrain {
  const image = new ImageData(SHEET_WIDTH, SHEET_HEIGHT);

  // The 3x3 patch, then the 2x2 corners, then the plain fill
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const near = readPatchAround(column, row);

      writeTile(image, [column * 16, row * 16], (x, y) => readRimPixel(spec, near, x, y));
    }
  }
  for (const missing of ['nw', 'ne', 'sw', 'se'] as const) {
    const [column, row] = CORNER_AT[missing];
    const near = readCornerAround(missing);

    writeTile(image, [48 + column * 16, row * 16], (x, y) => readRimPixel(spec, near, x, y));
  }
  writeTile(image, [48, 32], fill);

  const piece: Piece = {
    from: spec.name,
    tone: [0, 0, 0.5],
    fill: [48, 32, 16, 16],
    art: [0, 0, 48, 48],
    corner: [48, 0, 32, 32],
    skirt: null,
    cornerSkirt: null,
  };

  return new Terrain(
    { biome, role, name: `${spec.name}-${role}`, piece: 0 },
    piece,
    image,
    SHEET_WIDTH,
    true,
  );
}
