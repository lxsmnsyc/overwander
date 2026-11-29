import { FloorTile } from '../../../data/overworld/dungeon-floors';
import type { CellMark } from '../../../overworld/board/ground';
import type { TilePainterSpec } from '../painters';

/**
 * The boulder rooms' tiles. None of them is painted over the board:
 * the boulders stand as the board's own scenery, and the holes, switches
 * and barriers are laid into the floor itself as cell marks
 * (`board-floor.ts` asks `findBoulderMark` for each), so walls, boulders
 * and people are drawn over them and each stays inside its own cell.
 *
 * A mark is a 16-pixel picture in the terrain sheet's own scale:
 * - a hole is a dug pit, dark inside, its far inner wall lit and its near
 *   lip catching the light, its edge fading into the cave floor;
 * - a filled hole is a patch of broken stone level with the floor;
 * - a switch is a raised amber plate, sunk and green while a boulder
 *   holds it;
 * - a barrier is a slot across the floor that glows with a grid of
 *   light while it is shut.
 */

export default function createBoulderPainters(): TilePainterSpec[] {
  const none = (): void => undefined;

  return [
    { tile: FloorTile.Boulder, paint: none },
    { tile: FloorTile.Pit, paint: none },
    { tile: FloorTile.Switch, paint: none },
    { tile: FloorTile.Barrier, paint: none },
  ];
}

/** What a boulder room's floor tile shows now */
export type BoulderMarkLook =
  | 'pit'
  | 'pit-filled'
  | 'switch'
  | 'switch-held'
  | 'barrier-shut'
  | 'barrier-open';

const SIZE = 16;

type Rgba = readonly [number, number, number, number];

const MARKS = new Map<BoulderMarkLook, CellMark>();

/** The mark a boulder room's floor tile is laid with, made once */
export function findBoulderMark(look: BoulderMarkLook): CellMark {
  const kept = MARKS.get(look);

  if (kept != null) {
    return kept;
  }

  const art = document.createElement('canvas');

  art.width = SIZE;
  art.height = SIZE;

  const context = art.getContext('2d');

  if (context != null) {
    const image = context.createImageData(SIZE, SIZE);

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [red, green, blue, alpha] = readMarkPixel(look, x, y);
        const at = (y * SIZE + x) * 4;

        image.data[at] = red;
        image.data[at + 1] = green;
        image.data[at + 2] = blue;
        image.data[at + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
  }

  const mark: CellMark = { key: `boulders:${look}`, art };

  MARKS.set(look, mark);
  return mark;
}

const CLEAR: Rgba = [0, 0, 0, 0];

/** A fixed scatter for the rubble, the same on every filled hole */
function hashPixel(x: number, y: number): number {
  const mixed = Math.imul(x * 374_761_393 + y * 668_265_263, 1_274_126_177);

  return ((mixed ^ (mixed >>> 13)) >>> 0) % 7;
}

/** One pixel of a mark */
export function readMarkPixel(look: BoulderMarkLook, x: number, y: number): Rgba {
  if (look === 'pit' || look === 'pit-filled') {
    return readPitPixel(look === 'pit-filled', x, y);
  }
  if (look === 'switch' || look === 'switch-held') {
    return readSwitchPixel(look === 'switch-held', x, y);
  }
  return readBarrierPixel(look === 'barrier-shut', x, y);
}

/**
 * A pit, an ellipse a little wider than deep. Inside it, the far wall
 * shows for its top three rows and the rest is the dark; round it a
 * ring of earth, darker on the far side and catching light on the near
 * lip, then a faint shade that fades into the floor
 */
function readPitPixel(filled: boolean, x: number, y: number): Rgba {
  const middleX = 7.5;
  const middleY = 8;
  const wide = 5.6;
  const deep = 5;
  const dx = (x + 0.5 - middleX) / wide;
  const dy = (y + 0.5 - middleY) / deep;
  const reach = dx * dx + dy * dy;

  // Inside the mouth
  if (reach < 1) {
    if (filled) {
      const stone = hashPixel(x, y);

      if (stone < 2) {
        return [150, 140, 126, 255];
      }
      if (stone < 4) {
        return [96, 88, 78, 255];
      }
      return [120, 111, 99, 255];
    }

    // The far wall is lit near the top and falls away into the dark
    const top = middleY - deep * Math.sqrt(Math.max(0, 1 - dx * dx));
    const down = y + 0.5 - top;

    if (down < 1) {
      return [104, 84, 66, 255];
    }
    if (down < 2) {
      return [72, 57, 45, 255];
    }
    if (down < 3) {
      return [44, 35, 28, 255];
    }
    return [16, 12, 10, 255];
  }

  // The rim: dark on the far side, a bright lip on the near side
  if (reach < 1.45) {
    if (filled) {
      return [78, 70, 62, 235];
    }
    return dy > 0.2 ? [168, 154, 136, 235] : [58, 47, 38, 235];
  }

  // A faint shade round the rim, so the hole sits in the floor rather than on it
  if (reach < 2.1) {
    return [30, 24, 20, Math.round(90 * (2.1 - reach))];
  }
  return CLEAR;
}

/** A plate in a dark frame: raised and amber, or sunk and green under a boulder */
function readSwitchPixel(held: boolean, x: number, y: number): Rgba {
  const inside = x >= 3 && x <= 12 && y >= 3 && y <= 12;
  const frame = x >= 2 && x <= 13 && y >= 2 && y <= 13;

  if (!frame) {
    // The plate's shadow on the floor, down and to the right
    return x === 14 && y >= 3 && y <= 14 ? [20, 18, 22, 110] : CLEAR;
  }
  if (!inside) {
    return [42, 38, 48, 255];
  }

  // Lit from the top left when raised; sunk, the frame's top edge shades it instead
  const edgeTop = y === 3 || x === 3;
  const edgeBottom = y === 12 || x === 12;
  const face: Rgba = held ? [86, 178, 112, 255] : [217, 164, 65, 255];

  if (held ? edgeTop : edgeBottom) {
    return held ? [42, 102, 62, 255] : [150, 108, 36, 255];
  }
  if (held ? edgeBottom : edgeTop) {
    return held ? [134, 214, 156, 255] : [246, 214, 140, 255];
  }
  if ((x === 7 || x === 8) && (y === 7 || y === 8)) {
    return held ? [56, 128, 80, 255] : [176, 126, 44, 255];
  }
  return face;
}

/** A slot across the floor, and while shut a grid of light standing in it */
function readBarrierPixel(shut: boolean, x: number, y: number): Rgba {
  const slot = y === 7 || y === 8;
  const edge = y === 6 || y === 9;

  if (!shut) {
    if (slot) {
      return [34, 31, 38, 255];
    }
    return edge ? [92, 86, 96, 200] : CLEAR;
  }
  if (slot) {
    return x % 3 === 0 ? [222, 244, 255, 255] : [96, 186, 248, 255];
  }

  // The light fades up and down the cell from the slot
  const away = Math.abs(y + 0.5 - 8);

  if (away > 6.5) {
    return CLEAR;
  }

  const alpha = Math.round(220 * (1 - away / 7));

  return x % 3 === 0 ? [200, 236, 255, alpha] : [96, 186, 248, Math.round(alpha * 0.7)];
}
