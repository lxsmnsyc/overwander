/**
 * The look every effect texel is cut to: alpha in a few steps, an
 * ordered dither between them, and a colour ramp of three shades.
 * These are proposals that pixel-lit-scene tunes; consumers read them,
 * never copy them.
 */

/** Alpha levels above none: 3 gives none, a third, two thirds and full */
export const ALPHA_STEPS = 3;

/** How far toward white the light shade of a ramp goes */
export const RAMP_LIGHT = 0.3;

/** How far toward black the dark shade of a ramp goes */
export const RAMP_DARK = 0.3;

/** How close a value has to be to a step to count as on it, against float error */
const ON_STEP = 1e-6;

/** The Bayer 4x4 order, row-major, 0 to 15 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function createDither(): number[] {
  // Each rank moved to the middle of its sixteenth, so every value is in (0, 1)
  const thresholds: number[] = [];

  for (const rank of BAYER) {
    thresholds.push((rank + 0.5) / 16);
  }
  return thresholds;
}

/** A 4x4 ordered-dither threshold matrix, row-major, every value in (0, 1) */
export const DITHER: readonly number[] = Object.freeze(createDither());

/** The threshold for texel (x, y) */
export function ditherAt(x: number, y: number): number {
  return DITHER[(y & 3) * 4 + (x & 3)];
}

/** Alpha cut to its step, rounding up where the dither says so. Returns one of the step levels */
export function stepAlpha(alpha: number, x: number, y: number): number {
  const clamped = Math.min(1, Math.max(0, Number.isNaN(alpha) ? 0 : alpha));
  const scaled = clamped * ALPHA_STEPS;

  // A value already on a step stays there, so cutting twice changes nothing
  const nearest = Math.round(scaled);

  if (Math.abs(scaled - nearest) < ON_STEP) {
    return nearest / ALPHA_STEPS;
  }

  // Between two steps the dither picks, more often the nearer one
  const below = Math.floor(scaled);

  return (scaled - below > ditherAt(x, y) ? below + 1 : below) / ALPHA_STEPS;
}

function mixChannel(from: number, to: number, amount: number): number {
  return Math.round(from + (to - from) * amount);
}

/** An effect's colour with one lighter and one darker, for a shader or a bake to cut to */
export function createRamp(rgb: readonly [number, number, number]): {
  dark: [number, number, number];
  base: [number, number, number];
  light: [number, number, number];
} {
  const [red, green, blue] = rgb;

  return {
    dark: [
      mixChannel(red, 0, RAMP_DARK),
      mixChannel(green, 0, RAMP_DARK),
      mixChannel(blue, 0, RAMP_DARK),
    ],
    base: [red, green, blue],
    light: [
      mixChannel(red, 255, RAMP_LIGHT),
      mixChannel(green, 255, RAMP_LIGHT),
      mixChannel(blue, 255, RAMP_LIGHT),
    ],
  };
}

/**
 * Cut a painted buffer to the look, in place. `image` is already at
 * grid size, so pixel (x, y) is texel (x, y). Only alpha is cut here:
 * colour is cut to a ramp by the shader or bake that owns the effect.
 */
export function quantizeImage(image: ImageData): void {
  const { data, width, height } = image;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4 + 3;

      data[at] = Math.round(stepAlpha(data[at] / 255, x, y) * 255);
    }
  }
}
