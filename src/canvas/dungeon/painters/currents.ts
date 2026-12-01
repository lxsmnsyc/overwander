import { type Direction, FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The current rooms' tiles. Neither is painted over the board: each is
 * laid into the floor as a cell mark (`board-floor.ts` asks
 * `findCurrentMark` for each current cell, one for each way it flows, and
 * `findSandbarMark` for each sandbar):
 * - a current is blue water with rows of pale foam bent into chevrons that
 *   point the way it flows, with no bank, so neighbours join into streams;
 * - a sandbar is a pale sand bank standing out of the same water, with a
 *   wet rim, the only footing besides the doorways.
 * Rock in the water is the board's own wall.
 */

export default function createCurrentPainters(): TilePainterSpec[] {
  return [
    { tile: FloorTile.Current, paint: () => undefined },
    { tile: FloorTile.Sandbar, paint: () => undefined },
  ];
}

const CURRENTS = new Map<Direction, CellMark>();

/** The mark a current cell is laid with, made once for each way */
export function findCurrentMark(direction: Direction): CellMark {
  const kept = CURRENTS.get(direction);

  if (kept != null) {
    return kept;
  }

  const made = makeMark(`current:${direction}`, (x, y) => readCurrentPixel(direction, x, y));

  CURRENTS.set(direction, made);
  return made;
}

/** A pixel turned into the frame where the current flows north */
function turnToNorth(direction: Direction, x: number, y: number): [number, number] {
  if (direction === 1) {
    return [y, 15 - x];
  }
  if (direction === 2) {
    return [15 - x, 15 - y];
  }
  return direction === 3 ? [15 - y, x] : [x, y];
}

/** One pixel of a current mark */
export function readCurrentPixel(direction: Direction, x: number, y: number): Rgba {
  const [across, down] = turnToNorth(direction, x, y);

  // Foam in chevrons pointing north, spaced 8 pixels along the flow
  const band = (down + Math.abs(across - 7.5) * 0.9 + 16) % 8;

  if (band < 1.6) {
    return [214, 240, 252, 255];
  }
  return band < 3.4 ? [70, 150, 206, 255] : [46, 118, 180, 255];
}

let SANDBAR_MARK: CellMark | null = null;

/** The mark a sandbar cell is laid with, made once */
export function findSandbarMark(): CellMark {
  SANDBAR_MARK ??= makeMark('sandbar', readSandbarPixel);
  return SANDBAR_MARK;
}

/** One pixel of a sandbar: a sand bank in the water, a wet rim round it and a few darker grains */
export function readSandbarPixel(x: number, y: number): Rgba {
  const out = Math.hypot(x - 7.5, y - 7.5);

  // The water round the bank
  if (out > 7.4) {
    return [46, 118, 180, 255];
  }
  if (out > 6.2) {
    return [196, 176, 128, 255];
  }
  return (x * 3 + y * 5) % 11 === 0 ? [206, 178, 112, 255] : [238, 218, 164, 255];
}
