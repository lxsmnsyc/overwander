import { CELL, SPRITE_STANDS, pictureWidth } from './overworld/metrics';

/**
 * The grid an effect is drawn on, one texel per sprite pixel, so an
 * effect is as blocky as the sprites beside it. Lengths are device
 * pixels of the canvas's backing store.
 */
export interface PixelGrid {
  /** Device pixels one texel spans. At least 1, may be fractional */
  size: number;
  /** Where a texel edge falls, in device pixels from the canvas's top left, in [0, size) */
  originX: number;
  originY: number;
}

/** One texel per device pixel: the look every surface had before the grid */
export const IDENTITY_GRID: PixelGrid = Object.freeze({ size: 1, originX: 0, originY: 0 });

/** `value` brought into [0, size), for a negative value too */
function wrapOrigin(value: number, size: number): number {
  const wrapped = value % size;

  return wrapped < 0 ? wrapped + size : wrapped;
}

/**
 * A grid from the drawn size of one sprite pixel and the drawing's
 * origin, both in CSS pixels, and the canvas's pixel ratio. A sprite
 * pixel that has not laid out yet (zero, negative or not a number)
 * answers the identity grid.
 */
export function createPixelGrid(
  pixel: number,
  origin: { x: number; y: number },
  ratio: number,
): PixelGrid {
  const drawn = pixel * ratio;

  if (!(drawn > 0) || !Number.isFinite(drawn)) {
    return IDENTITY_GRID;
  }

  // Never finer than the screen, and left fractional: a sprite drawn
  // nearest-filtered at a fractional scale has texels of alternating
  // widths already, and the grid matches them
  const size = Math.max(1, drawn);

  return {
    size,
    originX: wrapOrigin(origin.x * ratio, size),
    originY: wrapOrigin(origin.y * ratio, size),
  };
}

/**
 * The battle field's grid. `frontPixel` is drawing units per sheet
 * pixel of a size-1 species at the front slot, and `stage` the field's
 * transform from drawing units to CSS pixels.
 */
export function getBattleGrid(
  frontPixel: number,
  stage: { scale: number; offsetX: number; offsetY: number },
  ratio: number,
): PixelGrid {
  return createPixelGrid(frontPixel * stage.scale, { x: stage.offsetX, y: stage.offsetY }, ratio);
}

/**
 * The board's grid for the view in hand. `width` is the fitted
 * picture's width and `origin` the board's centre, both in CSS pixels.
 * The reference is a size-1 species on the middle row, where the
 * perspective scale is 1 on either board.
 */
export function getBoardGrid(
  width: number,
  origin: { x: number; y: number },
  ratio: number,
): PixelGrid {
  // `pictureWidth` reads `boardView()`, so the flat and the laid-back
  // board each answer with their own span
  const magnify = width / pictureWidth();

  return createPixelGrid((CELL * magnify) / SPRITE_STANDS, origin, ratio);
}

/** The middle of a fitted picture, in CSS pixels: the origin `getBoardGrid` takes */
export function getPictureMiddle(picture: {
  x: number;
  y: number;
  width: number;
  height: number;
}): { x: number; y: number } {
  return { x: picture.x + picture.width / 2, y: picture.y + picture.height / 2 };
}

/** The centre of the texel holding a device-pixel point */
export function snapToGrid(grid: PixelGrid, x: number, y: number): [number, number] {
  const column = Math.floor((x - grid.originX) / grid.size);
  const row = Math.floor((y - grid.originY) / grid.size);

  return [grid.originX + (column + 0.5) * grid.size, grid.originY + (row + 0.5) * grid.size];
}

/** How many texels cover a device-pixel area, rounded up: the size of an offscreen buffer drawn at the grid */
export function bufferSize(
  grid: PixelGrid,
  width: number,
  height: number,
): { width: number; height: number } {
  return {
    width: Math.max(0, Math.ceil(width / grid.size)),
    height: Math.max(0, Math.ceil(height / grid.size)),
  };
}
