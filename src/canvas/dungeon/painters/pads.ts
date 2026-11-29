import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The warp pad rooms' tile. A pad is laid into the floor as a cell mark
 * (`board-floor.ts` asks `findPadMark` for each pad), so rocks, walls and
 * people are drawn over it. The mark is a round platform in the terrain
 * sheet's own scale: a bright violet rim, a dark violet face and a
 * swirl of four lighter arms turning round its middle.
 */

export default function createPadPainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Pad, paint: () => undefined }];
}

let mark: CellMark | null = null;

/** The mark a pad cell is laid with, made once */
export function findPadMark(): CellMark {
  mark ??= makeMark('pad', readPadPixel);
  return mark;
}

const CLEAR: Rgba = [0, 0, 0, 0];

/** One pixel of the pad mark */
export function readPadPixel(x: number, y: number): Rgba {
  const dx = x + 0.5 - 8;
  const dy = y + 0.5 - 8;
  const reach = Math.hypot(dx, dy);

  if (reach > 7.2) {
    return CLEAR;
  }
  if (reach > 6) {
    return [196, 154, 255, 255];
  }

  // Four arms that curl as they go out from the middle
  const turn = Math.atan2(dy, dx) + reach * 0.55;
  const arm = Math.floor(((turn + Math.PI) / (Math.PI / 2)) * 2) % 2 === 0;

  return arm ? [150, 112, 220, 240] : [64, 44, 120, 240];
}
