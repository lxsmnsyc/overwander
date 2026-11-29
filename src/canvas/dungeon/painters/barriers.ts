import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The barrier rooms' tiles, drawn in code like the conveyor arrows and
 * laid into the floor as cell marks (`board-floor.ts` asks
 * `findBarrierMark` and `findToggleMark`). The A set is amber and the B
 * set is teal:
 * - a shut barrier is a solid block with a lit top and left edge and a
 *   shaded bottom and right one;
 * - an open barrier is only the faint outline of the block on the floor;
 * - a switch is a round plate split in the two colours.
 */

export default function createBarrierPainters(): TilePainterSpec[] {
  const none = (): void => undefined;

  return [
    { tile: FloorTile.BarrierA, paint: none },
    { tile: FloorTile.BarrierB, paint: none },
    { tile: FloorTile.Toggle, paint: none },
  ];
}

/** Which set a barrier belongs to */
export type BarrierSet = 'a' | 'b';

/** Whether a barrier blocks the way now */
export type BarrierLook = 'shut' | 'open';

const MARKS = new Map<string, CellMark>();

/** The mark a barrier cell is laid with, made once for each set and look */
export function findBarrierMark(set: BarrierSet, look: BarrierLook): CellMark {
  const key = `barrier:${set}:${look}`;
  let kept = MARKS.get(key);

  if (kept == null) {
    kept = makeMark(key, (x, y) => readBarrierPixel(set, look, x, y));
    MARKS.set(key, kept);
  }
  return kept;
}

/** The mark a switch cell is laid with, made once */
export function findToggleMark(): CellMark {
  let kept = MARKS.get('toggle');

  if (kept == null) {
    kept = makeMark('toggle', readTogglePixel);
    MARKS.set('toggle', kept);
  }
  return kept;
}

const AMBER: Rgba = [236, 150, 60, 255];
const TEAL: Rgba = [62, 190, 188, 255];

function getSetColour(set: BarrierSet): Rgba {
  return set === 'a' ? AMBER : TEAL;
}

/** A colour lighter or darker by `shift`, alpha kept */
function shade(colour: Rgba, shift: number, alpha = colour[3]): Rgba {
  return [
    Math.max(0, Math.min(255, colour[0] + shift)),
    Math.max(0, Math.min(255, colour[1] + shift)),
    Math.max(0, Math.min(255, colour[2] + shift)),
    alpha,
  ];
}

/** One pixel of a barrier mark */
export function readBarrierPixel(set: BarrierSet, look: BarrierLook, x: number, y: number): Rgba {
  const colour = getSetColour(set);
  const rim = x <= 1 || y <= 1 || x >= 14 || y >= 14;

  if (look === 'open') {
    return rim ? shade(colour, 0, 120) : [0, 0, 0, 0];
  }
  if (x <= 1 || y <= 1) {
    return shade(colour, 50);
  }
  if (x >= 14 || y >= 14) {
    return shade(colour, -70);
  }
  // A cross of seams over the face reads as a built block
  return x === 7 || x === 8 || y === 7 || y === 8 ? shade(colour, -35) : colour;
}

/** One pixel of the switch mark */
export function readTogglePixel(x: number, y: number): Rgba {
  const reach = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);

  if (reach > 6.4) {
    return [0, 0, 0, 0];
  }
  if (reach > 5.2) {
    return [226, 226, 232, 255];
  }
  return x + y < 15 ? AMBER : TEAL;
}
