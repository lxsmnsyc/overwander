import { type Direction, FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The conveyor rooms' tile. A belt cell is laid into the floor as a cell
 * mark, one for each way it points (`board-floor.ts` asks
 * `findArrowMark` for each arrow cell): a dark steel plate with a lit
 * rim and an amber arrow on it, drawn in code and turned to its way. A
 * spinner is a violet disc with a pale arrow, one mark for each way it
 * points, so it repaints when the walker turns it. A stop is a rust
 * plate with a pale square set in it, which no arrow's colours share.
 */

export default function createConveyorPainters(): TilePainterSpec[] {
  return [
    { tile: FloorTile.Arrow, paint: () => undefined },
    { tile: FloorTile.Spinner, paint: () => undefined },
    { tile: FloorTile.Stop, paint: () => undefined },
  ];
}

const MARKS = new Map<Direction, CellMark>();

/** The mark an arrow cell is laid with, made once for each way */
export function findArrowMark(direction: Direction): CellMark {
  const kept = MARKS.get(direction);

  if (kept != null) {
    return kept;
  }

  const made = makeMark(`arrow:${direction}`, (x, y) => readArrowPixel(direction, x, y));

  MARKS.set(direction, made);
  return made;
}

/** A pixel turned into the frame where the arrow points north */
function turnToNorth(direction: Direction, x: number, y: number): [number, number] {
  if (direction === 1) {
    return [y, 15 - x];
  }
  if (direction === 2) {
    return [15 - x, 15 - y];
  }
  return direction === 3 ? [15 - y, x] : [x, y];
}

/** One pixel of an arrow mark */
export function readArrowPixel(direction: Direction, x: number, y: number): Rgba {
  const [across, down] = turnToNorth(direction, x, y);

  if (x === 0 || y === 0 || x === 15 || y === 15) {
    return [112, 118, 132, 255];
  }

  // The head is a triangle with its tip at the top, the shaft a bar below it
  const head = down >= 2 && down <= 8 && Math.abs(across - 7.5) <= (down - 1.5) * 0.85;
  const shaft = down > 8 && down <= 13 && across >= 6 && across <= 9;

  if (head || shaft) {
    return [250, 196, 60, 255];
  }
  return [52, 56, 68, 255];
}

const SPINNERS = new Map<Direction, CellMark>();

/** The mark a spinner cell is laid with while it points `direction`, made once for each way */
export function findSpinnerMark(direction: Direction): CellMark {
  const kept = SPINNERS.get(direction);

  if (kept != null) {
    return kept;
  }

  const made = makeMark(`spinner:${direction}`, (x, y) => readSpinnerPixel(direction, x, y));

  SPINNERS.set(direction, made);
  return made;
}

/** One pixel of a spinner mark: a disc on the floor, with an arrow turned to its way */
export function readSpinnerPixel(direction: Direction, x: number, y: number): Rgba {
  const [across, down] = turnToNorth(direction, x, y);
  const out = Math.hypot(x - 7.5, y - 7.5);

  if (out > 7.2) {
    return [0, 0, 0, 0];
  }
  if (out > 6) {
    return [150, 120, 210, 255];
  }

  const head = down >= 3 && down <= 8 && Math.abs(across - 7.5) <= (down - 2.5) * 0.85;
  const shaft = down > 8 && down <= 12 && across >= 6 && across <= 9;

  if (head || shaft) {
    return [244, 240, 255, 255];
  }
  return [78, 56, 128, 255];
}

let STOP_MARK: CellMark | null = null;

/** The mark a stop cell is laid with, made once */
export function findStopMark(): CellMark {
  STOP_MARK ??= makeMark('stop', readStopPixel);
  return STOP_MARK;
}

/** One pixel of a stop mark: a rust plate with a lit rim and a pale square at its centre */
export function readStopPixel(x: number, y: number): Rgba {
  if (x === 0 || y === 0 || x === 15 || y === 15) {
    return [96, 48, 40, 255];
  }
  if (x >= 5 && x <= 10 && y >= 5 && y <= 10) {
    return [246, 232, 214, 255];
  }
  if (x === 1 || y === 1) {
    return [210, 118, 96, 255];
  }
  return [172, 82, 64, 255];
}
