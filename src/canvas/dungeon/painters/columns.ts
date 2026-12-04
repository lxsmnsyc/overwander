import type { BoardSolid, CellMark, SolidFace } from '../../../overworld/board/ground';
import { type Rgb, mixRgb, shadeRgb } from '../skins/pixels';
import type { ColumnPalette } from '../skins/types';

/**
 * A column of a hall's colonnade, built as real geometry on the laid-back board: a square
 * plinth, an eight-sided shaft and a capital under a square abacus, standing free in the
 * middle of its cell as a temple's do, with the architrave running from it to the next
 * column down the line. Seen from straight above the flat board draws its top as a mark
 * (`findPillarMark`).
 *
 * Heights are in the board's own units, two to a level, as the stairs' are (`STEP`); a
 * level is a cell tall on the screen, so the column's parts are worked out in cells and
 * doubled.
 */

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

/** How tall a column stands, in cells, and the architrave over it */
const COLUMN_TALL = 4;
const BEAM_TALL = 0.45;
const BEAM_HALF = 0.36;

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

const BUILT = new Map<string, readonly SolidFace[]>();

/**
 * The column standing free in a cell. `base` is the floor's height under it, in board units,
 * and `beam` how many cells south the next column of its line stands, which the architrave
 * runs to, or 0 for the last of the line
 */
export function findColumnSolid(
  palette: ColumnPalette,
  at: { x: number; y: number; base: number; beam: number },
): BoardSolid {
  const id = `${at.beam}:${palette.shaft.join(',')}:${palette.trim.join(',')}`;
  let faces = BUILT.get(id);

  if (faces == null) {
    const built = buildColumnFaces(COLUMN_TALL, palette);
    const placed: SolidFace[] = [];

    // The architrave from this column's middle to the next one's, over the abacus
    if (at.beam > 0) {
      pushBeam(built, at.beam, palette);
    }
    // The column about its own middle, moved to the middle of its cell
    for (const face of built) {
      const points: (readonly [number, number, number])[] = [];

      for (const [across, height, down] of face.points) {
        points.push([across + 0.5, height, down + 0.5]);
      }
      placed.push({ points, colour: face.colour });
    }
    faces = placed;
    BUILT.set(id, faces);
  }
  return { x: at.x, y: at.y, base: at.base, faces };
}

/** The architrave: a long box over the abacus, from the column's middle to `reach` cells south */
function pushBeam(faces: SolidFace[], reach: number, palette: ColumnPalette): void {
  const bottom = COLUMN_TALL * UNITS;
  const top = (COLUMN_TALL + BEAM_TALL) * UNITS;
  const colour = mixRgb(palette.shaft, palette.trim, 0.25);

  // Its two long sides, its south end and its top; the north end is the column's own abacus
  for (const [ax, az, bx, bz, nx, nz] of [
    [-BEAM_HALF, 0, -BEAM_HALF, reach, -1, 0],
    [BEAM_HALF, reach, BEAM_HALF, 0, 1, 0],
    [-BEAM_HALF, reach, BEAM_HALF, reach, 0, 1],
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
      [-BEAM_HALF, top, 0],
      [BEAM_HALF, top, 0],
      [BEAM_HALF, top, reach],
      [-BEAM_HALF, top, reach],
    ],
    colour: lightColour(colour, [0, 1, 0]),
  });
}

const MARKS = new Map<string, CellMark>();

/** A column seen from straight above, for the flat board: its abacus over the plinth's shadow */
export function findPillarMark(palette: ColumnPalette): CellMark {
  const id = `${palette.shaft.join(',')}:${palette.trim.join(',')}`;
  const kept = MARKS.get(id);

  if (kept != null) {
    return kept;
  }

  const art = document.createElement('canvas');

  art.width = 16;
  art.height = 16;

  const context = art.getContext('2d');

  if (context != null) {
    const paint = (colour: Rgb, x: number, y: number, size: number): void => {
      context.fillStyle = `rgb(${colour[0]}, ${colour[1]}, ${colour[2]})`;
      context.fillRect(x, y, size, size);
    };

    // The plinth's shadow, the abacus in the stone, and its lit north west edge in the trim
    paint(shadeRgb(palette.shaft, -0.55), 2, 3, 13);
    paint(mixRgb(palette.shaft, palette.trim, 0.2), 2, 2, 12);
    paint(shadeRgb(palette.shaft, 0.1), 3, 3, 10);
    paint(palette.trim, 5, 5, 6);
  }

  const mark: CellMark = { key: `pillar:${id}`, art };

  MARKS.set(id, mark);
  return mark;
}
