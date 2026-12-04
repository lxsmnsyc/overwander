import { type Pixel, type Rgb, mixRgb, noise, shadeRgb } from '../pixels';
import type { SkinSpec } from '../types';

/**
 * The League's hall: a floor of polished slabs with a carpet laid down the
 * way through, and panelled walls under a dark ceiling with columns standing
 * out of them (`columns`, built as geometry by the board). A member's hall
 * is worked in their type's colour (the carpet, the panels' mouldings, the
 * columns' capitals and a tint through the marble); the Champion's is white
 * and gold with crimson banners hung in the panels
 */

const GOLD: Rgb = [226, 186, 84];
const GOLD_DARK: Rgb = [138, 104, 40];
const CRIMSON: Rgb = [138, 30, 44];

/** A member's hall, in their type's colour */
export function drawMemberHall(name: string, accent: Rgb): SkinSpec {
  const light = mixRgb([220, 214, 204], accent, 0.12);
  const dark = mixRgb([192, 186, 178], accent, 0.18);
  const grout = shadeRgb(mixRgb([150, 142, 136], accent, 0.3), -0.35);
  const floor = drawSlabs(light, dark, grout);
  const wall = mixRgb([50, 48, 60], accent, 0.18);
  const pale = mixRgb([232, 226, 214], accent, 0.12);
  const behind = mixRgb([58, 54, 68], accent, 0.24);
  const trim = shadeRgb(accent, 0.1);

  return {
    name,
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.3),
    top: drawCeiling(wall),
    face: drawPanels(behind, trim, null),
    columns: { shaft: pale, trim },
    lip: shadeRgb(wall, -0.5),
    lipLit: mixRgb(accent, [255, 244, 214], 0.45),
    carpet: { field: drawWeave(shadeRgb(accent, -0.12)), trim: GOLD_DARK, trimLit: GOLD },
    stair: {
      dark: [18, 14, 24],
      deep: [28, 22, 34],
      frameLit: [238, 224, 180],
      frameShade: [112, 92, 60],
      tread: [240, 232, 214],
      riser: [150, 140, 128],
    },
    lamp: '#fff0cf',
    backdrop: '#0c0a14',
    upright: true,
    outdoors: false,
    ambient: 0.5,
  };
}

/** The Champion's hall: ivory and gold, crimson carpet and banners, the grandest of the League */
export function drawChampionHall(): SkinSpec {
  const ivory: Rgb = [236, 228, 208];
  const wall: Rgb = [56, 40, 52];
  const floor = drawInlay(ivory, GOLD, shadeRgb(GOLD_DARK, -0.1));

  return {
    name: 'hall-champion',
    floor,
    low: (x, y) => shadeRgb(floor(x, y), -0.3),
    top: drawCeiling(wall),
    face: drawPanels(wall, GOLD_DARK, CRIMSON),
    columns: { shaft: [248, 240, 220], trim: GOLD },
    lip: [30, 18, 26],
    lipLit: GOLD,
    carpet: { field: drawWeave(CRIMSON), trim: GOLD_DARK, trimLit: [246, 218, 130] },
    stair: {
      dark: [20, 12, 20],
      deep: [30, 18, 28],
      frameLit: [250, 228, 150],
      frameShade: [124, 90, 40],
      tread: [250, 240, 220],
      riser: [168, 130, 70],
    },
    lamp: '#fff3d0',
    backdrop: '#120a12',
    upright: true,
    outdoors: false,
    ambient: 0.62,
  };
}

/** Two shades of slab in a checker, each with a bevel on its lit edges and a sheen across it */
function drawSlabs(light: Rgb, dark: Rgb, grout: Rgb): Pixel {
  return (x, y) => {
    const sx = x % 8;
    const sy = y % 8;
    const base = ((x >> 3) + (y >> 3)) % 2 === 0 ? light : dark;

    if (sx === 0 || sy === 0) {
      return grout;
    }

    let colour = base;

    if (sx === 1 || sy === 1) {
      colour = shadeRgb(colour, 0.08);
    } else if ((x + y) % 16 === 6 || (x + y) % 16 === 7) {
      colour = shadeRgb(colour, 0.05);
    }

    const chance = noise(x, y, 11);

    if (chance < 0.05) {
      return shadeRgb(colour, -0.06);
    }
    return chance > 0.96 ? shadeRgb(colour, 0.06) : colour;
  };
}

/** One slab to the tile with a gold diamond inlaid in it */
function drawInlay(ivory: Rgb, gold: Rgb, edge: Rgb): Pixel {
  return (x, y) => {
    const reach = Math.abs(x - 7.5) + Math.abs(y - 7.5);

    if (x === 0 || y === 0) {
      return shadeRgb(ivory, -0.28);
    }
    if (reach >= 5.5 && reach <= 6.5) {
      return reach < 6 ? gold : edge;
    }
    if (reach < 1.6) {
      return gold;
    }
    if (x === 1 || y === 1) {
      return shadeRgb(ivory, 0.06);
    }
    return noise(x, y, 12) < 0.05 ? shadeRgb(ivory, -0.06) : ivory;
  };
}

/** The ceiling over the walls: dark stone in square panels */
function drawCeiling(base: Rgb): Pixel {
  return (x, y) => {
    if (x % 8 === 0 || y % 8 === 0) {
      return shadeRgb(base, -0.3);
    }
    return noise(x, y, 13) < 0.08 ? shadeRgb(base, 0.08) : base;
  };
}

/** A carpet's pile: the colour in a fine weave */
function drawWeave(base: Rgb): Pixel {
  return (x, y) => {
    if ((x + y) % 2 === 0) {
      return shadeRgb(base, 0.07);
    }
    return noise(x, y, 14) < 0.1 ? shadeRgb(base, -0.1) : base;
  };
}

/**
 * A panelled wall: a sunk panel edged in the trim over a dado rail, the wall's colour lit a
 * little toward the top. The Champion's panels hang a banner, edged in the trim
 */
function drawPanels(behind: Rgb, trim: Rgb, banner: Rgb | null): Pixel {
  return (x, y) => {
    const row = y - 6;

    // The dado rail along the foot, in the trim
    if (row === 7) {
      return trim;
    }
    if (row > 7) {
      return shadeRgb(behind, -0.12);
    }

    // The panel's moulding, lit on its top and left, shaded on its bottom and right
    const inside = x >= 2 && x <= 13 && row >= 0 && row <= 5;

    if (inside && (x === 2 || row === 0)) {
      return shadeRgb(trim, 0.12);
    }
    if (inside && (x === 13 || row === 5)) {
      return shadeRgb(trim, -0.3);
    }
    if (inside && banner != null && x >= 5 && x <= 10) {
      return x === 5 || x === 10 ? shadeRgb(trim, -0.1) : shadeRgb(banner, -0.03 * row);
    }
    return shadeRgb(behind, inside ? -0.08 : 0.03 * (6 - row) * 0.3);
  };
}
