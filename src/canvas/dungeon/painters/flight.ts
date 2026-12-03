import type { CellMark } from '../../../overworld/board/ground';
import type { StairPalette } from '../skins/types';
import { makeMark } from './ice';
import { type Colours, type Rgba, mixPixel, readColours } from './stairs';

/**
 * A grand staircase's cells: a wide flight of steps climbing north, one
 * mark for each cell of it. Four steps to a cell, each a lit edge, two rows
 * of tread and a shaded riser, so a column of cells reads as one long
 * flight. The cells at either side carry the flight's stone rail, lit on
 * the left and shaded on the right as the way up is. A sealed cell has a
 * gate of bars over its steps, which opens (is no longer asked for) once
 * the guard it waits on is beaten.
 */
export type FlightPart = 'left' | 'mid' | 'right';

const WHITE: Rgba = [255, 255, 255, 255];

const MARKS = new Map<string, CellMark>();

/** The mark of one cell of a flight, made once for each part, palette and seal */
export function findFlightMark(
  part: FlightPart,
  palette: StairPalette | null = null,
  sealed = false,
): CellMark {
  const id = `${part}${sealed ? ':sealed' : ''}${palette == null ? '' : `:${palette.tread.join(',')}:${palette.frameLit.join(',')}`}`;
  const kept = MARKS.get(id);

  if (kept != null) {
    return kept;
  }

  const colours = readColours(palette);
  const mark = makeMark(`flight:${id}`, (x, y) => readFlightPixel(part, sealed, x, y, colours));

  MARKS.set(id, mark);
  return mark;
}

/** One pixel of a flight's cell */
export function readFlightPixel(
  part: FlightPart,
  sealed: boolean,
  x: number,
  y: number,
  colours: Colours,
): Rgba {
  if (sealed) {
    const bar = readGatePixel(x, y, colours);

    if (bar != null) {
      return bar;
    }
  }

  // The rail: two pixels of lit stone down the left, shaded down the right, and the step's edge inside it
  if (part === 'left' && x < 2) {
    return x === 0 ? colours.frameShade : colours.frameLit;
  }
  if (part === 'right' && x > 13) {
    return x === 15 ? colours.dark : colours.frameShade;
  }
  if ((part === 'left' && x === 2) || (part === 'right' && x === 13)) {
    return mixPixel(colours.riser, colours.dark, 0.35);
  }

  // Four steps to the cell: a lit edge, two rows of tread, a shaded riser
  const row = y % 4;

  if (row === 0) {
    return mixPixel(colours.tread, WHITE, 0.22);
  }
  if (row === 3) {
    return mixPixel(colours.riser, colours.dark, 0.25);
  }
  return mixPixel(colours.tread, colours.riser, row === 2 ? 0.14 : 0.04);
}

/** The gate over a sealed cell: a rail across the top and the bottom and a bar every four pixels between */
function readGatePixel(x: number, y: number, colours: Colours): Rgba | null {
  const rail = y === 2 || y === 3 || y === 12 || y === 13;
  const bar = x % 4 === 1 || x % 4 === 2;

  if (!rail && !(bar && y > 3 && y < 12)) {
    return null;
  }
  // Lit on the top and left of each piece, shaded on the rest
  const lit = y === 2 || y === 12 || x % 4 === 1;

  return lit ? colours.frameLit : colours.frameShade;
}

const MATS = new Map<string, CellMark>();

/**
 * The threshold at the way in: a doormat three cells wide across the foot
 * of the carpet, a slab of the look's stone with a lit edge on the far side,
 * a shaded one on the near side and two dark bars along it, so the hall's
 * south end reads as a doorway and not as floor that stops
 */
export function findMatMark(part: FlightPart, palette: StairPalette | null = null): CellMark {
  const id = `${part}${palette == null ? '' : `:${palette.tread.join(',')}:${palette.frameLit.join(',')}`}`;
  const kept = MATS.get(id);

  if (kept != null) {
    return kept;
  }

  const colours = readColours(palette);
  const mark = makeMark(`mat:${id}`, (x, y) => readMatPixel(part, x, y, colours));

  MATS.set(id, mark);
  return mark;
}

/** One pixel of a doormat's cell */
export function readMatPixel(part: FlightPart, x: number, y: number, colours: Colours): Rgba {
  if (y < 2) {
    return y === 0 ? colours.frameLit : mixPixel(colours.frameLit, colours.riser, 0.4);
  }
  if (y > 13) {
    return y === 15 ? colours.dark : colours.frameShade;
  }
  if ((part === 'left' && x < 2) || (part === 'right' && x > 13)) {
    return x === 0 || x === 15 ? colours.frameShade : colours.frameLit;
  }
  // Two dark bars along the slab, with the stone between
  if (y === 5 || y === 6 || y === 9 || y === 10) {
    return mixPixel(colours.riser, colours.dark, 0.5);
  }
  return mixPixel(colours.tread, colours.riser, 0.3);
}
