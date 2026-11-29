import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { PaintedCell, TilePainterSpec } from '../painters';

/**
 * The dark rooms' tile. A dark floor is black past the walker's sight,
 * which the board's own light already follows (`look.ts` sets its reach
 * from `getSightRadius`). This painter is the mask over that: it fills
 * each dark cell with black by the light the board gives it, so the room
 * is pitch black past the reach and the board's dim glimmer never
 * shows the room's layout. The overlay passes `light` for exactly this.
 */

/** The most black the mask lays, so a cell the light only just misses is not a hole in the floor */
const MASK_MAX = 0.97;

export default function createDarkPainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Dark, paint: paintDarkCell }];
}

function paintDarkCell(target: CanvasRenderingContext2D, at: PaintedCell): void {
  const dark = (1 - Math.max(0, Math.min(1, at.light))) * MASK_MAX;

  if (dark <= 0.01) {
    return;
  }

  const [first, ...rest] = at.corners;

  target.save();
  // The overlay draws through the cell's light, so black stays black whatever the filter
  target.fillStyle = `rgba(4, 3, 8, ${dark.toFixed(3)})`;
  target.beginPath();
  target.moveTo(first.x, first.y);
  for (const corner of rest) {
    target.lineTo(corner.x, corner.y);
  }
  target.closePath();
  target.fill();
  target.restore();
}
