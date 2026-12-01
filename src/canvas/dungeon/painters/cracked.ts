import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The thin ice rooms' tiles. Like ice, they are laid into the floor as
 * cell marks (`board-floor.ts` asks `findCrackedMark` for each thin ice
 * cell and for a shut exit):
 * - a whole tile is a pane of pale blue ice with a fine crack running across it;
 * - a broken tile is a ragged hole, dark water inside, its edge lit;
 * - a shut exit is a dark plate with a bar across it, laid over the exit
 *   doorway until every tile has cracked.
 */

export default function createCrackedPainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Cracked, paint: () => undefined }];
}

/** What a cracked room's floor tile shows now */
export type CrackedMarkLook = 'whole' | 'broken' | 'sealed';

const MARKS = new Map<CrackedMarkLook, CellMark>();

/** The mark a cracked cell is laid with, made once */
export function findCrackedMark(look: CrackedMarkLook): CellMark {
  const kept = MARKS.get(look);

  if (kept != null) {
    return kept;
  }

  const made = makeMark(`cracked:${look}`, (x, y) =>
    look === 'sealed' ? readSealedPixel(x, y) : readCrackedPixel(look === 'broken', x, y),
  );

  MARKS.set(look, made);
  return made;
}

const CLEAR: Rgba = [0, 0, 0, 0];

/** Where the crack of a whole tile runs: a kinked line from the top left to the bottom right */
function isCrackAt(x: number, y: number): boolean {
  const line = Math.round(x * 0.9 + 1 + (x > 7 ? -2 : 0));

  return y === line || (x === 7 && y >= 6 && y <= 8) || (x === 4 && y === 8);
}

/** One pixel of a cracked mark */
export function readCrackedPixel(broken: boolean, x: number, y: number): Rgba {
  const dx = x + 0.5 - 8;
  const dy = y + 0.5 - 8;
  // A ragged ring: the reach shifts with the angle's quadrant
  const reach = Math.hypot(dx, dy) + ((x * 3 + y * 5) % 3) * 0.45;

  if (broken) {
    if (reach < 5.2) {
      return dy < -1 ? [26, 52, 78, 255] : [10, 24, 42, 255];
    }
    if (reach < 6.4) {
      return dy > 0 ? [196, 226, 238, 235] : [70, 104, 130, 235];
    }
    return CLEAR;
  }
  if (x === 0 || y === 0) {
    return [226, 242, 248, 240];
  }
  if (x === 15 || y === 15) {
    return [112, 150, 176, 240];
  }
  if (isCrackAt(x, y)) {
    return [58, 92, 122, 255];
  }
  return [178, 212, 228, 235];
}

/** One pixel of the plate over a shut exit: a dark slab with a lit rim and a bar across it */
export function readSealedPixel(x: number, y: number): Rgba {
  if (x === 0 || y === 0) {
    return [150, 160, 176, 255];
  }
  if (x === 15 || y === 15) {
    return [30, 34, 44, 255];
  }
  if (y >= 7 && y <= 8 && x >= 2 && x <= 13) {
    return [190, 198, 210, 255];
  }
  return [66, 74, 90, 255];
}
