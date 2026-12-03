import { type Rgb, noise, shadeRgb, wrapDistance } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * The Companion Trail: a forest path. The floor is mown grass in
 * stripes, the walls are clipped hedge, and the rock beyond is canopy
 */

const GRASS: Rgb = [94, 152, 72];
const HEDGE: Rgb = [34, 86, 42];

export default function drawTrail(): SkinSpec {
  const floor = (x: number, y: number): Rgb => {
    const base = (x >> 3) % 2 === 0 ? GRASS : shadeRgb(GRASS, -0.08);
    const chance = noise(x, y, 41);

    if (chance < 0.07) {
      return shadeRgb(base, 0.2);
    }
    if (chance < 0.14) {
      return shadeRgb(base, -0.16);
    }
    // A blade stands two pixels tall
    if (noise(x, y + 1, 41) < 0.05) {
      return shadeRgb(base, 0.12);
    }
    return noise(x, y, 42) > 0.994 ? [250, 244, 214] : base;
  };

  return {
    name: 'trail',
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.3),
    top: (x, y) => {
      for (const [atX, atY] of [
        [3, 3],
        [11, 2],
        [7, 9],
        [14, 12],
        [2, 13],
      ]) {
        const away = wrapDistance(x, y, atX, atY);

        if (away < 3.3) {
          return away < 1.4 && x < atX + 1 && y < atY + 1 ? [66, 128, 64] : [44, 98, 50];
        }
      }
      return [30, 70, 38];
    },
    face: (x, y) => {
      const row = y - 6;

      // Stems show under the clipped edge at the foot
      if (row >= 8 && ((x >= 3 && x <= 4) || (x >= 11 && x <= 12))) {
        return [86, 58, 34];
      }

      const chance = noise(x, y, 43);
      let colour: Rgb = HEDGE;

      if (chance < 0.3) {
        colour = [52, 120, 56];
      } else if (chance < 0.5) {
        colour = [24, 62, 32];
      }
      if (row < 2) {
        colour = shadeRgb(colour, 0.22);
      } else if (row >= 8) {
        colour = shadeRgb(colour, -0.25);
      }
      // Now and then a flower in the hedge
      return noise(x, y, 44) > 0.985 ? [244, 232, 240] : colour;
    },
    lip: [20, 48, 26],
    lipLit: [100, 164, 82],
    carpet: null,
    stair: {
      dark: [14, 10, 6],
      deep: [28, 20, 12],
      frameLit: [190, 146, 92],
      frameShade: [84, 56, 32],
      tread: [196, 160, 104],
      riser: [112, 80, 48],
    },
    lamp: '#fff0b4',
    backdrop: '#0c1d0e',
    upright: false,
    outdoors: false,
    ambient: 0.72,
  };
}
