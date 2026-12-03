import { type Rgb, noise, shadeRgb } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * The Endless Stair: a tower of worked stone. Ashlar floors in long
 * courses, walls of squared blocks with a narrow arrow slit in each, and
 * a roof of capstones
 */

const ASHLAR: Rgb = [198, 176, 140];
const MORTAR: Rgb = [104, 90, 72];

export default function drawTower(): SkinSpec {
  const floor = (x: number, y: number): Rgb => {
    const course = y >> 3;
    const sy = y % 8;
    const seam = (x + (course === 0 ? 0 : 8)) % 16 === 0;

    if (sy === 0 || seam) {
      return MORTAR;
    }

    let colour = shadeRgb(ASHLAR, (noise(course, x >> 3, 51) - 0.5) * 0.12);

    if (sy === 1) {
      colour = shadeRgb(colour, 0.09);
    }
    return noise(x, y, 52) < 0.06 ? shadeRgb(colour, -0.1) : colour;
  };

  return {
    name: 'tower',
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.32),
    top: (x, y) => {
      if (x % 8 === 0 || y % 8 === 0) {
        return [58, 50, 46];
      }
      return noise(x, y, 53) < 0.08 ? [104, 92, 84] : [88, 78, 70];
    },
    face: (x, y) => {
      const row = y - 6;
      const course = row < 5 ? 0 : 1;
      const rowInCourse = row % 5;
      const seamX = course === 0 ? 0 : 4;

      // The arrow slit: a narrow dark opening with a lit sill
      if ((x === 7 || x === 8) && row >= 2 && row <= 7) {
        return [22, 18, 26];
      }
      if (row === 8 && x >= 6 && x <= 9) {
        return [226, 208, 170];
      }
      if (rowInCourse === 0 || (x + 16 - seamX) % 8 === 0) {
        return MORTAR;
      }

      const base = shadeRgb([172, 150, 118], (noise(x >> 3, course, 54) - 0.5) * 0.14);

      if (rowInCourse === 1) {
        return shadeRgb(base, 0.09);
      }
      return noise(x, y, 55) < 0.06 ? shadeRgb(base, -0.12) : base;
    },
    lip: [60, 48, 42],
    lipLit: [228, 210, 174],
    carpet: null,
    stair: {
      dark: [12, 10, 18],
      deep: [22, 20, 30],
      frameLit: [236, 216, 172],
      frameShade: [104, 86, 62],
      tread: [226, 208, 168],
      riser: [136, 116, 86],
    },
    lamp: '#ffd59a',
    backdrop: '#151a38',
    upright: true,
    outdoors: false,
    ambient: 0.5,
  };
}
