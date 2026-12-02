import { BOARD_CELLS, type ProjectedPoint } from '../overworld/board';
import type { MotionEffect } from '../../game/dungeon/motion';
import type { FloorTile } from '../../data/overworld/dungeon-floors';
import { readRoomState } from '../../game/dungeon/rules';
import type { DungeonWalk } from '../../game/dungeon/store';
import type { FloorBoard } from './board-floor';
import paintEffects from './effects';
import { getPainter, isBoardTile } from './painters';

/**
 * What the board's chunk view cannot draw of a floor, drawn on a canvas
 * over it: the tiles a puzzle room adds, through their painters, and
 * the mark over a foe whose challenge is up.
 *
 * Every point and every light is asked of the chunk view itself (its
 * `CellPlacer`, measured once a frame), so the overlay follows the
 * board's projection, framing, slide and lighting without working any of
 * them out again. Each piece is drawn through the light at its cell. The
 * overlay has no depth: it draws over everything the board drew
 */

/** The board's answers for this frame, in the overlay's own CSS pixels */
export interface OverlayPlacer {
  spotOf: (cell: number) => { x: number; y: number };
  /** A cell's ground quad on its own level, clockwise from the far left corner */
  quadOf: (cell: number) => { x: number; y: number }[];
  /** How much light reaches a cell, from 0 to 1 */
  lightAt: (cell: number) => number;
}

export interface OverlayFrame {
  walk: DungeonWalk;
  board: FloorBoard;
  placer: OverlayPlacer;
  /** A foe whose challenge is up */
  calling: string | null;
  clock: number;
  /** The short effects playing over cells, timed on the wall clock `now` reads */
  effects?: readonly MotionEffect[];
  now?: number;
}

/** How wide a quad is drawn across its near edge */
function measureNearEdge(corners: { x: number; y: number }[]): number {
  const [, , near, left] = corners;

  return Math.hypot(near.x - left.x, near.y - left.y);
}

/** Draw a mark over a foe whose challenge is up, `cell` pixels to a cell, its foot at a point */
function paintCallout(target: CanvasRenderingContext2D, x: number, y: number, cell: number): void {
  const size = cell * 0.55;

  target.save();
  target.fillStyle = '#fffdf6';
  target.strokeStyle = '#2b2b3a';
  target.lineWidth = Math.max(1, cell * 0.06);
  target.beginPath();
  target.roundRect(x - size / 2, y - size, size, size, size * 0.25);
  target.fill();
  target.stroke();
  target.fillStyle = '#d6402c';
  target.font = `800 ${Math.round(size * 0.8)}px system-ui, sans-serif`;
  target.textAlign = 'center';
  target.textBaseline = 'middle';
  target.fillText('!', x, y - size / 2);
  target.restore();
}

/** How high over a foe's cell the mark stands, in cells: over a charset two cells tall */
const CALLOUT_RISE = 2;

/** Draw something through the light at its cell: dimmed as the board dims the ground there */
function drawLit(target: CanvasRenderingContext2D, light: number, draw: () => void): void {
  target.save();
  target.filter = light >= 1 ? 'none' : `brightness(${Math.max(0, light).toFixed(3)})`;
  draw();
  target.restore();
}

/** Draw the overlay for one frame. Answers whether anything was drawn */
export default function paintOverlay(
  target: CanvasRenderingContext2D,
  frame: OverlayFrame,
): boolean {
  const { walk, board, placer } = frame;
  const { floor } = walk;
  const originX = board.origin[0] - board.place;
  const originY = board.origin[1];
  let drawn = false;

  // The tiles a puzzle room adds, on the ground the board laid under them
  for (let y = 0; y < BOARD_CELLS; y++) {
    const floorY = originY + y;

    if (floorY < 0 || floorY >= floor.height) {
      continue;
    }
    for (let x = 0; x < BOARD_CELLS; x++) {
      const floorX = originX + x;

      if (floorX < 0 || floorX >= floor.width) {
        continue;
      }

      const cell = floorY * floor.width + floorX;
      const tile: FloorTile = floor.tiles[cell];

      if (isBoardTile(tile)) {
        continue;
      }

      const seat = y * BOARD_CELLS + x;
      const light = placer.lightAt(seat);
      const corners: ProjectedPoint[] = [];

      for (const corner of placer.quadOf(seat)) {
        corners.push({ x: corner.x, y: corner.y, scale: 1 });
      }
      drawLit(target, light, () => {
        getPainter(tile)(target, {
          floor,
          cell,
          tile,
          corners,
          light,
          puzzle: walk.puzzle,
          roomState: (index) => readRoomState(walk, index),
          clock: frame.clock,
        });
      });
      drawn = true;
    }
  }

  // A pad's flash, a tile cracking, a barrier on its way up or down
  if (frame.effects != null && frame.effects.length > 0) {
    const played = paintEffects(target, frame.effects, {
      board,
      placer,
      width: floor.width,
      now: frame.now ?? Date.now(),
    });

    drawn = drawn || played;
  }

  // The mark over a calling foe
  const seat = frame.calling == null ? null : board.foes.get(frame.calling);

  if (seat != null) {
    const middle = placer.spotOf(seat);
    const cell = measureNearEdge(placer.quadOf(seat));

    drawLit(target, placer.lightAt(seat), () => {
      paintCallout(target, middle.x, middle.y - cell * CALLOUT_RISE, cell);
    });
    drawn = true;
  }
  return drawn;
}
