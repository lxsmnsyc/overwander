import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The barrier rooms' tiles, drawn in code like the conveyor arrows and
 * laid into the floor as cell marks (`board-floor.ts` asks
 * `findBarrierMark` and `findButtonMark`). The A set is red and the B
 * set is blue:
 * - a shut barrier is a solid block with a lit top and left edge and a
 *   shaded bottom and right one;
 * - an open barrier is only the faint outline of the block on the floor;
 * - a button is a round plate in its set's colour: raised and lit while
 *   the set is shut (stepping on it opens the set), sunk and dim while the
 *   set is open (stepping on it does nothing).
 */

export default function createBarrierPainters(): TilePainterSpec[] {
  const none = (): void => undefined;

  return [
    { tile: FloorTile.BarrierA, paint: none },
    { tile: FloorTile.BarrierB, paint: none },
    { tile: FloorTile.ButtonA, paint: none },
    { tile: FloorTile.ButtonB, paint: none },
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

/** Whether a button can be pressed: a button of the set that is shut, pressed once its set is open */
export type ButtonLook = 'live' | 'pressed';

/** The mark a button cell is laid with, made once for each set and look */
export function findButtonMark(set: BarrierSet, look: ButtonLook): CellMark {
  const key = `button:${set}:${look}`;
  let kept = MARKS.get(key);

  if (kept == null) {
    kept = makeMark(key, (x, y) => readButtonPixel(set, look, x, y));
    MARKS.set(key, kept);
  }
  return kept;
}

const RED: Rgba = [226, 76, 76, 255];
const BLUE: Rgba = [70, 124, 226, 255];

function getSetColour(set: BarrierSet): Rgba {
  return set === 'a' ? RED : BLUE;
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

/** One pixel of a button mark */
export function readButtonPixel(set: BarrierSet, look: ButtonLook, x: number, y: number): Rgba {
  const colour = getSetColour(set);
  const reach = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);

  if (reach > 6.4) {
    return [0, 0, 0, 0];
  }
  if (look === 'pressed') {
    // Sunk: a dim plate in a dark ring, the lit highlight gone
    return reach > 5.2 ? [60, 56, 66, 255] : shade(colour, -90);
  }
  if (reach > 5.2) {
    return [226, 226, 232, 255];
  }
  // Raised: lit toward the top left, shaded toward the bottom right
  return x + y < 15 ? shade(colour, 40) : colour;
}
