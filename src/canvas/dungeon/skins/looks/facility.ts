import { type Rgb, noise, shadeRgb } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * The Battle Frontier: a facility of clean panels. A pale panelled
 * floor, steel walls with a glowing cyan strip, and a dark steel roof
 */

const PANEL: Rgb = [178, 192, 208];
const SEAM: Rgb = [92, 110, 132];
const CYAN: Rgb = [92, 226, 242];

export default function drawFacility(): SkinSpec {
  const floor = (x: number, y: number): Rgb => {
    const sx = x % 8;
    const sy = y % 8;
    const alt = ((x >> 3) + (y >> 3)) % 2 === 1;
    const base = alt ? shadeRgb(PANEL, -0.05) : PANEL;

    if (sx === 0 || sy === 0) {
      return SEAM;
    }
    if (sx === 1 || sy === 1) {
      return shadeRgb(base, 0.06);
    }
    // A rivet at the middle of each panel, and a light in the darker ones
    if (sx === 4 && sy === 4) {
      return alt ? CYAN : shadeRgb(SEAM, 0.2);
    }
    return noise(x, y, 61) < 0.03 ? shadeRgb(base, -0.05) : base;
  };

  return {
    name: 'facility',
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.3),
    top: (x, y) => (x % 8 === 0 || y % 8 === 0 ? [22, 28, 40] : [30, 38, 52]),
    face: (x, y) => {
      const row = y - 6;
      const base: Rgb = [58, 74, 98];

      if (row === 0 || row === 5 || x === 0 || x === 8) {
        return [30, 38, 54];
      }
      if (row === 3) {
        return CYAN;
      }
      if (row === 2 || row === 4) {
        return [44, 120, 140];
      }
      if ((x === 2 || x === 6 || x === 10 || x === 14) && (row === 1 || row === 6)) {
        return [132, 152, 178];
      }
      return row < 5 ? shadeRgb(base, 0.06) : shadeRgb(base, -0.04);
    },
    lip: [20, 28, 42],
    lipLit: [122, 228, 244],
    carpet: null,
    stair: {
      dark: [6, 12, 22],
      deep: [12, 22, 38],
      frameLit: [190, 236, 246],
      frameShade: [48, 84, 110],
      tread: [214, 240, 250],
      riser: [96, 130, 160],
    },
    lamp: '#d6f4ff',
    backdrop: '#07101e',
    upright: true,
    outdoors: false,
    ambient: 0.7,
  };
}
