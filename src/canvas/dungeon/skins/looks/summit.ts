import { type Rgb, mixRgb, noise, shadeRgb } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * The Summit: a mountain path of grey gravel with drifts of snow on it,
 * between walls of layered rock capped in snow
 */

const GRAVEL: Rgb = [116, 108, 104];
const SNOW: Rgb = [228, 236, 246];
const SNOW_SHADE: Rgb = [196, 212, 234];
const ROCK: Rgb = [100, 98, 110];

export default function drawSummit(): SkinSpec {
  const floor = (x: number, y: number): Rgb => {
    // Snow drifts in the lee of a few 4x4 blocks and dusts the gravel elsewhere
    const drifted = noise(x >> 2, y >> 2, 21) < 0.3;
    const chance = noise(x, y, 22);

    if (drifted ? chance < 0.6 : chance < 0.04) {
      return noise(x, y, 23) < 0.3 ? SNOW_SHADE : SNOW;
    }
    if (chance < 0.2) {
      return shadeRgb(GRAVEL, -0.16);
    }
    return chance > 0.9 ? shadeRgb(GRAVEL, 0.12) : GRAVEL;
  };

  return {
    name: 'summit',
    floor,
    low: (x, y) => mixRgb(floor(x, y), [30, 44, 80], 0.4),
    top: (x, y) => {
      const chance = noise(x, y, 23);

      if (chance < 0.16) {
        return SNOW_SHADE;
      }
      return chance > 0.97 ? [255, 255, 255] : SNOW;
    },
    face: (x, y) => {
      const row = y - 6;
      // The snow hangs over the rock's top in a ragged lip
      const drip = 1 + (noise(x, 0, 24) < 0.5 ? 1 : 0) + (noise(x, 1, 24) < 0.2 ? 1 : 0);

      if (row < drip) {
        return row === drip - 1 ? SNOW_SHADE : SNOW;
      }

      let colour = ROCK;

      if (row % 4 === 3) {
        colour = shadeRgb(colour, -0.2);
      } else if (row % 4 === 0) {
        colour = shadeRgb(colour, 0.08);
      }
      if (noise(x >> 1, row, 25) < 0.14) {
        colour = shadeRgb(colour, -0.16);
      }
      return noise(x, y, 26) < 0.08 ? shadeRgb(colour, 0.1) : colour;
    },
    lip: [88, 102, 130],
    lipLit: [248, 252, 255],
    carpet: null,
    stair: {
      dark: [10, 12, 22],
      deep: [18, 22, 36],
      frameLit: [232, 238, 248],
      frameShade: [86, 92, 110],
      tread: [214, 220, 232],
      riser: [120, 128, 146],
    },
    lamp: '#e4f2ff',
    backdrop: '#6f8cb4',
    upright: false,
    outdoors: true,
    ambient: 0.8,
  };
}
