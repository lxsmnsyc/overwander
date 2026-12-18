import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Painter, QuadPoint } from '../../src/canvas/gl/quad-batch';
import { EFFECT_STEP } from '../../src/canvas/effect-clock';
import { createPixelGrid } from '../../src/canvas/pixel-grid';
import { batchSky, batchWash } from '../../src/canvas/sky';
import { getSkyField, getSkyTexel } from '../../src/canvas/sky/texel';
import Weather from '../../src/data/overworld/weather';

/**
 * The board's weather on the sprites' grid: every drop is whole texels,
 * the lights are worked out one pixel per texel and stamped nearest,
 * and the fall moves on the sprite clock.
 */

const RATIO = 2;
const PIXELS = { grid: createPixelGrid(2.5, { x: 0.65, y: 0.35 }, RATIO), ratio: RATIO };
const TEXEL = getSkyTexel(PIXELS);
const WIDTH = 390;
const HEIGHT = 720;

interface Drawn {
  kind: 'solid' | 'quad' | 'line';
  corners: QuadPoint[];
  sampling?: unknown;
  source?: { width: number; height: number };
  picture?: { width: number; height: number };
}

/** A batch that keeps what was drawn into it */
function createRecorder(): { batch: Painter; drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const batch = {
    invalidate: (): void => {},
    solid: (_colour: string, corners: QuadPoint[]): void => {
      drawn.push({ kind: 'solid', corners });
    },
    line: (_colour: string, from: QuadPoint, to: QuadPoint): void => {
      drawn.push({ kind: 'line', corners: [from, to] });
    },
    quad: (
      picture: { width: number; height: number },
      source: { width: number; height: number },
      corners: QuadPoint[],
      _alpha?: number,
      _colour?: unknown,
      sampling?: unknown,
    ): void => {
      drawn.push({ kind: 'quad', corners, sampling, source, picture });
    },
  };

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { batch: batch as unknown as Painter, drawn };
}

/** Whether a length in CSS pixels is a whole number of texels */
function isWholeTexels(length: number): boolean {
  const count = length / TEXEL.size;

  return Math.abs(count - Math.round(count)) < 1e-6 && Math.round(count) >= 1;
}

/** Whether a CSS x falls on a texel edge */
function isOnEdge(value: number, origin: number): boolean {
  const count = (value - origin) / TEXEL.size;

  return Math.abs(count - Math.round(count)) < 1e-6;
}

/** Every drop is a whole number of texels each way, at least one, with its edges on the grid's */
function expectOnGrid(drawn: Drawn[]): void {
  expect(drawn.length).toBeGreaterThan(0);
  for (const one of drawn) {
    expect(one.kind).not.toBe('line');
    const [topLeft, topRight, bottomRight] = one.corners;

    expect(isWholeTexels(topRight.x - topLeft.x)).toBe(true);
    expect(isWholeTexels(bottomRight.y - topRight.y)).toBe(true);
    expect(isOnEdge(topLeft.x, TEXEL.originX)).toBe(true);
    expect(isOnEdge(topLeft.y, TEXEL.originY)).toBe(true);
  }
}

beforeAll(() => {
  // The flake stamp and the fields are painted on canvases the browser hands out; a stand-in
  // takes every drawing call and keeps nothing
  const gradient = { addColorStop: (): void => {} };
  const drawing = {
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
  };
  const context: unknown = new Proxy(drawing, {
    get: (target, key): unknown => (key in target ? Reflect.get(target, key) : (): void => {}),
  });

  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('the weather on the board grid', () => {
  it('draws rain as blocks of whole texels on the grid', () => {
    const { batch, drawn } = createRecorder();

    batchSky(batch, WIDTH, HEIGHT, Weather.Rain, 1234, 1, undefined, PIXELS);
    expectOnGrid(drawn);
  });

  it('draws rain in the world as whole texels too', () => {
    const { batch, drawn } = createRecorder();
    const camera = { yaw: 0.4, x: 10, y: 40, width: 370, height: 500 };

    batchSky(batch, WIDTH, HEIGHT, Weather.Downpour, 800, 1, camera, PIXELS);
    expectOnGrid(drawn);
  });

  it('stamps snow as squares of whole texels, sampled nearest', () => {
    const { batch, drawn } = createRecorder();

    batchSky(batch, WIDTH, HEIGHT, Weather.Snow, 500, 1, undefined, PIXELS);
    expectOnGrid(drawn);
    for (const one of drawn) {
      expect(one.sampling).toBe('pixels');
    }
  });

  it('works an aurora out one pixel per texel and stamps it nearest over the screen', () => {
    const { batch, drawn } = createRecorder();
    const field = getSkyField(TEXEL, WIDTH, HEIGHT);

    batchWash(batch, WIDTH, HEIGHT, Weather.Aurora, 2000, 1, null, undefined, PIXELS);

    const quads = drawn.filter((one) => one.kind === 'quad');

    expect(quads.length).toBeGreaterThan(0);
    for (const one of quads) {
      expect(one.picture).toMatchObject({ width: field.wide, height: field.tall });
      expect(one.sampling).toBe('pixels');
      expect(one.corners[0].x).toBeLessThanOrEqual(0);
      expect(one.corners[0].y).toBeLessThanOrEqual(0);
      expect(one.corners[2].x).toBeGreaterThanOrEqual(WIDTH);
      expect(one.corners[2].y).toBeGreaterThanOrEqual(HEIGHT);
      expect(isOnEdge(one.corners[0].x, TEXEL.originX)).toBe(true);
    }
  });

  it('draws meteors as whole texels', () => {
    const { batch, drawn } = createRecorder();

    // Long enough into the night that a meteor is flying
    for (let clock = 0; clock < 60_000 && drawn.length === 0; clock += 250) {
      batchWash(batch, WIDTH, HEIGHT, Weather.MeteorShower, clock, 1, null, undefined, PIXELS);
      drawn.splice(
        0,
        drawn.length,
        ...drawn.filter(
          (one) => one.kind !== 'solid' || one.corners[1].x - one.corners[0].x < WIDTH,
        ),
      );
    }
    expectOnGrid(drawn);
  });

  it('moves the fall only on sprite-clock steps, at least 12 a second', () => {
    /** Where the drops are at a moment */
    const read = (clock: number): string => {
      const { batch, drawn } = createRecorder();

      batchSky(batch, WIDTH, HEIGHT, Weather.Rain, clock, 1, undefined, PIXELS);
      return JSON.stringify(drawn.map((one) => one.corners));
    };

    expect(EFFECT_STEP).toBeLessThanOrEqual(1000 / 12);
    expect(read(EFFECT_STEP * 10 + 1)).toBe(read(EFFECT_STEP * 11 - 1));
    expect(read(EFFECT_STEP * 10 + 1)).not.toBe(read(EFFECT_STEP * 11 + 1));
  });
});
