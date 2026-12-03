import { type Rgb, noise, shadeRgb, wrapDistance } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * A Lair: a ruined shrine. Cracked flagstones with moss in their seams,
 * walls of old masonry with moss hanging off the top course, and rubble
 * grown over above
 */

const STONE: Rgb = [150, 138, 116];
const MORTAR: Rgb = [58, 52, 44];
const MOSS: Rgb = [84, 112, 60];

export default function drawLair(): SkinSpec {
  const floor = (x: number, y: number): Rgb => {
    const course = y >> 3;
    const seamX = course === 0 ? 0 : 8;
    const sx = (x - seamX + 16) % 16;
    const sy = y % 8;
    const slab = course * 2 + (sx < 8 ? 0 : 1);

    if (sx === 0 || sy === 0 || sx === 8) {
      return noise(x, y, 31) < 0.22 ? MOSS : MORTAR;
    }

    let colour = shadeRgb(STONE, (noise(slab, course, 32) - 0.5) * 0.14);

    if (sy === 1 || sx === 1 || sx === 9) {
      colour = shadeRgb(colour, 0.07);
    }
    // A crack runs across the tile, broken where it was never drawn through
    if ((x * 2 + y) % 23 === 0 && noise(x, y, 33) < 0.7) {
      return shadeRgb(MORTAR, 0.1);
    }
    return noise(x, y, 34) < 0.05 ? shadeRgb(colour, -0.1) : colour;
  };

  return {
    name: 'lair',
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.32),
    top: (x, y) => {
      for (const [atX, atY] of [
        [3, 3],
        [10, 8],
        [13, 2],
        [6, 13],
      ]) {
        if (wrapDistance(x, y, atX, atY) < 2.4) {
          return [70, 98, 54];
        }
      }
      return noise(x, y, 35) < 0.1 ? [34, 46, 32] : [46, 64, 44];
    },
    face: (x, y) => {
      const row = y - 6;
      const course = row < 5 ? 0 : 1;
      const rowInCourse = row % 5;
      const seamX = course === 0 ? 0 : 4;
      const block = Math.floor((x + 16 - seamX) / 8);

      // The moss hangs from the top course in strands of uneven length
      if (row < 2 && noise(x, 0, 36) < 0.6) {
        return row === 0 || noise(x, 1, 37) < 0.5 ? MOSS : shadeRgb(MOSS, -0.2);
      }
      if (rowInCourse === 0 || (x + 16 - seamX) % 8 === 0) {
        return MORTAR;
      }

      const base = shadeRgb([120, 110, 94], (noise(block, course, 38) - 0.5) * 0.16);

      if (rowInCourse === 1) {
        return shadeRgb(base, 0.08);
      }
      return noise(x, y, 39) < 0.07 ? shadeRgb(base, -0.14) : base;
    },
    lip: [30, 36, 28],
    lipLit: [108, 136, 74],
    carpet: null,
    stair: {
      dark: [10, 10, 8],
      deep: [22, 20, 16],
      frameLit: [196, 184, 150],
      frameShade: [78, 70, 56],
      tread: [186, 174, 144],
      riser: [104, 96, 80],
    },
    lamp: '#ffb870',
    backdrop: '#0b120c',
    upright: false,
    outdoors: false,
    ambient: 0.32,
  };
}
