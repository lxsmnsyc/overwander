import { describe, expect, it } from 'vitest';
import {
  ALPHA_STEPS,
  DITHER,
  createRamp,
  ditherAt,
  quantizeImage,
  stepAlpha,
} from '../../src/canvas/pixel-look';

const LEVELS = Array.from({ length: ALPHA_STEPS + 1 }, (_, step) => step / ALPHA_STEPS);

describe('the dither', () => {
  it('has 16 distinct thresholds, each in (0, 1)', () => {
    expect(DITHER).toHaveLength(16);
    expect(new Set(DITHER).size).toBe(16);
    for (const value of DITHER) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('repeats every four texels', () => {
    expect(ditherAt(5, 9)).toBe(ditherAt(1, 1));
    expect(ditherAt(2, 3)).toBe(DITHER[3 * 4 + 2]);
  });
});

describe('stepAlpha', () => {
  it('returns only step levels, and is monotonic at every texel', () => {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        let last = -1;

        for (let at = 0; at <= 1000; at++) {
          const stepped = stepAlpha(at / 1000, x, y);

          expect(LEVELS).toContain(stepped);
          expect(stepped).toBeGreaterThanOrEqual(last);
          last = stepped;
        }
      }
    }
  });

  it('keeps a step where it is and clamps the ends', () => {
    for (const level of LEVELS) {
      expect(stepAlpha(level, 3, 1)).toBe(level);
    }
    expect(stepAlpha(-0.5, 0, 0)).toBe(0);
    expect(stepAlpha(2, 0, 0)).toBe(1);
    expect(stepAlpha(Number.NaN, 0, 0)).toBe(0);
  });
});

describe('createRamp', () => {
  it('gives one darker and one lighter shade around the base', () => {
    const ramp = createRamp([120, 60, 200]);

    expect(ramp.base).toEqual([120, 60, 200]);
    for (let at = 0; at < 3; at++) {
      expect(ramp.dark[at]).toBeLessThanOrEqual(ramp.base[at]);
      expect(ramp.light[at]).toBeGreaterThanOrEqual(ramp.base[at]);
    }
  });
});

describe('quantizeImage', () => {
  it('is idempotent and leaves colour alone', () => {
    const width = 16;
    const height = 9;
    const data = new Uint8ClampedArray(width * height * 4);

    for (let at = 0; at < data.length; at++) {
      data[at] = (at * 37) % 256;
    }

    const image = { data, width, height, colorSpace: 'srgb' } as ImageData;
    const colour = data.filter((_, at) => at % 4 !== 3);

    quantizeImage(image);
    const once = data.slice();

    quantizeImage(image);
    expect(data).toEqual(once);
    expect(data.filter((_, at) => at % 4 !== 3)).toEqual(colour);
    for (let at = 3; at < data.length; at += 4) {
      expect(LEVELS.map((level) => Math.round(level * 255))).toContain(data[at]);
    }
  });
});
