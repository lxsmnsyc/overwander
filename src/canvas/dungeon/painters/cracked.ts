import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The cracked rooms' tile. Like ice, it is laid into the floor as a
 * cell mark (`board-floor.ts` asks `findCrackedMark` for each cracked
 * cell), whole until the walker steps off it and a hole after:
 * - a whole tile is a pale slab with a dark crack running across it;
 * - a broken tile is a ragged hole, dark inside, its edge lit.
 */

export default function createCrackedPainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Cracked, paint: () => undefined }];
}

/** What a cracked room's floor tile shows now */
export type CrackedMarkLook = 'whole' | 'broken';

const MARKS = new Map<CrackedMarkLook, CellMark>();

/** The mark a cracked cell is laid with, made once */
export function findCrackedMark(look: CrackedMarkLook): CellMark {
  const kept = MARKS.get(look);

  if (kept != null) {
    return kept;
  }

  const made = makeMark(`cracked:${look}`, (x, y) => readCrackedPixel(look === 'broken', x, y));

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
      return dy < -1 ? [60, 48, 40, 255] : [14, 11, 9, 255];
    }
    if (reach < 6.4) {
      return dy > 0 ? [170, 156, 138, 235] : [64, 54, 46, 235];
    }
    return CLEAR;
  }
  if (x === 0 || y === 0) {
    return [214, 202, 182, 240];
  }
  if (x === 15 || y === 15) {
    return [120, 108, 94, 240];
  }
  if (isCrackAt(x, y)) {
    return [44, 36, 30, 255];
  }
  return [172, 160, 142, 235];
}
