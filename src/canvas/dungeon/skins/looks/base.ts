import { type Rgb, noise, shadeRgb } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * A Hideout: a syndicate's base. A floor of dark diamond plate, walls of
 * riveted panels with a hazard stripe at their foot, and rust where the
 * damp got in
 */

const PLATE: Rgb = [52, 54, 60];
const SEAM: Rgb = [24, 24, 28];

export default function drawBase(): SkinSpec {
  const floor = (x: number, y: number): Rgb => {
    if (x % 16 === 0 || y % 16 === 0) {
      return SEAM;
    }

    // The lugs run one way in one quarter of the plate and the other in the next
    const quarter = ((x >> 3) + (y >> 3)) % 2;
    const along = (quarter === 0 ? x + y : x - y + 16) % 8;

    if (along < 2) {
      return shadeRgb(PLATE, 0.5 - along * 0.15);
    }
    if (along === 2) {
      return shadeRgb(PLATE, -0.4);
    }
    return noise(x, y, 71) < 0.04 ? [92, 56, 36] : PLATE;
  };

  return {
    name: 'base',
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.35),
    top: (x, y) => (x % 8 === 0 || y % 8 === 0 ? [16, 16, 20] : [26, 26, 32]),
    face: (x, y) => {
      const row = y - 6;
      const base: Rgb = [66, 68, 76];

      // A hazard stripe runs along the foot, slanting yellow and black
      if (row >= 7 && row <= 8) {
        return (x + row) % 4 < 2 ? [214, 170, 40] : [26, 24, 22];
      }
      if (row === 0 || row === 5 || x === 0 || x === 8) {
        return [28, 28, 34];
      }
      if ((x === 1 || x === 9) && (row === 1 || row === 6)) {
        return [124, 126, 138];
      }
      if (row > 1 && noise(x, 0, 72) < 0.18) {
        return [96, 60, 44];
      }
      return row < 5 ? shadeRgb(base, 0.04) : base;
    },
    lip: [14, 14, 18],
    lipLit: [156, 158, 170],
    carpet: null,
    stair: {
      dark: [8, 8, 12],
      deep: [16, 16, 22],
      frameLit: [206, 96, 76],
      frameShade: [72, 30, 30],
      tread: [168, 170, 180],
      riser: [88, 90, 100],
    },
    lamp: '#ff9e5e',
    backdrop: '#09080c',
    upright: true,
    outdoors: false,
    ambient: 0.3,
  };
}
