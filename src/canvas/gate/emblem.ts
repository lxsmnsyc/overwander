import { getEmblemInks, paintEmblemIcon } from './emblems';
import type { GateEmblemPart } from './parts';
import type { GateEmblem } from './registry';

/**
 * The emblem's medallion round the style's icon, or round the padlock.
 *
 * Both renderers paint the emblem into a small canvas and show that: the
 * scene as a texture on a quad that faces the camera, the fallback as a
 * picture. The disc and rim are drawn a pixel at a time with no smoothing,
 * like the sprites around them; the icon in the middle is stroked from
 * `emblems.ts`, as the interface's icons are.
 */

/** How many pixels across the medallion is painted at */
export const MEDALLION_PIXELS = 44;

/** How many pixels across the art inside the medallion is */
const ART_PIXELS = 26;

/** Fill every pixel whose middle is inside a circle round the medallion's middle */
function fillDisc(target: CanvasRenderingContext2D, radius: number, colour: string): void {
  const middle = MEDALLION_PIXELS / 2;

  target.fillStyle = colour;
  for (let y = 0; y < MEDALLION_PIXELS; y += 1) {
    for (let x = 0; x < MEDALLION_PIXELS; x += 1) {
      if (Math.hypot(x + 0.5 - middle, y + 0.5 - middle) <= radius) {
        target.fillRect(x, y, 1, 1);
      }
    }
  }
}

/** Clear every pixel whose middle is inside a circle round the medallion's middle */
function clearDisc(target: CanvasRenderingContext2D, radius: number): void {
  const middle = MEDALLION_PIXELS / 2;

  for (let y = 0; y < MEDALLION_PIXELS; y += 1) {
    for (let x = 0; x < MEDALLION_PIXELS; x += 1) {
      if (Math.hypot(x + 0.5 - middle, y + 0.5 - middle) <= radius) {
        target.clearRect(x, y, 1, 1);
      }
    }
  }
}

/** Every pixel of a canvas turned to its own grey */
function greyOut(target: CanvasRenderingContext2D): void {
  const pixels = target.getImageData(0, 0, MEDALLION_PIXELS, MEDALLION_PIXELS);
  const data = pixels.data;

  for (let at = 0; at < data.length; at += 4) {
    const grey = Math.round(data[at] * 0.3 + data[at + 1] * 0.59 + data[at + 2] * 0.11);

    data[at] = grey;
    data[at + 1] = grey;
    data[at + 2] = grey;
  }
  target.putImageData(pixels, 0, 0);
}

/**
 * Paint the whole medallion for one emblem part into `target`, which is
 * `MEDALLION_PIXELS` square
 */
export function paintMedallion(
  target: CanvasRenderingContext2D,
  part: GateEmblemPart,
  art: GateEmblem,
  trim: string,
): void {
  target.clearRect(0, 0, MEDALLION_PIXELS, MEDALLION_PIXELS);
  target.imageSmoothingEnabled = false;

  // The ring of light with a gap inside it, then the rim, then the disc
  if (part.glow != null) {
    fillDisc(target, 22, part.glow);
    clearDisc(target, 21);
  }
  fillDisc(target, 20, part.rim);
  fillDisc(target, 18.5, part.back);

  // The art in a square of its own, set in the middle
  const square = document.createElement('canvas');

  square.width = ART_PIXELS;
  square.height = ART_PIXELS;

  const paint = square.getContext('2d');

  if (paint != null) {
    paint.imageSmoothingEnabled = false;
    if (part.art === 'padlock') {
      const { ink, shadow } = getEmblemInks(trim, part.grey);

      paintEmblemIcon(paint, 'padlock', ART_PIXELS, ink, shadow);
    } else {
      art(paint, ART_PIXELS, trim, part.grey);
    }
    const inset = (MEDALLION_PIXELS - ART_PIXELS) / 2;

    target.drawImage(square, inset, inset);
  }

  // A cleared gate's medallion goes grey as a whole
  if (part.grey) {
    greyOut(target);
  }
}
