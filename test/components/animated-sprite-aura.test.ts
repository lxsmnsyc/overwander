import { describe, expect, it } from 'vitest';
import {
  createAuraFrame,
  cutToLook,
  getAuraCanvasSize,
  takeAuraStep,
} from '../../src/components/sprites/aura-frame';
import { EFFECT_STEP } from '../../src/canvas/effect-clock';
import { ALPHA_STEPS } from '../../src/canvas/pixel-look';

/** One display frame at 60 a second */
const FRAME = 1000 / 60;

describe('an aura canvas', () => {
  it('holds one canvas pixel per sheet pixel of its reach', () => {
    expect(getAuraCanvasSize({ width: 31.2, height: 40 })).toEqual({ width: 32, height: 40 });
    expect(getAuraCanvasSize({ width: 0, height: 0.4 })).toEqual({ width: 1, height: 1 });
  });

  it('repaints only when the sprite clock steps, at least 12 times a second', () => {
    const frame = createAuraFrame();
    const size = { width: 30, height: 40 };
    const painted: number[] = [];
    let played = 0;

    for (let tick = 0; tick < 60; tick++) {
      const step = takeAuraStep(frame, played, size);

      if (step != null) {
        painted.push(step);
      }
      played += FRAME;
    }
    expect(painted.length).toBeGreaterThanOrEqual(12);
    expect(painted.length).toBeLessThanOrEqual(Math.ceil(1000 / EFFECT_STEP) + 1);
    for (const step of painted) {
      expect(step / EFFECT_STEP).toBeCloseTo(Math.round(step / EFFECT_STEP), 6);
    }
  });

  it('repaints at once when its size changes mid-step', () => {
    const frame = createAuraFrame();

    expect(takeAuraStep(frame, 10, { width: 30, height: 40 })).toBe(0);
    expect(takeAuraStep(frame, 20, { width: 30, height: 40 })).toBeNull();
    expect(takeAuraStep(frame, 30, { width: 31, height: 40 })).toBe(0);
  });

  it('holds only step alphas once cut to the look', () => {
    const width = 8;
    const height = 6;
    const data = new Uint8ClampedArray(width * height * 4);

    for (let at = 0; at < data.length; at++) {
      data[at] = (at * 53) % 256;
    }

    // A context that hands back and takes in the one buffer it holds
    let held = { data, width, height };
    const context = {
      getImageData: () => held,
      putImageData: (image: typeof held) => {
        held = image;
      },
    };

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    cutToLook(context as unknown as CanvasRenderingContext2D, width, height);

    const levels = new Set<number>();

    for (let step = 0; step <= ALPHA_STEPS; step++) {
      levels.add(Math.round((step / ALPHA_STEPS) * 255));
    }
    for (let at = 3; at < held.data.length; at += 4) {
      expect(levels).toContain(held.data[at]);
    }
  });
});
