import { getEmblemInks, paintEmblemIcon } from './emblems';
import type { GateEmblemPart } from './parts';
import type { GateEmblem } from './registry';

/**
 * The emblem as a hologram floating over the frame: the style's icon, or
 * the padlock, drawn in light with no plate behind it.
 *
 * Both renderers paint the hologram into a small canvas and show that: the
 * scene as a texture on a quad that faces the camera, the fallback as a
 * picture. The art is painted first as the registered icon (`emblems.ts`),
 * and only its light is kept: the stroke's dark shadow drops out. That
 * light is then laid down as lines of `ink` in a haze of the trim, every
 * third row dimmed for the scanlines, all of it at the part's strength.
 */

/** How many pixels across the hologram is painted at */
export const HOLOGRAM_PIXELS = 44;

/** How many pixels across the art inside it is */
const ART_PIXELS = 34;

/** How far the haze reaches past the lines, in pixels */
const HAZE_REACH = 2;

/** How solid the haze is next to a line, before the part's strength */
const HAZE_ALPHA = 0.5;

/** Every this many rows one is a scanline, drawn at `SCANLINE_ALPHA` */
const SCANLINE_EVERY = 3;
const SCANLINE_ALPHA = 0.45;

/** Read `#rrggbb` as its three channels */
function readHex(colour: string): [number, number, number] {
  const value = Number.parseInt(colour.slice(1), 16);

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/**
 * How much of each pixel of the art is light, 0 to 1, over the whole
 * hologram square: the art's alpha, scaled by how bright it is, so the
 * stroke stays and its dark shadow does not
 */
function readLight(art: ImageData): Float32Array {
  const light = new Float32Array(HOLOGRAM_PIXELS * HOLOGRAM_PIXELS);
  const inset = (HOLOGRAM_PIXELS - ART_PIXELS) / 2;
  const data = art.data;

  for (let y = 0; y < ART_PIXELS; y += 1) {
    for (let x = 0; x < ART_PIXELS; x += 1) {
      const at = (y * ART_PIXELS + x) * 4;
      const bright = (data[at] * 0.3 + data[at + 1] * 0.59 + data[at + 2] * 0.11) / 255;

      light[(y + inset) * HOLOGRAM_PIXELS + x + inset] =
        (data[at + 3] / 255) * Math.max(0, (bright - 0.5) * 2);
    }
  }
  return light;
}

/** How near one pixel is to a line, 1 on it and falling to 0 at `HAZE_REACH` past it */
function readNearness(light: Float32Array, x: number, y: number): number {
  let near = 0;

  for (
    let sy = Math.max(0, y - HAZE_REACH);
    sy <= Math.min(HOLOGRAM_PIXELS - 1, y + HAZE_REACH);
    sy += 1
  ) {
    for (
      let sx = Math.max(0, x - HAZE_REACH);
      sx <= Math.min(HOLOGRAM_PIXELS - 1, x + HAZE_REACH);
      sx += 1
    ) {
      const fall = 1 - Math.hypot(sx - x, sy - y) / (HAZE_REACH + 1);

      near = Math.max(near, light[sy * HOLOGRAM_PIXELS + sx] * fall);
    }
  }
  return near;
}

/** The haze round the lines, for every pixel of the hologram */
function spreadHaze(light: Float32Array): Float32Array {
  const haze = new Float32Array(light.length);

  for (let y = 0; y < HOLOGRAM_PIXELS; y += 1) {
    for (let x = 0; x < HOLOGRAM_PIXELS; x += 1) {
      haze[y * HOLOGRAM_PIXELS + x] = readNearness(light, x, y);
    }
  }
  return haze;
}

/**
 * Paint the whole hologram for one emblem part into `target`, which is
 * `HOLOGRAM_PIXELS` square
 */
export function paintHologram(
  target: CanvasRenderingContext2D,
  part: GateEmblemPart,
  art: GateEmblem,
  trim: string,
): void {
  target.clearRect(0, 0, HOLOGRAM_PIXELS, HOLOGRAM_PIXELS);

  // The art in a square of its own, painted as the registered icon
  const square = document.createElement('canvas');

  square.width = ART_PIXELS;
  square.height = ART_PIXELS;

  const paint = square.getContext('2d');

  if (paint == null) {
    return;
  }
  if (part.art === 'padlock') {
    const { ink, shadow } = getEmblemInks(trim, part.grey);

    paintEmblemIcon(paint, 'padlock', ART_PIXELS, ink, shadow);
  } else {
    art(paint, ART_PIXELS, trim, part.grey);
  }

  // Its light, and the haze round it
  const light = readLight(paint.getImageData(0, 0, ART_PIXELS, ART_PIXELS));
  const haze = spreadHaze(light);
  const ink = readHex(part.ink);
  const mist = readHex(part.haze);
  const out = target.getImageData(0, 0, HOLOGRAM_PIXELS, HOLOGRAM_PIXELS);
  const data = out.data;

  // The line over its haze, a pixel at a time, every third row dimmed
  for (let y = 0; y < HOLOGRAM_PIXELS; y += 1) {
    const row = y % SCANLINE_EVERY === SCANLINE_EVERY - 1 ? SCANLINE_ALPHA : 1;

    for (let x = 0; x < HOLOGRAM_PIXELS; x += 1) {
      const index = y * HOLOGRAM_PIXELS + x;
      const line = light[index];
      const under = haze[index] * HAZE_ALPHA * (1 - line);
      const alpha = line + under;

      if (alpha <= 0) {
        continue;
      }
      const at = index * 4;

      for (let channel = 0; channel < 3; channel += 1) {
        data[at + channel] = Math.round((ink[channel] * line + mist[channel] * under) / alpha);
      }
      data[at + 3] = Math.round(Math.min(1, alpha) * part.strength * row * 255);
    }
  }
  target.putImageData(out, 0, 0);
}
