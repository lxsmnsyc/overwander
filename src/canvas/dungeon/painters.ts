import type { ProjectedPoint } from '../overworld/board';
import { FloorTile } from '../../data/overworld/dungeon-floors';
import type { Floor } from '../../overworld/dungeon/floor';
import type { InPuzzle } from '../../game/dungeon/rules';
import type { PuzzleState } from '../../overworld/dungeon/puzzles/index';

/**
 * How the tiles a puzzle room adds are drawn on a floor.
 *
 * The board draws rock and plain floor itself, through its own terrain
 * drawing.
 * Every other tile (ice, pits, boulders, arrows, switches, barriers,
 * doors and the rest) is drawn by a painter its puzzle-room node
 * registers. Each node adds one file to `painters/`, which this module
 * loads by eager glob, so no node edits this file or another's.
 *
 * A painter file default-exports a function returning its painters
 * (`export default function createIcePainters(): TilePainterSpec[]`).
 * The registry calls those factories on first use, so a painter file
 * never calls `registerPainter` at import: the registry does not exist
 * yet while the glob runs. The folder holds no helper files.
 *
 * A tile nobody paints is drawn as a marked square, so a missing theme
 * shows on the board instead of passing for plain floor.
 */

/** One cell a painter is asked to draw, with its quad already on the canvas */
export interface PaintedCell {
  floor: Floor;
  /** The cell's index on the floor */
  cell: number;
  tile: FloorTile;
  /**
   * The cell's four corners on the canvas over the board, in CSS pixels,
   * clockwise from the far left one as `projectBoardCellQuad` orders them.
   * They lie flat on the cell's own level, read off the board each frame,
   * so they follow its slide and framing. A painter draws over everything
   * the board drew: there is no depth, so a standing piece (a boulder, a
   * barrier) is never hidden by a wall in front of it
   */
  corners: ProjectedPoint[];
  /**
   * How much light reaches the cell this frame, from 0 (unseen) to 1,
   * the board's own reading: the lamp's falloff over the floor's dim, or
   * the cave's black past the lamp where the board has no scene. The
   * overlay already draws the painter through it; a painter reads it only
   * for something that should not dim, such as a glow of its own
   */
  light: number;
  /** The room the walker stands in and its theme's state, null outside one */
  puzzle: InPuzzle | null;
  /** The state of the room at an index as this visit left it: the walker's own or the one kept, null for a room not walked */
  roomState: (index: number) => PuzzleState | null;
  /** Milliseconds, for anything that moves (an arrow's pulse, a pad's glow) */
  clock: number;
}

/** Draw one cell's tile over the ground the board has already laid there */
export type TilePainter = (target: CanvasRenderingContext2D, at: PaintedCell) => void;

export interface TilePainterSpec {
  tile: FloorTile;
  paint: TilePainter;
}

const FILES = import.meta.glob<{ default: () => TilePainterSpec[] }>('./painters/*.ts', {
  eager: true,
});

/**
 * Tiles the board draws from the terrain sheet, never through a painter. A pillar is floor
 * under a column the board stands as geometry, or lays as a mark seen from above
 */
const BOARD_TILES = new Set<number>([FloorTile.Wall, FloorTile.Floor, FloorTile.Pillar]);

const PAINTERS = new Map<FloorTile, TilePainter>();

let loaded = false;

function loadPainters(): void {
  if (loaded) {
    return;
  }
  loaded = true;
  for (const file of Object.values(FILES)) {
    // A helper file beside the painters (the stair and flight marks) has no factory to call
    if (typeof file.default !== 'function') {
      continue;
    }
    for (const spec of file.default()) {
      // Two files painting one tile would let the glob's order pick the look
      if (PAINTERS.has(spec.tile)) {
        throw new Error(`Floor tile ${spec.tile} has two painters`);
      }
      PAINTERS.set(spec.tile, spec.paint);
    }
  }
}

/** Register how a tile is drawn, for tests and stubs */
export function registerPainter(tile: FloorTile, paint: TilePainter): void {
  loadPainters();
  PAINTERS.set(tile, paint);
}

/** Whether a tile has a painter of its own */
export function hasPainter(tile: FloorTile): boolean {
  loadPainters();
  return PAINTERS.has(tile);
}

/** Whether the board draws this tile itself, from the terrain sheet */
export function isBoardTile(tile: FloorTile): boolean {
  return BOARD_TILES.has(tile);
}

/** Lay the four corners out as a closed path */
function traceCorners(target: CanvasRenderingContext2D, corners: ProjectedPoint[]): void {
  target.beginPath();
  for (const [at, corner] of corners.entries()) {
    if (at === 0) {
      target.moveTo(corner.x, corner.y);
    } else {
      target.lineTo(corner.x, corner.y);
    }
  }
  target.closePath();
}

/**
 * The square an unpainted tile is drawn as: magenta, crossed corner to
 * corner, so a theme that has not landed is seen at once
 */
export function paintUnknownTile(target: CanvasRenderingContext2D, at: PaintedCell): void {
  const [far, right, near, left] = at.corners;

  target.save();
  traceCorners(target, at.corners);
  target.fillStyle = 'rgba(214, 51, 160, 0.55)';
  target.fill();
  target.strokeStyle = '#ffe3f4';
  target.lineWidth = 2;
  target.stroke();
  // The cross, so the mark reads as a mark and not as a coloured floor
  target.beginPath();
  target.moveTo(far.x, far.y);
  target.lineTo(near.x, near.y);
  target.moveTo(right.x, right.y);
  target.lineTo(left.x, left.y);
  target.stroke();
  target.restore();
}

/** The painter for a tile: its own, or the marked square */
export function getPainter(tile: FloorTile): TilePainter {
  loadPainters();
  return PAINTERS.get(tile) ?? paintUnknownTile;
}
