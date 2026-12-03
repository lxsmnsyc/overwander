import type { BoardSolid, CellMark, SolidFace } from '../../../overworld/board/ground';
import type { StairPalette } from '../skins/types';

/**
 * A floor's stairs, built the way the fourth and fifth generations built them: a
 * flight of five treads in a recess cut into the wall, between two cheek walls.
 *
 * On the laid-back board the flight is real geometry (`buildStairFaces`): treads at
 * rising or falling heights, a riser under each, cheek walls standing up on both sides
 * and a back wall. The wall's own tile has a window cut clean through it (`cut` on the
 * mark) so the flight shows through, with a one-pixel jamb drawn round the window.
 *
 * - the way up climbs: each tread is lit, each riser shaded, and the flight rises
 *   under the lintel to a lit landing at the top;
 * - the way down descends: each tread sits lower and darker than the last, and the
 *   flight ends in a dark landing under the wall.
 *
 * An upright wall stands taller and is thick, so its flight is behind a doorway the
 * face's whole width and height (`doorway`, `buildDoorwayFlight`): treads at a stair's
 * pitch run back through the rock under the wall's top, up toward a lit landing or down
 * under the floor into the dark.
 *
 * Seen from straight above there is no face to cut, so the flat board draws the flight
 * on the floor cell as treads and shading (`up-floor`, `down-floor`).
 */
export type StairLook = 'up-floor' | 'up-wall' | 'down-floor' | 'down-wall' | 'doorway';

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

/** Mixes two pixels, `share` of the way from the first to the second */
export function mixPixel(one: Rgba, two: Rgba, share: number): Rgba {
  return [
    Math.round(one[0] + (two[0] - one[0]) * share),
    Math.round(one[1] + (two[1] - one[1]) * share),
    Math.round(one[2] + (two[2] - one[2]) * share),
    Math.round(one[3] + (two[3] - one[3]) * share),
  ];
}

type Rgb = readonly [number, number, number];

/** Mixes two colours of a face */
function mixRgb(one: Rgb, two: Rgb, share: number): Rgb {
  return [
    Math.round(one[0] + (two[0] - one[0]) * share),
    Math.round(one[1] + (two[1] - one[1]) * share),
    Math.round(one[2] + (two[2] - one[2]) * share),
  ];
}

/** The flight: five treads, each this deep and this far above (or below) the last, in cells */
const TREADS = 5;
/** How much of the window's height the way up climbs before it turns under the lintel */
const UP_CLIMB = 0.8;
const DOWN_DROP = 0.06;
/**
 * The window cut in the wall's tile, as fractions of the cell: the whole width inside a
 * one-pixel jamb, and from under a lintel to the foot, so the flight fills the wall
 */
const WINDOW_LEFT = 1 / SIZE;
const WINDOW_RIGHT = 15 / SIZE;
const UP_TOP = 2 / SIZE;
const DOWN_TOP = 3 / SIZE;
/** A doorway in an upright wall is cut under a lintel this share of the face's height */
const DOORWAY_LINTEL = 1 / SIZE;
/** A doorway's flight at a stair's pitch, in cells: each tread this deep, each riser this high */
const DOORWAY_TREAD = 0.3;
const DOORWAY_RISER = 0.22;
/** The lit front edge of each tread, in cells */
const DOORWAY_NOSE = 0.05;
/** How many treads of the way up stand out on the floor in front of the wall, and the rail along their sides, in cells */
const DOORWAY_STOOP = 2;
const DOORWAY_RAIL = 0.12;
/** Where the window in each wall look starts, from the top of the tile */
const WINDOW_TOPS: Record<StairLook, number> = {
  'up-floor': 0,
  'down-floor': 0,
  'up-wall': UP_TOP,
  'down-wall': DOWN_TOP,
  doorway: DOORWAY_LINTEL,
};
/** A warm light on the landing the way up ends at */
const LANDING: Rgb = [255, 232, 176];

/**
 * The faces of one flight, in the cell of wall it is cut into: across from its west
 * edge, down from its north edge, and height from the ground south of it. `rise` is how
 * high the wall stands over that ground, which its slope climbs over one cell
 */
export function buildStairFaces(
  up: boolean,
  palette: StairPalette | null,
  rise = 2,
  upright = false,
  reach = 1,
): readonly SolidFace[] {
  if (upright) {
    return buildDoorwayFlight(up, palette, rise, reach);
  }

  const colours = readColours(palette);
  const tread: Rgb = [colours.tread[0], colours.tread[1], colours.tread[2]];
  const riser: Rgb = [colours.riser[0], colours.riser[1], colours.riser[2]];
  const dark: Rgb = [colours.dark[0], colours.dark[1], colours.dark[2]];
  const lit: Rgb = [colours.frameLit[0], colours.frameLit[1], colours.frameLit[2]];
  const shade: Rgb = [colours.frameShade[0], colours.frameShade[1], colours.frameShade[2]];
  const faces: SolidFace[] = [];
  const left = WINDOW_LEFT;
  const right = WINDOW_RIGHT;
  const depth = (1 - (up ? UP_TOP : DOWN_TOP)) / TREADS;
  // The wall's face slopes from the ground at the south edge up to its top at the north
  const slope = (down: number): number => rise * (1 - down);
  // The way up climbs most of the window's height, so its last tread sits under the lintel
  const upRise = (slope(1 - TREADS * depth) * UP_CLIMB) / TREADS;
  const heightOf = (step: number): number => (up ? (step + 1) * upRise : -step * DOWN_DROP);
  const footOf = (step: number): number => step * upRise;

  for (let step = 0; step < TREADS; step++) {
    const south = 1 - step * depth;
    const north = south - depth;
    const top = heightOf(step);
    // How far the flight has gone: the way up lightens, the way down sinks into shadow
    const along = step / (TREADS - 1);
    // The way up ends on a landing in warm light
    const lightUp = step === TREADS - 1 ? 0.55 : along * 0.2;
    const topColour = up ? mixRgb(tread, LANDING, lightUp) : mixRgb(tread, dark, along * 0.75);
    const riserColour = up
      ? mixRgb(riser, dark, along * 0.15)
      : mixRgb(riser, dark, 0.25 + along * 0.6);

    faces.push({
      points: [
        [left, top, south],
        [right, top, south],
        [right, top, north],
        [left, top, north],
      ],
      colour: topColour,
    });
    // The riser under a tread faces south on the way up; on the way down it faces north, from the tread to the one below
    if (up) {
      faces.push({
        points: [
          [left, footOf(step), south],
          [right, footOf(step), south],
          [right, top, south],
          [left, top, south],
        ],
        colour: riserColour,
      });
    } else if (step > 0) {
      faces.push({
        points: [
          [left, top, south],
          [right, top, south],
          [right, heightOf(step - 1), south],
          [left, heightOf(step - 1), south],
        ],
        colour: riserColour,
      });
    }
    // The cheeks stand from the tread to the wall's own face
    const cheek = up ? mixRgb(lit, dark, along * 0.3) : mixRgb(lit, dark, 0.15 + along * 0.55);
    const cheekFar = up
      ? mixRgb(shade, dark, along * 0.3)
      : mixRgb(shade, dark, 0.15 + along * 0.55);

    for (const [across, colour] of [
      [left, cheek],
      [right, cheekFar],
    ] as const) {
      faces.push({
        points: [
          [across, top, south],
          [across, top, north],
          [across, slope(north), north],
          [across, slope(south), south],
        ],
        colour,
      });
    }
  }

  // The back wall, where the flight goes under the lintel into the dark
  const end = 1 - TREADS * depth;
  const last = heightOf(TREADS - 1);

  // In three bands, darkest at the foot, so the dark reads as depth rather than a hole
  const deep: Rgb = [colours.deep[0], colours.deep[1], colours.deep[2]];
  const top = slope(end);

  for (let band = 0; band < 3; band++) {
    const from = last + ((top - last) * band) / 3;
    const to = last + ((top - last) * (band + 1)) / 3;

    faces.push({
      points: [
        [left, from, end],
        [right, from, end],
        [right, to, end],
        [left, to, end],
      ],
      colour: mixRgb(dark, deep, (band + (up ? 1.5 : 0.5)) / 3),
    });
  }
  return faces;
}

/**
 * The flight behind a doorway in an upright wall: treads at a stair's pitch, not a
 * ladder's, running back through `reach` cells of rock under the wall's top. The way up
 * climbs away from the floor toward a lit landing; the way down sinks under the floor into
 * the dark. Cheeks stand from each tread to the ceiling under the lintel
 */
export function buildDoorwayFlight(
  up: boolean,
  palette: StairPalette | null,
  rise: number,
  reach: number,
): readonly SolidFace[] {
  const colours = readColours(palette);
  const tread: Rgb = [colours.tread[0], colours.tread[1], colours.tread[2]];
  const riser: Rgb = [colours.riser[0], colours.riser[1], colours.riser[2]];
  const dark: Rgb = [colours.dark[0], colours.dark[1], colours.dark[2]];
  const deep: Rgb = [colours.deep[0], colours.deep[1], colours.deep[2]];
  const lit: Rgb = [colours.frameLit[0], colours.frameLit[1], colours.frameLit[2]];
  const shade: Rgb = [colours.frameShade[0], colours.frameShade[1], colours.frameShade[2]];
  const faces: SolidFace[] = [];
  const left = WINDOW_LEFT;
  const right = WINDOW_RIGHT;
  const ceiling = rise * (1 - DOORWAY_LINTEL);

  // The way up starts out on the floor in front of the wall, so its sides stand in the room
  const stoop = up ? DOORWAY_STOOP * DOORWAY_TREAD : 0;
  // As many treads as the rock behind holds, and no higher than the ceiling going up
  const fits = Math.floor((reach - DOORWAY_TREAD / 2) / DOORWAY_TREAD) + (up ? DOORWAY_STOOP : 0);
  const treads = Math.max(
    2,
    up ? Math.min(fits, Math.floor((ceiling - DOORWAY_RISER) / DOORWAY_RISER)) : fits,
  );
  const heightOf = (step: number): number =>
    up ? (step + 1) * DOORWAY_RISER : -step * DOORWAY_RISER;

  for (let step = 0; step < treads; step++) {
    // Measured down from the cell's north edge, so the flight runs past it into the rock behind
    const south = 1 + stoop - step * DOORWAY_TREAD;
    const north = south - DOORWAY_TREAD;
    const top = heightOf(step);
    const along = step / (treads - 1);
    // A tread out in the room, in front of the wall's face
    const outside = north >= 1 - 1e-6;

    // Both ways darken as they go back under the ceiling; the way up ends on a lit landing
    const landing = up && step === treads - 1;
    const treadColour = landing ? mixRgb(tread, LANDING, 0.45) : mixRgb(tread, dark, along * 0.7);
    // Each tread's front edge catches the light, which marks one step from the next
    const nose = south - DOORWAY_NOSE;

    faces.push(
      {
        points: [
          [left, top, south],
          [right, top, south],
          [right, top, nose],
          [left, top, nose],
        ],
        colour: mixRgb(treadColour, LANDING, 0.35),
      },
      {
        points: [
          [left, top, nose],
          [right, top, nose],
          [right, top, north],
          [left, top, north],
        ],
        colour: treadColour,
      },
    );

    // The riser faces south under a tread going up, and north from a tread to the one below going down
    if (up || step > 0) {
      const lower = up ? top - DOORWAY_RISER : top;
      const upper = up ? top : heightOf(step - 1);

      faces.push({
        points: [
          [left, lower, south],
          [right, lower, south],
          [right, upper, south],
          [left, upper, south],
        ],
        colour: mixRgb(riser, dark, 0.3 + along * 0.55),
      });
    }

    // The cheeks stand from the tread to the ceiling
    const fade = 0.15 + along * 0.6;

    // Out in the room they are the flight's sides, from the floor to a rail over the tread
    const foot = outside ? 0 : top;
    const head = outside ? top + DOORWAY_RAIL : ceiling;

    for (const [across, colour] of [
      [left, mixRgb(lit, dark, outside ? 0 : fade)],
      [right, mixRgb(shade, dark, outside ? 0 : fade)],
    ] as const) {
      faces.push({
        points: [
          [across, foot, south],
          [across, foot, north],
          [across, head, north],
          [across, head, south],
        ],
        colour,
      });
    }
  }

  // The back wall where the flight turns out of sight, darkest at the foot
  const end = 1 + stoop - treads * DOORWAY_TREAD;
  const last = heightOf(treads - 1);

  for (let band = 0; band < 3; band++) {
    const from = last + ((ceiling - last) * band) / 3;
    const to = last + ((ceiling - last) * (band + 1)) / 3;

    faces.push({
      points: [
        [left, from, end],
        [right, from, end],
        [right, to, end],
        [left, to, end],
      ],
      colour: mixRgb(dark, deep, (band + (up ? 1.5 : 0.5)) / 3),
    });
  }
  return faces;
}

const SOLIDS = new Map<string, readonly SolidFace[]>();

/** The solid a stair's cell of wall holds, with the flight built once per look */
export function findStairSolid(
  up: boolean,
  palette: StairPalette | null,
  at: { x: number; y: number; base: number; rise: number; upright?: boolean; reach?: number },
): BoardSolid {
  const upright = at.upright === true;
  const reach = at.reach ?? 1;
  const id = `${up}:${at.rise}:${upright}:${reach}:${palette == null ? '' : `${palette.tread.join(',')}:${palette.frameLit.join(',')}`}`;
  let faces = SOLIDS.get(id);

  if (faces == null) {
    faces = buildStairFaces(up, palette, at.rise, upright, reach);
    SOLIDS.set(id, faces);
  }
  return { x: at.x, y: at.y, base: at.base, faces };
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

  // The wall's tile has the window cut through it, which the flight stands behind
  if (look === 'up-wall' || look === 'down-wall' || look === 'doorway') {
    const cut = document.createElement('canvas');

    cut.width = SIZE;
    cut.height = SIZE;

    const paint = cut.getContext('2d');

    if (paint != null) {
      paint.fillStyle = '#000';
      // An open face is cut its whole height, an open top all but its back lip
      const top = WINDOW_TOPS[look];

      paint.fillRect(
        WINDOW_LEFT * SIZE,
        top * SIZE,
        (WINDOW_RIGHT - WINDOW_LEFT) * SIZE,
        SIZE - top * SIZE,
      );
    }
    mark.cut = cut;
  }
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
      return readJambPixel(UP_TOP, x, y, colours);
    case 'down-wall':
      return readJambPixel(DOWN_TOP, x, y, colours);
    case 'doorway':
      return readJambPixel(DOORWAY_LINTEL, x, y, colours);
    case 'up-floor':
      return readFloorPixel(true, x, y, colours);
    default:
      return readFloorPixel(false, x, y, colours);
  }
}

/** The one-pixel jamb round the window cut in the wall: lit on the left, shaded on the right and under the lintel */
function readJambPixel(windowTop: number, x: number, y: number, colours: Colours): Rgba {
  const left = Math.round(WINDOW_LEFT * SIZE);
  const right = Math.round(WINDOW_RIGHT * SIZE) - 1;
  const top = Math.round(windowTop * SIZE);

  if (y >= top && x === left - 1) {
    return colours.frameLit;
  }
  if (y >= top && x === right + 1) {
    return colours.frameShade;
  }
  if (y === top - 1 && x >= left - 1 && x <= right + 1) {
    return mixPixel(colours.frameShade, colours.dark, 0.5);
  }
  return CLEAR;
}

/**
 * The flight seen from above, on the floor cell: cheek walls either side, five treads
 * each with a shaded edge, lighter toward a lit landing on the way up, and darker into
 * a dark landing on the way down
 */
function readFloorPixel(up: boolean, x: number, y: number, colours: Colours): Rgba {
  const { dark, tread, riser, frameLit, frameShade } = colours;

  if (x < 1 || x > 14) {
    return x < 1 ? frameLit : frameShade;
  }
  // Rows from the south: a lip row, then five treads of three rows
  const from = SIZE - 1 - y;
  const step = Math.min(TREADS - 1, Math.floor(from / 3));
  const row = from % 3;
  const along = step / (TREADS - 1);

  if (up) {
    if (y < 3) {
      return mixPixel(tread, [255, 232, 176, 255], 0.6);
    }
    // The edge of each tread is the riser's shadow, deeper as the flight goes on
    if (row === 0) {
      return mixPixel(riser, dark, along * 0.3);
    }
    return mixPixel(tread, [255, 232, 176, 255], along * 0.25);
  }
  if (y < 3) {
    return mixPixel(dark, colours.deep, 0.3);
  }
  // The lip is lit; each step is a darker tread with the riser's shadow on its far edge
  if (step === 0 && row === 0) {
    return tread;
  }
  if (row === 2) {
    return mixPixel(riser, dark, 0.35 + along * 0.65);
  }
  return mixPixel(tread, dark, 0.15 + along * 0.85);
}
