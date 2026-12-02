import type { CellMark } from '../../../overworld/board/ground';
import type { StairPalette } from '../skins/types';

/**
 * A floor's stairs, set into the wall the camera sees. Each stair is two
 * marks laid over the board's own ground: the steps on the floor cell that
 * is entered, and, on the rock cell north of it, the opening in the wall's
 * face. The opening is painted over the face tile, so the rock's own
 * texture runs round it. Seen from straight above only the steps are
 * drawn, since the wall's face is not there to hold an opening.
 *
 * - the way up climbs: a doorway in the wall with steps rising into it,
 *   each tread lit on its edge, the dark deepening toward the top;
 * - the way down descends: the steps sink away to the north, each tread
 *   darker than the one before, and a low, dark mouth is cut into the
 *   wall's foot where they end.
 */
export type StairLook = 'up-floor' | 'up-wall' | 'down-floor' | 'down-wall';

const SIZE = 16;

export type Rgba = readonly [number, number, number, number];

const CLEAR: Rgba = [0, 0, 0, 0];

/** What a stair is painted in: the cave's grey stone unless a look gives it its own */
export interface Colours {
  dark: Rgba;
  deep: Rgba;
  frameLit: Rgba;
  frameShade: Rgba;
  tread: Rgba;
  riser: Rgba;
}

export const CAVE: Colours = {
  dark: [10, 8, 16, 255],
  deep: [22, 18, 30, 255],
  frameLit: [176, 168, 154, 255],
  frameShade: [74, 68, 68, 255],
  tread: [188, 180, 164, 255],
  riser: [96, 90, 86, 255],
};

/** A look's palette read as pixels */
export function readColours(palette: StairPalette | null): Colours {
  if (palette == null) {
    return CAVE;
  }
  return {
    dark: [...palette.dark, 255],
    deep: [...palette.deep, 255],
    frameLit: [...palette.frameLit, 255],
    frameShade: [...palette.frameShade, 255],
    tread: [...palette.tread, 255],
    riser: [...palette.riser, 255],
  };
}

const MARKS = new Map<string, CellMark>();

/** The mark a stair's cell is laid with, made once */
export function findStairMark(look: StairLook, palette: StairPalette | null = null): CellMark {
  const id = `${look}${palette == null ? '' : `:${palette.tread.join(',')}:${palette.frameLit.join(',')}`}`;
  const kept = MARKS.get(id);

  if (kept != null) {
    return kept;
  }

  const colours = readColours(palette);
  const art = document.createElement('canvas');

  art.width = SIZE;
  art.height = SIZE;

  const context = art.getContext('2d');

  if (context != null) {
    const image = context.createImageData(SIZE, SIZE);

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [red, green, blue, alpha] = readStairPixel(look, x, y, colours);
        const at = (y * SIZE + x) * 4;

        image.data[at] = red;
        image.data[at + 1] = green;
        image.data[at + 2] = blue;
        image.data[at + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
  }

  const mark: CellMark = { key: `stairs:${id}`, art };

  MARKS.set(id, mark);
  return mark;
}

/** One pixel of a stair's mark */
export function readStairPixel(
  look: StairLook,
  x: number,
  y: number,
  colours: Colours = CAVE,
): Rgba {
  switch (look) {
    case 'up-wall':
      return readWallPixel(true, x, y, colours);
    case 'up-floor':
      return readFloorPixel(true, x, y, colours);
    case 'down-wall':
      return readWallPixel(false, x, y, colours);
    default:
      return readFloorPixel(false, x, y, colours);
  }
}

/** Mixes two pixels, `share` of the way from the first to the second */
export function mixPixel(one: Rgba, two: Rgba, share: number): Rgba {
  return [
    Math.round(one[0] + (two[0] - one[0]) * share),
    Math.round(one[1] + (two[1] - one[1]) * share),
    Math.round(one[2] + (two[2] - one[2]) * share),
    Math.round(one[3] + (two[3] - one[3]) * share),
  ];
}

/** The opening is ten pixels wide: from here to here, and no row above its top */
const LEFT = 3;
const RIGHT = 12;
/** The top row of the opening for the way up, and for the low mouth of the way down */
const UP_TOP = 3;
const DOWN_TOP = 9;

/** Whether a pixel is inside the opening cut in the face, whose top row is `top` */
function isInside(x: number, y: number, top: number): boolean {
  return y >= top && y <= 15 && x >= LEFT && x <= RIGHT;
}

/** What a pixel round the opening is: a lit stone on its left and top, a shaded one on its right and below */
function readFrame(x: number, y: number, top: number, colours: Colours): Rgba | null {
  if (isInside(x, y, top)) {
    return null;
  }
  // Two pixels of frame, so the doorway has a lintel and jambs that read at a small size
  for (const reach of [1, 2]) {
    if (isInside(x + reach, y, top) || isInside(x, y + reach, top)) {
      return colours.frameLit;
    }
    if (isInside(x - reach, y, top) || isInside(x, y - reach, top)) {
      return colours.frameShade;
    }
  }
  return CLEAR;
}

/** The face of the rock with an opening cut in it: steps climbing inside for the way up, a low dark mouth for the way down */
function readWallPixel(up: boolean, x: number, y: number, colours: Colours): Rgba {
  const { dark, deep, tread, riser } = colours;
  const top = up ? UP_TOP : DOWN_TOP;
  const frame = readFrame(x, y, top, colours);

  if (frame !== null) {
    return frame;
  }
  if (!up) {
    return mixPixel(deep, dark, (y - top) / (15 - top));
  }
  // Inside: treads of lit stone every third row from the foot, fading into the dark
  const above = 15 - y;
  const fade = Math.min(1, above / 12);

  if (above % 3 === 0 && above < 12) {
    return mixPixel(tread, dark, fade);
  }
  if (above % 3 === 1 && above < 12) {
    return mixPixel(riser, dark, fade);
  }
  return mixPixel(deep, dark, fade);
}

/** The steps on the floor cell: treads rising to the north for the way up, sinking away for the way down */
function readFloorPixel(up: boolean, x: number, y: number, colours: Colours): Rgba {
  const { dark, tread, riser, frameLit, frameShade } = colours;
  const away = Math.abs(x - 7.5);

  if (away > 7) {
    return CLEAR;
  }
  if (away > 6) {
    return x < 7.5 ? frameLit : frameShade;
  }
  if (up) {
    // North first: a tread, then the riser below it, lighter toward the foot, and the last rows
    // darkening where the steps pass into the opening
    const row = y % 4;
    const lift = 1 - y / 20;
    const step = row === 3 ? mixPixel(riser, dark, 0.35) : mixPixel(tread, riser, 1 - lift);

    return y < 3 ? mixPixel(step, dark, 0.3 * (3 - y)) : step;
  }
  if (y === 15) {
    return tread;
  }
  // From the lip the treads sink to the north: steps of three rows, then the dark
  const depth = (15 - y) / 15;
  const row = (15 - y) % 3;

  if (row === 0) {
    return mixPixel(riser, dark, depth);
  }
  return mixPixel(mixPixel(tread, riser, 0.5), dark, Math.min(1, depth * 1.15));
}
