import { type Direction, FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { LedgeLook } from '../../../overworld/dungeon/puzzles/ledges';
import type { TilePainterSpec } from '../painters';
import type { StairPalette } from '../skins/types';
import { type Rgba, makeMark } from './ice';
import { type Colours, readColours } from './stairs';

/**
 * The ledge rooms' tiles, none painted over the board: each is laid into
 * the floor as a cell mark (`board-floor.ts` asks `findLedgeMark` for each
 * cell of a ledge room), so the walker is drawn over them.
 * - a plank is wooden decking, boards across the walk with dark seams. A
 *   side that borders the void carries a dark edge, a lit lip and a
 *   shadow beyond it, so a walkway reads as standing over the drop. A
 *   reward platform carries a gold coin;
 * - the void is the dark under the scaffold, with faint braces far below;
 * - a ramp is a short slope of boards with a low rail down each side, the
 *   boards lighter toward the end it rises to and a chevron pointing that
 *   way.
 * They are drawn in the stair palette of the dungeon's look (tread for
 * the light wood, riser for the dark, the frame for the rails, the
 * doorway's dark for the void), so each kind of dungeon has its own.
 */

export default function createLedgePainters(): TilePainterSpec[] {
  const none = (): void => undefined;

  return [
    { tile: FloorTile.Ledge, paint: none },
    { tile: FloorTile.Void, paint: none },
    { tile: FloorTile.Plank, paint: none },
  ];
}

const SIZE = 16;

const MARKS = new Map<string, CellMark>();

/** The boards' own colours, which each look's tones are warmed toward */
const WOOD: Rgba = [196, 150, 92, 255];
const WOOD_DARK: Rgba = [88, 58, 34, 255];
/** The lit end of a ramp's boards */
const WOOD_LIT: Rgba = [244, 214, 150, 255];

function mixPixel(one: Rgba, two: Rgba, share: number): Rgba {
  return [
    Math.round(one[0] + (two[0] - one[0]) * share),
    Math.round(one[1] + (two[1] - one[1]) * share),
    Math.round(one[2] + (two[2] - one[2]) * share),
    255,
  ];
}

/** The mark a cell of a ledge room is laid with, made once for each look and palette */
export function findLedgeMark(look: LedgeLook, palette: StairPalette | null): CellMark {
  const tint = palette == null ? 'cave' : `${palette.tread.join(',')}:${palette.dark.join(',')}`;
  let id = `void:${look.kind === 'void' ? look.high : 0}`;

  if (look.kind === 'plank') {
    id = `plank:${look.open}`;
  } else if (look.kind === 'ramp') {
    id = `ramp:${look.facing}:${look.part}`;
  }

  const name = `ledge:${id}:${tint}`;
  const kept = MARKS.get(name);

  if (kept != null) {
    return kept;
  }

  const stone = readColours(palette);
  // The look's own tones, warmed toward wood, so each kind's walkways are its own boards
  const colours: Colours = {
    ...stone,
    tread: mixPixel(stone.tread, WOOD, 0.55),
    riser: mixPixel(stone.riser, WOOD_DARK, 0.55),
  };
  const made = makeMark(name, (x, y) => {
    if (look.kind === 'plank') {
      return readPlankPixel(look.open, x, y, colours);
    }
    return look.kind === 'ramp'
      ? readRampPixel(look.facing, x, y, colours)
      : readVoidPixel(look.high, x, y, colours);
  });

  MARKS.set(name, made);
  return made;
}

/**
 * One pixel of the void: the dark under the scaffold, with braces far down that join across
 * cells. A side that borders a plank is shadowed by it, so the drop reads as deep
 */
export function readVoidPixel(high: number, x: number, y: number, colours: Colours): Rgba {
  const beam = x % 8 === 3 || y % 8 === 3;
  const cross = (x + y) % 8 === 0;
  let base = mixPixel(colours.dark, colours.deep, 0.35);

  if (beam) {
    base = mixPixel(colours.dark, colours.deep, 0.9);
  } else if (cross) {
    base = mixPixel(colours.dark, colours.deep, 0.6);
  }

  // The nearer a pixel lies to a walkway, the more of the walkway's shadow it takes
  const depth = readEdgeDepth(high, x, y);

  return depth < 6 ? mixPixel(base, colours.deep, 0.7 - depth * 0.1) : base;
}

/** How far a pixel lies inside the edge of a side that borders void, 0 at the edge */
function readEdgeDepth(open: number, x: number, y: number): number {
  let depth = SIZE;

  if ((open & 1) !== 0) {
    depth = Math.min(depth, y);
  }
  if ((open & 2) !== 0) {
    depth = Math.min(depth, SIZE - 1 - x);
  }
  if ((open & 4) !== 0) {
    depth = Math.min(depth, SIZE - 1 - y);
  }
  if ((open & 8) !== 0) {
    depth = Math.min(depth, x);
  }
  return depth;
}

/** One pixel of a plank: boards across the walk and an edge toward the void */
export function readPlankPixel(open: number, x: number, y: number, colours: Colours): Rgba {
  const depth = readEdgeDepth(open, x, y);

  if (depth === 0) {
    return colours.dark;
  }
  if (depth === 1) {
    return mixPixel(colours.riser, colours.dark, 0.5);
  }
  if (depth === 2) {
    return colours.frameLit;
  }

  // Boards run across the walk, four rows each, with a dark seam between and a grain
  const seam = y % 4 === 3;
  const grain = (x * 5 + Math.floor(y / 4) * 7) % 11 === 0;
  const board = Math.floor(y / 4) % 2 === 0 ? 0.0 : 0.25;

  if (seam) {
    return colours.riser;
  }
  if (depth === 3) {
    return mixPixel(colours.tread, colours.riser, 0.35);
  }
  return mixPixel(colours.tread, colours.riser, grain ? 0.45 : board);
}

/** A pixel turned to a frame where the ramp rises north: how far across it lies and how far along */
function readRampFrame(facing: Direction, x: number, y: number): [across: number, along: number] {
  if (facing === 1) {
    return [y, x];
  }
  if (facing === 2) {
    return [SIZE - 1 - x, y];
  }
  return facing === 3 ? [y, SIZE - 1 - x] : [x, SIZE - 1 - y];
}

/** One pixel of a ramp: rails down both sides, boards lighter toward the way it rises, a chevron */
export function readRampPixel(facing: Direction, x: number, y: number, colours: Colours): Rgba {
  const [across, along] = readRampFrame(facing, x, y);
  const side = Math.min(across, SIZE - 1 - across);

  // The low rails: a dark post line, a lit top
  if (side === 0) {
    return colours.dark;
  }
  if (side === 1) {
    return colours.frameLit;
  }
  if (side === 2) {
    return colours.frameShade;
  }

  // The chevron, its point toward the way the ramp rises: a broad dark band with a bright edge,
  // so the direction reads on the flat board where there is no slope to see
  const reach = Math.abs(across - 7.5);
  const band = along - (11 - reach * 0.9);

  if (reach <= 5.4 && band >= -1.8 && band < 3.4) {
    return band < -0.8 || band >= 2.4 ? colours.frameLit : colours.dark;
  }

  // Boards across the slope, darker low and lighter high, a seam between each two
  const seam = along % 3 === 2;
  const rise = along / (SIZE - 1);

  if (seam) {
    return mixPixel(colours.riser, colours.dark, 0.35);
  }
  return mixPixel(colours.tread, WOOD_LIT, 0.2 + rise * 0.8);
}
