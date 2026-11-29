import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';

/**
 * The ice rooms' tile. Ice is not painted over the board: it is laid
 * into the floor as a cell mark (`board-floor.ts` asks `findIceMark`
 * for each ice cell), so rocks, walls and people are drawn over it and
 * each stays inside its own cell.
 *
 * The mark is a 16-pixel pane of pale blue ice in the terrain sheet's
 * own scale: a lighter face, a bright rim along its top and left, a
 * shade along its bottom and right, and a few glints that fall along the
 * diagonal, the same on every cell.
 */

export default function createIcePainters(): TilePainterSpec[] {
  return [{ tile: FloorTile.Ice, paint: () => undefined }];
}

export const MARK_SIZE = 16;

export type Rgba = readonly [number, number, number, number];

/** A mark drawn pixel by pixel from `read`, named by `key` */
export function makeMark(key: string, read: (x: number, y: number) => Rgba): CellMark {
  const art = document.createElement('canvas');

  art.width = MARK_SIZE;
  art.height = MARK_SIZE;

  const context = art.getContext('2d');

  if (context != null) {
    const image = context.createImageData(MARK_SIZE, MARK_SIZE);

    for (let y = 0; y < MARK_SIZE; y++) {
      for (let x = 0; x < MARK_SIZE; x++) {
        const [red, green, blue, alpha] = read(x, y);
        const at = (y * MARK_SIZE + x) * 4;

        image.data[at] = red;
        image.data[at + 1] = green;
        image.data[at + 2] = blue;
        image.data[at + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
  }
  return { key, art };
}

let mark: CellMark | null = null;

/** The mark an ice cell is laid with, made once */
export function findIceMark(): CellMark {
  mark ??= makeMark('ice', readIcePixel);
  return mark;
}

/** One pixel of the ice mark */
export function readIcePixel(x: number, y: number): Rgba {
  // A shade down the bottom and right edges, a bright rim along the top and left
  if (y === MARK_SIZE - 1 || x === MARK_SIZE - 1) {
    return [120, 164, 206, 230];
  }
  if (y === 0 || x === 0) {
    return [236, 248, 255, 235];
  }

  // Glints along two diagonals, a long one and a short one
  const across = x + y;

  if (across === 9 || across === 10) {
    return [255, 255, 255, 215];
  }
  if (across === 20 && x > 8) {
    return [246, 252, 255, 190];
  }
  return [182, 220, 244, 205];
}
