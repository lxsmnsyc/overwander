import { stepEffectTime } from '../effect-clock';
import { stepAlpha } from '../pixel-look';
import { SPRITE_STANDS } from './metrics';

/**
 * The raid sites as one-tile models, the way the dungeon gate is built.
 *
 * A Max Raid is a den: a ring of rocks round a hole in the ground with a
 * pillar of light standing out of it, red, or purple and brighter for a
 * Gigantamax, and gone dark once this player has cleared it. A Totem's
 * trial site is a worn stone floor with a gold ring on it, four standing
 * stones round it, and the Totem's aura flickering over it.
 *
 * This module holds what each kind is made of, in cells, and paints the
 * light into pixels one texel per sprite pixel. The board's scene builds
 * the geometry from it ([raid-site-mesh.ts](../three/raid-site-mesh.ts)).
 * Units are cells, the origin the middle of the cell on the ground, `x`
 * east, `z` south and `y` up.
 */

/** Which kind of raid site a cell is */
export const enum RaidBeacon {
  /** A Max Raid's red pillar */
  Max = 0,
  /** A Max Raid holding a Gigantamax, in purple and brighter */
  Gigantamax = 1,
  /** A Totem's trial site */
  Totem = 2,
  /** A Max Raid this player has cleared: the hole, gone dark */
  Spent = 3,
}

type Ink = readonly [number, number, number];

interface RaidInk {
  glow: Ink;
  core: Ink;
  /** How bright the light is drawn, 0 for none */
  strength: number;
}

const INKS: Record<RaidBeacon, RaidInk> = {
  [RaidBeacon.Max]: { glow: [236, 40, 64], core: [255, 196, 200], strength: 1 },
  [RaidBeacon.Gigantamax]: { glow: [178, 64, 255], core: [244, 210, 255], strength: 1.35 },
  [RaidBeacon.Totem]: { glow: [255, 150, 36], core: [255, 236, 170], strength: 1 },
  [RaidBeacon.Spent]: { glow: [120, 40, 50], core: [160, 120, 120], strength: 0 },
};

/** A rock or standing stone: a prism narrowing from its foot to its waist, with a flat or pointed top */
export interface RaidStone {
  x: number;
  z: number;
  /** How many sides, and how far round the first corner is turned, in radians */
  sides: number;
  turn: number;
  /** The radius at the ground and at the top of the sides */
  foot: number;
  waist: number;
  /** Where the sides end, and how far the point rises over that (0 for a flat top) */
  height: number;
  apex: number;
  colour: string;
}

/** A flat disc lying on the ground */
export interface RaidDisc {
  radius: number;
  /** How high it lies, a hair over the ground so it draws over it */
  y: number;
  colour: string;
  /** Whether it gives its own light, so the night does not darken it */
  lit: boolean;
}

/** A light standing up out of the site, a quad turned round the upright to face the camera */
export interface RaidLight {
  /** How wide the quad is at its foot, and how tall, in cells */
  width: number;
  height: number;
  /** Which picture is painted into it */
  shape: 'pillar' | 'aura';
}

/** Everything one kind is made of */
export interface RaidSiteParts {
  beacon: RaidBeacon;
  stones: RaidStone[];
  /** The discs on the ground, lowest first: the floor or the hole, then the ring or the light in it */
  discs: RaidDisc[];
  /** The ring a trial floor has painted on it, as the inner and outer radius, or null */
  ring: { inner: number; outer: number; y: number; colour: string } | null;
  light: RaidLight | null;
  /** The light thrown on the ground round it, its radius, or 0 for none */
  pool: number;
  /** The light's colours, `#rrggbb` */
  glow: string;
  core: string;
}

/** The den's hole and the ring of rocks round it */
const HOLE = 0.3;
const RIM = 0.4;
const RIM_ROCKS = 11;

/** The trial floor, its ring, and the stones at its corners */
const FLOOR = 0.44;
const FLOOR_HEIGHT = 0.035;
const TRIAL_STONES = 4;
const TRIAL_REACH = 0.4;

/** How tall the den's pillar stands, in cells: up out of the top of the screen, as it always did */
export const PILLAR_HEIGHT = 24;

/** How wide the pillar is at its foot, in cells */
const PILLAR_WIDTH = 0.9;

/** The Totem's aura, in cells */
const AURA_WIDTH = 1.1;
const AURA_HEIGHT = 3.4;

/** How far the light on the ground reaches, in cells */
const POOL_REACH = 0.95;

/** How long a mote takes to climb, a shimmer to pass, and a flame to flicker, in ms */
const MOTE_RISE = 2600;
const SHIMMER = 1400;
const FLICKER = 900;
const MOTES = 9;

const ROCK = '#7d746a';
const DARK_HOLE = '#1a1312';
const TRIAL_FLOOR = '#8c8173';
const TRIAL_STONE = '#9a9084';

/** A stand-in for randomness that is the same every frame, so a rock keeps its shape */
function jitter(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;

  return value - Math.floor(value);
}

function toHex([red, green, blue]: Ink): string {
  return `#${((1 << 24) | (red << 16) | (green << 8) | blue).toString(16).slice(1)}`;
}

/** What a kind is made of, the same every time it is asked */
export function getRaidSiteParts(beacon: RaidBeacon): RaidSiteParts {
  const ink = INKS[beacon];
  const glow = toHex(ink.glow);
  const core = toHex(ink.core);

  if (beacon === RaidBeacon.Totem) {
    // Four standing stones on the floor's corners, pointed on top
    const stones: RaidStone[] = [];

    for (let at = 0; at < TRIAL_STONES; at++) {
      const angle = (at / TRIAL_STONES) * Math.PI * 2 + Math.PI / 4;

      stones.push({
        x: Math.cos(angle) * TRIAL_REACH,
        z: Math.sin(angle) * TRIAL_REACH,
        sides: 4,
        turn: angle,
        foot: 0.1,
        waist: 0.075,
        height: FLOOR_HEIGHT + 0.75,
        apex: 0.12,
        colour: TRIAL_STONE,
      });
    }
    return {
      beacon,
      stones,
      discs: [{ radius: FLOOR, y: FLOOR_HEIGHT, colour: TRIAL_FLOOR, lit: false }],
      ring: { inner: 0.24, outer: 0.29, y: FLOOR_HEIGHT + 0.002, colour: core },
      light: { width: AURA_WIDTH, height: AURA_HEIGHT, shape: 'aura' },
      pool: POOL_REACH,
      glow,
      core,
    };
  }

  // A ring of rocks round the hole, each its own size and shape
  const stones: RaidStone[] = [];

  for (let at = 0; at < RIM_ROCKS; at++) {
    const angle = (at / RIM_ROCKS) * Math.PI * 2;
    const size = 0.09 + jitter(at + 1) * 0.05;

    stones.push({
      x: Math.cos(angle) * RIM,
      z: Math.sin(angle) * RIM,
      sides: 5 + (at % 2),
      turn: jitter(at + 7) * Math.PI,
      foot: size,
      waist: size * (0.55 + jitter(at + 3) * 0.2),
      height: 0.1 + jitter(at + 5) * 0.1,
      apex: 0,
      colour: ROCK,
    });
  }
  const lit = ink.strength > 0;
  const discs: RaidDisc[] = [{ radius: HOLE + 0.03, y: 0.004, colour: DARK_HOLE, lit: false }];

  // Something in the hole lights it from below
  if (lit) {
    discs.push({ radius: HOLE * 0.8, y: 0.006, colour: glow, lit: true });
    discs.push({ radius: HOLE * 0.35, y: 0.008, colour: core, lit: true });
  }
  return {
    beacon,
    stones,
    discs,
    ring: null,
    light: lit
      ? {
          width: PILLAR_WIDTH * (beacon === RaidBeacon.Gigantamax ? 1.2 : 1),
          height: PILLAR_HEIGHT,
          shape: 'pillar',
        }
      : null,
    pool: lit ? POOL_REACH : 0,
    glow,
    core,
  };
}

/**
 * The time the light is painted at: the board's clock held to its step,
 * so the pulse, the motes and the flicker move only on the sprite clock
 */
export function getRaidTime(clock: number): number {
  return stepEffectTime(clock);
}

/** How bright the light on the ground is at this moment, 0.85 to 1, on the sprite clock */
export function getRaidPulse(beacon: RaidBeacon, clock: number): number {
  const time = getRaidTime(clock);
  const period = beacon === RaidBeacon.Totem ? FLICKER : SHIMMER;

  return 0.85 + 0.15 * Math.sin((time / period) * Math.PI * 2);
}

/**
 * The size a light is painted at, one texel per sprite pixel as it stands
 * on screen. A height standing upright is drawn `cos(lean)` as tall as it
 * is, so it gets that many fewer rows and its texels stay square
 */
export function getRaidLightSize(
  light: RaidLight,
  lean: number,
): { width: number; height: number } {
  const upright = Math.max(0.05, Math.cos(lean));

  return {
    width: Math.max(1, Math.round(light.width * SPRITE_STANDS)),
    height: Math.max(1, Math.round(light.height * SPRITE_STANDS * upright)),
  };
}

/** Pixels to paint into: `ImageData`, or anything shaped like it */
export interface RaidPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Lay a colour at a pixel, keeping the brighter of what is there, with the alpha cut to its step */
function put(into: RaidPixels, x: number, y: number, ink: Ink, alpha: number): void {
  if (x < 0 || y < 0 || x >= into.width || y >= into.height) {
    return;
  }
  const stepped = stepAlpha(alpha, x, y);
  const at = (y * into.width + x) * 4;

  if (stepped <= 0 || stepped * 255 < into.data[at + 3]) {
    return;
  }
  into.data[at] = ink[0];
  into.data[at + 1] = ink[1];
  into.data[at + 2] = ink[2];
  into.data[at + 3] = Math.round(stepped * 255);
}

/** The den's pillar: a halo, a body and a core, shimmering, with a band climbing it and motes rising */
function paintPillar(into: RaidPixels, ink: RaidInk, time: number, beacon: RaidBeacon): void {
  const { width, height } = into;
  const middle = width / 2;
  const shimmer = 1 + Math.sin((time / SHIMMER) * Math.PI * 2) * 0.06;
  const band = (time / (SHIMMER * 2)) % 1;

  // Row by row from the foot up, each narrower and fainter toward the top
  for (let row = 0; row < height; row++) {
    const up = row / Math.max(1, height - 1);
    const y = height - 1 - row;
    const narrow = (1 - up * 0.2) * shimmer;
    const fade = up < 0.55 ? 1 - (up / 0.55) * 0.3 : 0.7 * (1 - (up - 0.55) / 0.45);
    // The band climbing the beam, so it reads as moving
    const lift = Math.max(0, 1 - Math.abs(up - band) * 14) * 0.35 * (1 - band);

    for (let x = 0; x < width; x++) {
      const from = Math.abs(x + 0.5 - middle) / middle / narrow;

      if (from > 1) {
        continue;
      }
      if (from < 0.24) {
        put(into, x, y, ink.core, Math.min(1, (0.95 + lift) * ink.strength) * fade);
      } else if (from < 0.62) {
        put(into, x, y, ink.glow, Math.min(1, (0.6 + lift) * ink.strength) * fade);
      } else {
        put(into, x, y, ink.glow, Math.min(1, 0.35 * ink.strength) * fade);
      }
    }
  }

  // Motes drifting up out of the hole, a texel each
  const motes = beacon === RaidBeacon.Gigantamax ? MOTES + 4 : MOTES;

  for (let mote = 0; mote < motes; mote++) {
    const phase = (time / MOTE_RISE + mote / motes) % 1;
    const sway = Math.sin(time / 600 + mote * 2.3) * middle * 0.5 * phase;
    const x = Math.floor(middle + (jitter(mote + 3) - 0.5) * width * 0.9 + sway);
    const y = Math.floor(height - 1 - phase * height * 0.3);

    put(into, x, y, ink.core, Math.sin(phase * Math.PI));
  }
}

/** The Totem's aura: tongues of flame, each wavering on its own clock, a heart and motes */
function paintAura(into: RaidPixels, ink: RaidInk, time: number): void {
  const { width, height } = into;
  const tongues = 5;

  for (let tongue = 0; tongue < tongues; tongue++) {
    const centre = ((tongue + 0.5) / tongues) * width;
    const side = Math.abs(tongue / (tongues - 1) - 0.5) * 2;
    const flicker = Math.sin(time / FLICKER + tongue * 1.7) * 0.5 + 0.5;
    const tall = height * (0.55 + flicker * 0.3) * (1 - side * 0.45);
    const wide = (width / tongues) * 0.95;
    const sway = Math.sin(time / 500 + tongue) * wide * 0.5;

    // Each row of the tongue, narrowing to its tip and leaning with the sway
    for (let row = 0; row < tall; row++) {
      const up = row / tall;
      const half = wide * (1 - up) ** 0.7;
      const at = centre + sway * up;
      const y = height - 1 - row;
      const alpha = 0.75 * (1 - up) + 0.1;

      for (let x = Math.floor(at - half); x <= Math.ceil(at + half); x++) {
        if (Math.abs(x + 0.5 - at) <= half) {
          put(into, x, y, ink.glow, alpha);
        }
      }
    }
  }

  // A bright heart low in the middle, where the Totem would stand
  const heartX = width / 2;
  const heartY = height - height * 0.18;
  const heart = width * 0.3;

  for (let y = Math.floor(heartY - heart); y <= heartY + heart; y++) {
    for (let x = Math.floor(heartX - heart); x <= heartX + heart; x++) {
      const from = Math.hypot(x + 0.5 - heartX, y + 0.5 - heartY) / heart;

      if (from < 1) {
        put(into, x, y, ink.core, 0.6 * (1 - from));
      }
    }
  }

  // Motes rising out of it
  for (let mote = 0; mote < MOTES; mote++) {
    const phase = (time / (MOTE_RISE * 0.8) + mote / MOTES) % 1;
    const x = Math.floor(width / 2 + (jitter(mote + 11) - 0.5) * width * 0.9);
    const y = Math.floor(height - 1 - phase * height);

    put(into, x, y, ink.core, Math.sin(phase * Math.PI) * 0.85);
  }
}

/**
 * Paint a kind's standing light into pixels at this moment of the board's
 * clock: hard edges, alphas cut to their steps, one pixel per texel
 */
export function paintRaidLight(into: RaidPixels, beacon: RaidBeacon, clock: number): void {
  const ink = INKS[beacon];
  const time = getRaidTime(clock);

  into.data.fill(0);
  if (ink.strength <= 0) {
    return;
  }
  if (beacon === RaidBeacon.Totem) {
    paintAura(into, ink, time);
  } else {
    paintPillar(into, ink, time, beacon);
  }
}

/** How many texels across the light on the ground is painted */
export function getRaidPoolSize(parts: RaidSiteParts): number {
  return Math.max(1, Math.round(parts.pool * 2 * SPRITE_STANDS));
}

/** The light thrown on the ground: white, in rings of step alphas fading out, tinted where it is drawn */
export function paintRaidPool(into: RaidPixels): void {
  const middle = into.width / 2;

  into.data.fill(0);
  for (let y = 0; y < into.height; y++) {
    for (let x = 0; x < into.width; x++) {
      const from = Math.hypot(x + 0.5 - middle, y + 0.5 - middle) / middle;

      if (from < 1) {
        put(into, x, y, [255, 255, 255], 0.6 * (1 - from) ** 1.4);
      }
    }
  }
}
