import type { Painter, QuadBlend, QuadPoint } from '../gl/quad-batch';
import type { PixelGrid } from '../pixel-grid';

/**
 * The board's grid as the sky draws on it. The batch takes CSS pixels
 * and the grid is in device pixels, so the two are carried together.
 */
export interface SkyPixels {
  grid: PixelGrid;
  ratio: number;
}

/** The grid in the batch's CSS pixels: one texel's size and where a texel edge falls */
export interface SkyTexel {
  size: number;
  originX: number;
  originY: number;
}

/** A field laid over the screen on the grid: its texel count and where its top left texel starts */
export interface SkyField {
  wide: number;
  tall: number;
  left: number;
  top: number;
  size: number;
}

export function getSkyTexel(pixels: SkyPixels): SkyTexel {
  return {
    size: pixels.grid.size / pixels.ratio,
    originX: pixels.grid.originX / pixels.ratio,
    originY: pixels.grid.originY / pixels.ratio,
  };
}

/**
 * The field that covers a `width` by `height` screen one texel per
 * grid texel. It starts a texel before the first edge on the screen, so
 * its texels fall on the grid's and none of the screen is left bare
 */
export function getSkyField(texel: SkyTexel, width: number, height: number): SkyField {
  const left = texel.originX - texel.size;
  const top = texel.originY - texel.size;

  return {
    wide: Math.max(1, Math.ceil((width - left) / texel.size)),
    tall: Math.max(1, Math.ceil((height - top) / texel.size)),
    left,
    top,
    size: texel.size,
  };
}

/** The four corners of `wide` by `tall` texels from texel `column`, `row` */
function getTexelCorners(
  texel: SkyTexel,
  column: number,
  row: number,
  wide: number,
  tall: number,
): QuadPoint[] {
  const left = texel.originX + column * texel.size;
  const top = texel.originY + row * texel.size;
  const right = left + wide * texel.size;
  const bottom = top + tall * texel.size;

  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/** How many texels a length is, rounded, and never fewer than one */
export function countTexels(texel: SkyTexel, length: number): number {
  return Math.max(1, Math.round(length / texel.size));
}

/**
 * The corners of a square drop `across` wide around a point, as whole
 * texels on the grid: at least one texel, centred as near the point as
 * the grid allows
 */
export function getTexelSquare(texel: SkyTexel, x: number, y: number, across: number): QuadPoint[] {
  const count = countTexels(texel, across);
  const column = Math.round((x - texel.originX) / texel.size - count / 2);
  const row = Math.round((y - texel.originY) / texel.size - count / 2);

  return getTexelCorners(texel, column, row, count, count);
}

/**
 * A streak from one point to another, drawn as runs of whole texels.
 *
 * The streak is walked along its longer axis a texel at a time, and the
 * texels that fall in one column (or row) one after another are one
 * block, so a steep rain drop is one or two blocks, not one per texel
 */
export function batchTexelLine(
  batch: Painter,
  texel: SkyTexel,
  colour: string,
  from: QuadPoint,
  to: QuadPoint,
  wide: number,
  alpha: number,
  blend?: QuadBlend,
): void {
  const thick = countTexels(texel, wide);
  const back = Math.floor((thick - 1) / 2);
  const startU = (from.x - texel.originX) / texel.size;
  const startV = (from.y - texel.originY) / texel.size;
  const endU = (to.x - texel.originX) / texel.size;
  const endV = (to.y - texel.originY) / texel.size;
  const steep = Math.abs(endV - startV) >= Math.abs(endU - startU);

  // Along the long axis (a), across it (b)
  const a0 = steep ? startV : startU;
  const a1 = steep ? endV : endU;
  const b0 = steep ? startU : startV;
  const b1 = steep ? endU : endV;
  const first = Math.floor(Math.min(a0, a1));
  const last = Math.floor(Math.max(a0, a1));
  const slope = a1 === a0 ? 0 : (b1 - b0) / (a1 - a0);
  let runFrom = first;
  let runAt = Math.floor(b0 + (first + 0.5 - a0) * slope);

  // Each texel along the streak joins the run before it while it stays in the same column or row
  for (let at = first + 1; at <= last + 1; at++) {
    const across = at <= last ? Math.floor(b0 + (at + 0.5 - a0) * slope) : Number.NaN;

    if (across === runAt) {
      continue;
    }
    const length = at - runFrom;

    batch.solid(
      colour,
      steep
        ? getTexelCorners(texel, runAt - back, runFrom, thick, length)
        : getTexelCorners(texel, runFrom, runAt - back, length, thick),
      alpha,
      blend,
    );
    runFrom = at;
    runAt = across;
  }
}

/** A round flake drawn `count` texels across, one canvas pixel per texel, by its size */
const flakes = new Map<number, HTMLCanvasElement | null>();

/** The largest flake baked, in texels: a bigger one is this one stamped larger */
const FLAKE_LIMIT = 16;

/**
 * A round flake `count` texels across, one canvas pixel per texel, white
 * for the batch to tint. A texel is in it when its middle is inside the
 * circle, so one or two texels across is a solid square
 */
export function getTexelFlake(count: number): HTMLCanvasElement | null {
  const across = Math.min(FLAKE_LIMIT, Math.max(1, Math.round(count)));
  const held = flakes.get(across);

  if (held !== undefined) {
    return held;
  }
  const canvas = document.createElement('canvas');

  canvas.width = across;
  canvas.height = across;

  const context = canvas.getContext('2d');

  if (context == null) {
    flakes.set(across, null);
    return null;
  }

  // Each texel whose middle is inside the circle, or all of them for the smallest flakes
  const middle = across / 2;
  const reach = across <= 2 ? Number.POSITIVE_INFINITY : (middle + 0.25) ** 2;

  context.fillStyle = '#ffffff';
  for (let row = 0; row < across; row++) {
    for (let column = 0; column < across; column++) {
      if ((column + 0.5 - middle) ** 2 + (row + 0.5 - middle) ** 2 <= reach) {
        context.fillRect(column, row, 1, 1);
      }
    }
  }
  flakes.set(across, canvas);
  return canvas;
}
