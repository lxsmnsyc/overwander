import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { BlockKind } from '../../../overworld/dungeon/doors/index';
import type { TilePainterSpec } from '../painters';
import { type Rgba, makeMark } from './ice';

/**
 * The hideout doors that are not puzzle rooms, drawn in code like the
 * other floor marks and laid by `board-floor.ts` (`findDoorMark`,
 * `findKeyMark`):
 * - a cut block is a bush, a smash block a cracked grey rock and a surf
 *   block a pool of water; a block the party clears is not drawn;
 * - a lock is a steel plate with a brass keyhole, and an open one is the
 *   faint outline of the plate on the floor;
 * - a key lying on the floor is a brass key, which goes once it is taken.
 */

export default function createDoorPainters(): TilePainterSpec[] {
  const none = (): void => undefined;

  return [
    { tile: FloorTile.Door, paint: none },
    { tile: FloorTile.Block, paint: none },
  ];
}

/** What a door cell shows */
export type DoorLook = BlockKind | 'lock' | 'unlocked';

const MARKS = new Map<string, CellMark>();

/** The mark a door cell is laid with, made once for each look */
export function findDoorMark(look: DoorLook): CellMark {
  const key = `door:${look}`;
  let kept = MARKS.get(key);

  if (kept == null) {
    kept = makeMark(key, (x, y) => readDoorPixel(look, x, y));
    MARKS.set(key, kept);
  }
  return kept;
}

/** The mark of a key lying on the floor, made once */
export function findKeyMark(): CellMark {
  let kept = MARKS.get('key');

  if (kept == null) {
    kept = makeMark('key', readKeyPixel);
    MARKS.set('key', kept);
  }
  return kept;
}

const CLEAR: Rgba = [0, 0, 0, 0];

/** How far a pixel's middle is from the cell's middle */
function measureReach(x: number, y: number): number {
  return Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
}

/** One pixel of a door mark */
export function readDoorPixel(look: DoorLook, x: number, y: number): Rgba {
  if (look === 'cut') {
    return readBushPixel(x, y);
  }
  if (look === 'smash') {
    return readRockPixel(x, y);
  }
  if (look === 'surf') {
    return readWaterPixel(x, y);
  }
  return readPlatePixel(look === 'unlocked', x, y);
}

function readBushPixel(x: number, y: number): Rgba {
  const reach = measureReach(x, y - 0.5);

  if (reach > 7.2) {
    return CLEAR;
  }
  if (reach > 6.2) {
    return [30, 82, 40, 255];
  }
  // Leaves in tufts, lit from the top left
  const tuft = (x * 3 + y * 5) % 7 === 0;

  if (x + y < 12) {
    return tuft ? [118, 196, 96, 255] : [84, 164, 70, 255];
  }
  return tuft ? [52, 122, 52, 255] : [40, 100, 46, 255];
}

function readRockPixel(x: number, y: number): Rgba {
  const reach = measureReach(x, y);

  if (reach > 7.2) {
    return CLEAR;
  }
  if (reach > 6.2) {
    return [60, 60, 70, 255];
  }
  // A crack down the face that a smash would follow
  const crack = Math.abs(x - 8 + (y - 8) * 0.6) < 0.7 && y > 3 && y < 13;

  if (crack) {
    return [44, 44, 54, 255];
  }
  return x + y < 14 ? [176, 176, 186, 255] : [128, 128, 140, 255];
}

function readWaterPixel(x: number, y: number): Rgba {
  if (x <= 1 || y <= 1 || x >= 14 || y >= 14) {
    return [130, 196, 240, 255];
  }
  // Rows of ripples, each shifted from the one above
  const ripple = (y % 4 === 1 && (x + y) % 6 < 3) || (y % 4 === 3 && (x + y) % 6 >= 3);

  return ripple ? [150, 214, 250, 255] : [56, 132, 214, 255];
}

function readPlatePixel(open: boolean, x: number, y: number): Rgba {
  const rim = x <= 1 || y <= 1 || x >= 14 || y >= 14;

  if (open) {
    return rim ? [196, 168, 90, 120] : CLEAR;
  }
  if (x <= 1 || y <= 1) {
    return [170, 176, 190, 255];
  }
  if (x >= 14 || y >= 14) {
    return [58, 62, 76, 255];
  }

  // The keyhole: a round head over a slot, in brass
  const head = Math.hypot(x + 0.5 - 8, y + 0.5 - 6.5) <= 2.3;
  const slot = x >= 7 && x <= 8 && y >= 7 && y <= 11;

  if (head || slot) {
    return [226, 184, 70, 255];
  }
  return x === 7 || x === 8 ? [92, 98, 114, 255] : [108, 114, 130, 255];
}

/** One pixel of the key mark: a ring, a shaft down the diagonal and two teeth */
export function readKeyPixel(x: number, y: number): Rgba {
  const gold: Rgba = [232, 190, 72, 255];
  const dark: Rgba = [140, 96, 24, 255];
  const ring = measureRing(x, y);
  const shaft = Math.abs(x - y) <= 1 && x >= 6 && x <= 13;
  const teeth = (x === 12 && y === 10) || (x === 10 && y === 12) || (x === 13 && y === 11);

  if (ring || shaft || teeth) {
    return x + y < 14 ? gold : dark;
  }
  return CLEAR;
}

function measureRing(x: number, y: number): boolean {
  const reach = Math.hypot(x + 0.5 - 5, y + 0.5 - 5);

  return reach <= 3.4 && reach >= 1.8;
}
