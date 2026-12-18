import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Painter, QuadPoint } from '../../../src/canvas/gl/quad-batch';
import { SPARKLE_FRAME } from '../../../src/canvas/effects/sparkle';
import { HERALD_FRAME } from '../../../src/canvas/overworld/herald';
import {
  HERALD_SPAN,
  SPARKLE_SPAN,
  paintHerald,
  paintSparkle,
  stampGlint,
} from '../../../src/canvas/overworld/scenery';
import { ALPHA_STEPS } from '../../../src/canvas/pixel-look';

/**
 * The board's shiny sparkle and legendary herald are painted one canvas
 * pixel per sheet pixel, cut to the effects' look and stamped nearest,
 * so their pixels are the sprite's own.
 */

interface FakeCanvas {
  width: number;
  height: number;
  /** The last image put back, after the cut */
  readonly put: Uint8ClampedArray | null;
  getContext: () => unknown;
}

/** A canvas whose context takes every drawing call and hands back a noisy image to cut */
function createFakeCanvas(): FakeCanvas {
  const gradient = { addColorStop: (): void => {} };
  const held: { put: Uint8ClampedArray | null } = { put: null };
  const drawing = {
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    getImageData: (_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4);

      for (let at = 0; at < data.length; at++) {
        data[at] = (at * 71) % 256;
      }
      return { data, width, height };
    },
    putImageData: (image: { data: Uint8ClampedArray }) => {
      held.put = image.data;
    },
  };
  // Every other drawing call is taken and does nothing; properties set on it are kept
  const context: unknown = new Proxy(drawing, {
    get: (target, key): unknown => (key in target ? Reflect.get(target, key) : (): void => {}),
  });

  return {
    width: 0,
    height: 0,
    get put() {
      return held.put;
    },
    getContext: () => context,
  };
}

const LEVELS = new Set<number>();

for (let step = 0; step <= ALPHA_STEPS; step++) {
  LEVELS.add(Math.round((step / ALPHA_STEPS) * 255));
}

let saved: unknown;

beforeEach(() => {
  saved = Reflect.get(globalThis, 'document');
  Reflect.set(globalThis, 'document', { createElement: () => createFakeCanvas() });
});

afterEach(() => {
  Reflect.set(globalThis, 'document', saved);
});

/** Every alpha the cut put back is a step level */
function expectSteps(data: Uint8ClampedArray | null): void {
  expect(data).not.toBeNull();
  for (let at = 3; at < (data?.length ?? 0); at += 4) {
    expect(LEVELS).toContain(data?.[at]);
  }
}

describe('the board sparkle and herald', () => {
  it('paint a sparkle one canvas pixel per sheet pixel, cut to step alphas', () => {
    const canvas = paintSparkle('one', 7, 120, 1);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const fake = canvas as unknown as FakeCanvas;

    expect(fake.width).toBe(Math.round(SPARKLE_FRAME * SPARKLE_SPAN));
    expect(fake.height).toBe(fake.width);
    expectSteps(fake.put);
  });

  it('paint a herald one canvas pixel per sheet pixel, cut to step alphas', () => {
    const canvas = paintHerald('two', 9, 300, '#ffcc33', 1);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const fake = canvas as unknown as FakeCanvas;

    expect(fake.width).toBe(Math.round(HERALD_FRAME * HERALD_SPAN));
    expectSteps(fake.put);
  });

  it('stamp a glint nearest, its pixels the sprite scale', () => {
    const quads: { corners: QuadPoint[]; sampling: unknown }[] = [];
    const batch = {
      invalidate: (): void => {},
      quad: (
        _picture: unknown,
        _source: unknown,
        corners: QuadPoint[],
        _alpha?: number,
        _colour?: unknown,
        sampling?: unknown,
      ): void => {
        quads.push({ corners, sampling });
      },
    };
    const glint = { width: 30, height: 30 };

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    stampGlint(batch as unknown as Painter, glint as HTMLCanvasElement, { x: 100, y: 50 }, 2.5);

    expect(quads).toHaveLength(1);
    expect(quads[0].sampling).toBe('pixels');
    expect(quads[0].corners[1].x - quads[0].corners[0].x).toBeCloseTo(30 * 2.5);
    expect(quads[0].corners[0].x).toBeCloseTo(100 - 15 * 2.5);
  });
});
