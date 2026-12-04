import type { BoardSolid, SolidFace } from '../../../overworld/board/ground';
import { type Rgb, mixRgb, shadeRgb } from '../skins/pixels';
import type { ColumnPalette } from '../skins/types';

/**
 * A column standing against a hall's wall, built as real geometry on the laid-back board:
 * a square plinth, an eight-sided shaft and a capital under a square abacus. It stands out
 * of the wall's face, three quarters of it clear, and runs the face's whole height, so a
 * wall reads as a colonnade rather than a picture of one.
 *
 * Heights are in the board's own units, two to a level, as the stairs' are (`STEP`); a
 * level is a cell tall on the screen, so the column's parts are worked out in cells and
 * doubled.
 */

/** Which way a wall's face looks, the side the column stands out on */
export type ColumnSide = 'east' | 'west' | 'south';

/** Board height units to a cell */
const UNITS = 2;

/** The parts' half widths, in cells */
const PLINTH = 0.36;
const SHAFT = 0.27;
const ECHINUS = 0.34;
const ABACUS = 0.4;

/** The parts' heights, in cells */
const PLINTH_TALL = 0.35;
const ECHINUS_TALL = 0.25;
const ABACUS_TALL = 0.2;

/** How far the column's middle stands out of the wall's face, in cells */
const STANDS_OUT = 0.2;

/** The light falls from the south west, as it does on every face the board draws */
const LIGHT: readonly [number, number, number] = [-0.6, 0.5, 0.62];

/** How a face facing `normal` is lit: from a third in shadow up to full */
function readLight(normal: readonly [number, number, number]): number {
  const along = normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2];

  return 0.62 + 0.38 * Math.max(0, along);
}

/** A colour lit for a face looking along `normal` */
function lightColour(colour: Rgb, normal: readonly [number, number, number]): Rgb {
  return shadeRgb(colour, readLight(normal) - 1);
}

/**
 * A square box round a middle, from `low` to `high` cells up: its four sides and its top.
 * Points are [across, height, down] about the middle, turned into the cell later
 */
function pushBox(faces: SolidFace[], half: number, low: number, high: number, colour: Rgb): void {
  const bottom = low * UNITS;
  const top = high * UNITS;

  // The four sides, each with its outward normal, then the top
  for (const [ax, az, bx, bz, nx, nz] of [
    [-half, half, half, half, 0, 1],
    [half, half, half, -half, 1, 0],
    [half, -half, -half, -half, 0, -1],
    [-half, -half, -half, half, -1, 0],
  ] as const) {
    faces.push({
      points: [
        [ax, bottom, az],
        [bx, bottom, bz],
        [bx, top, bz],
        [ax, top, az],
      ],
      colour: lightColour(colour, [nx, 0, nz]),
    });
  }
  faces.push({
    points: [
      [-half, top, -half],
      [half, top, -half],
      [half, top, half],
      [-half, top, half],
    ],
    colour: lightColour(colour, [0, 1, 0]),
  });
}

/** The shaft: eight sides round the middle, fluted by a darker band on every other one */
function pushShaft(faces: SolidFace[], low: number, high: number, colour: Rgb): void {
  const bottom = low * UNITS;
  const top = high * UNITS;

  for (let side = 0; side < 8; side++) {
    const from = ((side - 0.5) * Math.PI) / 4;
    const to = ((side + 0.5) * Math.PI) / 4;
    const normal: [number, number, number] = [
      Math.sin(side * (Math.PI / 4)),
      0,
      Math.cos(side * (Math.PI / 4)),
    ];
    const tone = side % 2 === 0 ? colour : shadeRgb(colour, -0.06);

    faces.push({
      points: [
        [Math.sin(from) * SHAFT, bottom, Math.cos(from) * SHAFT],
        [Math.sin(to) * SHAFT, bottom, Math.cos(to) * SHAFT],
        [Math.sin(to) * SHAFT, top, Math.cos(to) * SHAFT],
        [Math.sin(from) * SHAFT, top, Math.cos(from) * SHAFT],
      ],
      colour: lightColour(tone, normal),
    });
  }
}

/** The faces of a column `tall` cells high, about its own middle */
function buildColumnFaces(tall: number, palette: ColumnPalette): SolidFace[] {
  const faces: SolidFace[] = [];
  const neck = tall - ECHINUS_TALL - ABACUS_TALL;

  // The plinth on the floor, the shaft up to the neck, then the capital in the trim
  pushBox(faces, PLINTH, 0, PLINTH_TALL, mixRgb(palette.shaft, palette.trim, 0.35));
  pushShaft(faces, PLINTH_TALL, neck, palette.shaft);
  pushBox(faces, ECHINUS, neck, neck + ECHINUS_TALL, palette.trim);
  pushBox(faces, ABACUS, neck + ECHINUS_TALL, tall, mixRgb(palette.shaft, palette.trim, 0.2));
  return faces;
}

/** Where a column's middle stands in its cell, on the face's line and stood out into the floor */
const MIDDLES: Record<ColumnSide, readonly [number, number]> = {
  east: [1 + STANDS_OUT, 0.5],
  west: [-STANDS_OUT, 0.5],
  south: [0.5, 1 + STANDS_OUT],
};

const BUILT = new Map<string, readonly SolidFace[]>();

/**
 * The column standing against the face of the wall in a cell, the face on `side`. `base` is
 * the floor's height before it, in board units, and `tall` how high the face stands, in cells
 */
export function findColumnSolid(
  side: ColumnSide,
  palette: ColumnPalette,
  at: { x: number; y: number; base: number; tall: number },
): BoardSolid {
  const id = `${side}:${at.tall}:${palette.shaft.join(',')}:${palette.trim.join(',')}`;
  let faces = BUILT.get(id);

  if (faces == null) {
    const [mx, mz] = MIDDLES[side];
    const placed: SolidFace[] = [];

    for (const face of buildColumnFaces(at.tall, palette)) {
      const points: (readonly [number, number, number])[] = [];

      for (const [across, height, down] of face.points) {
        points.push([across + mx, height, down + mz]);
      }
      placed.push({ points, colour: face.colour });
    }
    faces = placed;
    BUILT.set(id, faces);
  }
  return { x: at.x, y: at.y, base: at.base, faces };
}
