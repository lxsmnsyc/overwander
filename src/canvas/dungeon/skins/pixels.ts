/**
 * Pixel helpers for the dungeon looks: a colour is three numbers, a
 * material is a function from a pixel of a 16 by 16 tile to a colour, and
 * every material repeats at the tile's size so a floor of them has no seam
 */
export type Rgb = readonly [number, number, number];

/** One pixel of a tile, from its column and row */
export type Pixel = (x: number, y: number) => Rgb;

/** A colour from hue (degrees), saturation and lightness (both 0 to 1) */
export function fromHsl(hue: number, saturation: number, lightness: number): Rgb {
  const h = (((hue % 360) + 360) % 360) / 360;
  const l = Math.min(1, Math.max(0, lightness));
  const q = l < 0.5 ? l * (1 + saturation) : l + saturation - l * saturation;
  const p = 2 * l - q;

  return [
    Math.round(readChannel(p, q, h + 1 / 3) * 255),
    Math.round(readChannel(p, q, h) * 255),
    Math.round(readChannel(p, q, h - 1 / 3) * 255),
  ];
}

function readChannel(p: number, q: number, t: number): number {
  let at = t;

  if (at < 0) {
    at += 1;
  }
  if (at > 1) {
    at -= 1;
  }
  if (at < 1 / 6) {
    return p + (q - p) * 6 * at;
  }
  if (at < 1 / 2) {
    return q;
  }
  if (at < 2 / 3) {
    return p + (q - p) * (2 / 3 - at) * 6;
  }
  return p;
}

/** A `#rrggbb` colour read into its channels, or grey for anything else */
export function readHex(hex: string): Rgb {
  const read = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);

  if (read == null) {
    return [128, 128, 128];
  }
  return [parseInt(read[1], 16), parseInt(read[2], 16), parseInt(read[3], 16)];
}

/** The colour `share` of the way from one to the other */
export function mixRgb(one: Rgb, two: Rgb, share: number): Rgb {
  return [
    Math.round(one[0] + (two[0] - one[0]) * share),
    Math.round(one[1] + (two[1] - one[1]) * share),
    Math.round(one[2] + (two[2] - one[2]) * share),
  ];
}

/** A colour taken toward black (negative) or white (positive) by that share */
export function shadeRgb(colour: Rgb, share: number): Rgb {
  return share < 0 ? mixRgb(colour, [0, 0, 0], -share) : mixRgb(colour, [255, 255, 255], share);
}

/** The colour as the `#rrggbb` a painter takes */
export function writeHex(colour: Rgb): string {
  let hex = '#';

  for (const channel of colour) {
    hex += Math.round(Math.min(255, Math.max(0, channel)))
      .toString(16)
      .padStart(2, '0');
  }
  return hex;
}

/**
 * A steady number from 0 to 1 for a pixel and a salt: the same pixel
 * always gets the same answer, which is what keeps a tile's speckle still
 */
export function noise(x: number, y: number, salt: number): number {
  let h =
    (Math.imul(x + 17, 374761393) + Math.imul(y + 29, 668265263) + Math.imul(salt, 2246822519)) | 0;

  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** How far a tile pixel is from a spot, wrapping at the tile's edge so a blob never meets a seam */
export function wrapDistance(x: number, y: number, atX: number, atY: number): number {
  const across = Math.min(Math.abs(x - atX), 16 - Math.abs(x - atX));
  const along = Math.min(Math.abs(y - atY), 16 - Math.abs(y - atY));

  return Math.hypot(across, along);
}

/** A colour's hue in degrees, for a look that is tinted by a colour it is handed */
export function readHue(colour: Rgb): number {
  const [red, green, blue] = colour;
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);

  if (high === low) {
    return 0;
  }

  const span = high - low;
  let hue: number;

  if (high === red) {
    hue = (green - blue) / span + (green < blue ? 6 : 0);
  } else if (high === green) {
    hue = (blue - red) / span + 2;
  } else {
    hue = (red - green) / span + 4;
  }
  return hue * 60;
}
