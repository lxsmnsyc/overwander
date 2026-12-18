import { describe, expect, it } from 'vitest';
import {
  RaidBeacon,
  type RaidPixels,
  getRaidLightSize,
  getRaidPoolSize,
  getRaidSiteParts,
  getRaidTime,
  paintRaidLight,
  paintRaidPool,
} from '../../../src/canvas/overworld/beacon';
import { EFFECT_STEP } from '../../../src/canvas/effect-clock';
import { ALPHA_STEPS } from '../../../src/canvas/pixel-look';
import { buildRaidSiteShape } from '../../../src/canvas/three/raid-site-mesh';

/**
 * The raid sites as one-tile models: every kind builds its parts inside
 * its cell, the light is painted one texel per sprite pixel with only step
 * alphas, and it moves only on the sprite clock.
 */

const KINDS: [string, RaidBeacon][] = [
  ['Max Raid', RaidBeacon.Max],
  ['Gigantamax', RaidBeacon.Gigantamax],
  ['Totem', RaidBeacon.Totem],
  ['spent den', RaidBeacon.Spent],
  ['Alpha clearing', RaidBeacon.Alpha],
  ['empty Alpha clearing', RaidBeacon.AlphaQuiet],
  ['Noble arena', RaidBeacon.Noble],
  ['empty Noble arena', RaidBeacon.NobleQuiet],
  ['Tera crystal', RaidBeacon.Tera],
  ['empty Tera crystal', RaidBeacon.TeraQuiet],
];

/** The laid-back board's lean, 60 degrees from the upright */
const LAID_BACK = Math.PI / 3;

const LEVELS = new Set<number>();

for (let step = 0; step <= ALPHA_STEPS; step++) {
  LEVELS.add(Math.round((step / ALPHA_STEPS) * 255));
}

function createPixels(size: { width: number; height: number }): RaidPixels {
  return { ...size, data: new Uint8ClampedArray(size.width * size.height * 4) };
}

/** How many pixels hold anything */
function countLit(pixels: RaidPixels): number {
  let lit = 0;

  for (let at = 3; at < pixels.data.length; at += 4) {
    if (pixels.data[at] > 0) {
      lit++;
    }
  }
  return lit;
}

describe('the raid sites as models', () => {
  it.each(KINDS)('builds the %s from rocks or stones on its own cell', (_name, beacon) => {
    const parts = getRaidSiteParts(beacon);
    const shape = buildRaidSiteShape(parts);

    expect(parts.stones.length).toBeGreaterThan(0);
    expect(parts.discs.length).toBeGreaterThan(0);
    // Every corner of the solid parts stands on its own cell
    for (const stone of parts.stones) {
      const lean = Math.hypot(stone.lean?.[0] ?? 0, stone.lean?.[1] ?? 0) * stone.height;

      expect(
        Math.hypot(stone.x, stone.z) + Math.max(stone.foot, stone.waist) + lean,
      ).toBeLessThanOrEqual(0.55);
      expect(stone.height).toBeGreaterThan(stone.base ?? 0);
    }
    for (const block of parts.blocks) {
      expect(
        Math.hypot(Math.abs(block.x) + block.width / 2, Math.abs(block.z) + block.depth / 2),
      ).toBeLessThanOrEqual(0.6);
      expect(block.top).toBeGreaterThan(block.bottom);
    }
    for (const disc of parts.discs) {
      expect(disc.radius).toBeLessThanOrEqual(0.5);
    }
    expect(shape.normals.length).toBeGreaterThan(0);
    expect(shape.normals.length % 3).toBe(0);
  });

  it.each([
    [RaidBeacon.Max, ['pillar']],
    [RaidBeacon.Gigantamax, ['pillar']],
    [RaidBeacon.Totem, ['aura']],
    [RaidBeacon.Alpha, ['eyes']],
    [RaidBeacon.Noble, ['flame', 'flame']],
    [RaidBeacon.Tera, ['glint']],
  ] as const)('stands the lights of kind %i', (beacon, shapes) => {
    const lights: string[] = [];

    for (const light of getRaidSiteParts(beacon).lights) {
      lights.push(light.shape);
    }
    expect(lights).toEqual(shapes);
    expect(getRaidSiteParts(beacon).pool).toBeGreaterThan(0);
  });

  it.each([RaidBeacon.Spent, RaidBeacon.AlphaQuiet, RaidBeacon.NobleQuiet, RaidBeacon.TeraQuiet])(
    'leaves kind %i dark with nobody home',
    (beacon) => {
      expect(getRaidSiteParts(beacon).lights).toEqual([]);
      expect(getRaidSiteParts(beacon).pool).toBe(0);
    },
  );

  it('gives the two braziers flames that do not move as one', () => {
    const [left, right] = getRaidSiteParts(RaidBeacon.Noble).lights;
    const size = getRaidLightSize(left, LAID_BACK);
    const one = createPixels(size);
    const two = createPixels(size);

    paintRaidLight(one, RaidBeacon.Noble, left, 4321);
    paintRaidLight(two, RaidBeacon.Noble, right, 4321);
    expect(one.data.join(',')).not.toBe(two.data.join(','));
  });

  it.each(KINDS)(
    'draws the %s larger than its tile, the way a landmark stands',
    (_name, beacon) => {
      const parts = getRaidSiteParts(beacon);

      expect(parts.scale).toBeGreaterThan(1);
      expect(parts.scale).toBeLessThanOrEqual(2);
    },
  );

  it('draws a Gigantamax pillar wider than a Max Raid one', () => {
    const max = getRaidSiteParts(RaidBeacon.Max).lights[0].width;
    const giant = getRaidSiteParts(RaidBeacon.Gigantamax).lights[0].width;

    expect(giant).toBeGreaterThan(max);
  });

  it.each(KINDS)('paints the %s lights with only step alphas', (_name, beacon) => {
    for (const light of getRaidSiteParts(beacon).lights) {
      const pixels = createPixels(getRaidLightSize(light, LAID_BACK));

      paintRaidLight(pixels, beacon, light, 1234);
      expect(countLit(pixels)).toBeGreaterThan(0);
      for (let at = 3; at < pixels.data.length; at += 4) {
        expect(LEVELS).toContain(pixels.data[at]);
      }
    }
  });

  it('paints the light on the ground with only step alphas', () => {
    const parts = getRaidSiteParts(RaidBeacon.Max);
    const size = getRaidPoolSize(parts);
    const pixels = createPixels({ width: size, height: size });

    paintRaidPool(pixels);
    expect(countLit(pixels)).toBeGreaterThan(0);
    for (let at = 3; at < pixels.data.length; at += 4) {
      expect(LEVELS).toContain(pixels.data[at]);
    }
  });

  it('paints the light one texel per sprite pixel, with square texels laid back', () => {
    const light = { x: 0, z: 0, y: 0, phase: 0, width: 1, height: 10, shape: 'pillar' as const };
    const upright = getRaidLightSize(light, 0);
    const laidBack = getRaidLightSize(light, LAID_BACK);

    expect(upright.width).toBe(laidBack.width);
    expect(laidBack.height).toBeCloseTo(upright.height / 2, -1);
  });

  it('moves the light only on sprite-clock steps, at least 12 a second', () => {
    const [light] = getRaidSiteParts(RaidBeacon.Max).lights;
    const size = getRaidLightSize(light, LAID_BACK);

    /** The picture at a moment */
    const read = (clock: number): string => {
      const pixels = createPixels(size);

      paintRaidLight(pixels, RaidBeacon.Max, light, clock);
      return pixels.data.join(',');
    };

    expect(EFFECT_STEP).toBeLessThanOrEqual(1000 / 12);
    expect(getRaidTime(EFFECT_STEP * 7 + 3)).toBe(getRaidTime(EFFECT_STEP * 8 - 3));
    expect(read(EFFECT_STEP * 7 + 3)).toBe(read(EFFECT_STEP * 8 - 3));
    expect(read(EFFECT_STEP * 7 + 3)).not.toBe(read(EFFECT_STEP * 9 + 3));
  });
});
