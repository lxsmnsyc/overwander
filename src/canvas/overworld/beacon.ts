import { EFFECT_STEP, stepEffectTime } from '../effect-clock';
import { stepAlpha } from '../pixel-look';
import { SPRITE_STANDS } from './metrics';

/**
 * The raid sites as one-tile models, the way the dungeon gate is built.
 *
 * A Max Raid is a den: a ring of rocks round a hole in the ground with a
 * pillar of light standing out of it, red, or purple and brighter for a
 * Gigantamax, and gone dark once this player has cleared it. A Totem's
 * trial site is a worn stone floor with a gold ring on it, four standing
 * stones round it, and the Totem's aura flickering over it. An Alpha's
 * clearing is trampled earth round a big boulder, with red eyes over it
 * while the Alpha is home. A Noble's arena is a raised stone ring with a
 * shrine gate behind it and two braziers that burn while the Noble is in
 * residence. A Tera raid is a cluster of crystal grown out of a bed of
 * rock, glinting while somebody is sealed in it.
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
  /** An Alpha's clearing with the Alpha at home, and without it */
  Alpha = 4,
  AlphaQuiet = 5,
  /** A Noble's arena with the Noble in residence, and without it */
  Noble = 6,
  NobleQuiet = 7,
  /** A Tera crystal with somebody sealed in it, and without */
  Tera = 8,
  TeraQuiet = 9,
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
  [RaidBeacon.Alpha]: { glow: [230, 24, 32], core: [255, 170, 160], strength: 1 },
  [RaidBeacon.AlphaQuiet]: { glow: [230, 24, 32], core: [255, 170, 160], strength: 0 },
  [RaidBeacon.Noble]: { glow: [255, 150, 40], core: [255, 238, 180], strength: 1 },
  [RaidBeacon.NobleQuiet]: { glow: [255, 150, 40], core: [255, 238, 180], strength: 0 },
  [RaidBeacon.Tera]: { glow: [110, 210, 255], core: [255, 236, 255], strength: 1 },
  [RaidBeacon.TeraQuiet]: { glow: [110, 210, 255], core: [255, 236, 255], strength: 0 },
};

/** The colours a Tera crystal's glints come in, so the cluster reads as many-coloured */
const TERA_GLINTS: readonly Ink[] = [
  [255, 255, 255],
  [140, 230, 255],
  [255, 170, 230],
  [255, 236, 140],
];

/**
 * A rock, a standing stone, a crystal or a brazier's bowl: a prism running
 * from its foot to its waist, with a flat or pointed top
 */
export interface RaidStone {
  x: number;
  z: number;
  /** How high its foot stands, 0 on the ground */
  base?: number;
  /** How far its top leans across the ground, per cell it rises */
  lean?: readonly [x: number, z: number];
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
  /** Colours its sides take in turn instead, for a crystal's facets */
  facets?: readonly string[];
}

/** A box standing square to the cell: a gate's post or a beam across it */
export interface RaidBlock {
  /** Its middle across the ground, and how wide it runs along `x` and `z` */
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Where it starts and ends going up */
  bottom: number;
  top: number;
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

/** What a standing light is painted as */
export type RaidLightShape = 'pillar' | 'aura' | 'flame' | 'eyes' | 'glint';

/** A light standing up out of the site, a quad turned round the upright to face the camera */
export interface RaidLight {
  /** Where its foot stands in the cell, and how high */
  x: number;
  z: number;
  y: number;
  /** How wide the quad is at its foot, and how tall, in cells */
  width: number;
  height: number;
  /** Which picture is painted into it */
  shape: RaidLightShape;
  /** How far round its own clock it runs, 0 to 1, so two of a kind do not move as one */
  phase: number;
}

/** Everything one kind is made of */
export interface RaidSiteParts {
  beacon: RaidBeacon;
  /**
   * How much larger than one tile the model is drawn. The stones, blocks,
   * discs and ring are given for one tile and grown by this in the scene;
   * the lights and the pool are already given at the grown size
   */
  scale: number;
  stones: RaidStone[];
  blocks: RaidBlock[];
  /** The discs on the ground, lowest first: the floor or the hole, then the ring or the light in it */
  discs: RaidDisc[];
  /** The ring a trial floor has painted on it, as the inner and outer radius, or null */
  ring: { inner: number; outer: number; y: number; colour: string } | null;
  /** The lights standing over it, none for a site that is dark */
  lights: RaidLight[];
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

/** The Alpha's boulder, where it stands and how tall, and its eyes over it */
const BOULDER_AT = [0.04, -0.12] as const;
const BOULDER_HEIGHT = 0.5;
const EYES_WIDTH = 0.7;
const EYES_HEIGHT = 0.36;

/** The Noble's arena: its raised floor, its braziers and its shrine gate */
const ARENA = 0.46;
const ARENA_HEIGHT = 0.05;
const BRAZIER_REACH = [0.3, 0.27] as const;
const BRAZIER_HEIGHT = 0.3;
const FLAME_WIDTH = 0.3;
const FLAME_HEIGHT = 0.5;
const GATE_BACK = -0.3;
const GATE_POSTS = 0.27;
const GATE_TOP = 0.74;

/** The Tera crystal's tall shard, and the glints round the cluster */
const CRYSTAL_HEIGHT = 0.72;
const GLINT_WIDTH = 0.9;
const GLINT_HEIGHT = 1.8;

/** How far the light on the ground reaches, in cells */
const POOL_REACH = 0.95;

/** How long a mote takes to climb, a shimmer to pass, and a flame to flicker, in ms */
const MOTE_RISE = 2600;
const SHIMMER = 1400;
const FLICKER = 900;
const MOTES = 9;
/** How long between an Alpha's blinks, and how long one lasts, in ms */
const BLINK = 3200;
const BLINK_SHUT = 170;
/** How long a Tera glint takes to flare and fade, in ms */
const TWINKLE = 1100;

const ROCK = '#7d746a';
const DARK_HOLE = '#1a1312';
const TRIAL_FLOOR = '#8c8173';
const TRIAL_STONE = '#9a9084';
const TRAMPLED = '#7a6248';
const BOULDER = '#857b70';
const ARENA_FLOOR = '#a39a8c';
const ARENA_RING = '#c9a24a';
const GATE_RED = '#b8402c';
const GATE_ROOF = '#3a2c28';
const BRAZIER = '#4c4541';
const ROCK_BED = '#6d655c';
const CRYSTAL_LIT: readonly string[] = ['#a8ecff', '#f2b8ee', '#d6f6ff', '#ffe6a8'];
const CRYSTAL_DARK: readonly string[] = ['#7d8c96', '#8f8796', '#9aa4ab', '#8a8a86'];

/** A stand-in for randomness that is the same every frame, so a rock keeps its shape */
function jitter(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;

  return value - Math.floor(value);
}

function toHex([red, green, blue]: Ink): string {
  return `#${((1 << 24) | (red << 16) | (green << 8) | blue).toString(16).slice(1)}`;
}

/** A light standing at the middle of the cell on the ground */
function createLight(
  shape: RaidLightShape,
  width: number,
  height: number,
  at: Partial<Pick<RaidLight, 'x' | 'z' | 'y' | 'phase'>> = {},
): RaidLight {
  return { x: 0, z: 0, y: 0, phase: 0, ...at, width, height, shape };
}

/** Rocks in a ring round the middle, each its own size and shape */
function addRockRing(
  into: RaidStone[],
  count: number,
  reach: number,
  size: number,
  seed: number,
): void {
  for (let at = 0; at < count; at++) {
    const angle = (at / count) * Math.PI * 2 + jitter(at + seed) * 0.3;
    const across = size + jitter(at + seed + 1) * size * 0.55;

    into.push({
      x: Math.cos(angle) * reach,
      z: Math.sin(angle) * reach,
      sides: 5 + (at % 2),
      turn: jitter(at + seed + 7) * Math.PI,
      foot: across,
      waist: across * (0.55 + jitter(at + seed + 3) * 0.2),
      height: across + jitter(at + seed + 5) * across,
      apex: 0,
      colour: ROCK,
    });
  }
}

/** A Max Raid's den: rocks round a hole, lit from below and with a pillar out of it while a boss is in */
function getDenParts(
  beacon: RaidBeacon,
  ink: RaidInk,
  glow: string,
  core: string,
): Omit<RaidSiteParts, 'scale'> {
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
    blocks: [],
    discs,
    ring: null,
    lights: lit
      ? [
          createLight(
            'pillar',
            PILLAR_WIDTH * (beacon === RaidBeacon.Gigantamax ? 1.2 : 1),
            PILLAR_HEIGHT,
          ),
        ]
      : [],
    pool: lit ? POOL_REACH : 0,
    glow,
    core,
  };
}

/** A Totem's trial site: a stone floor with a ring, four pointed stones and the aura over it */
function getTrialParts(
  beacon: RaidBeacon,
  glow: string,
  core: string,
): Omit<RaidSiteParts, 'scale'> {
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
    blocks: [],
    discs: [{ radius: FLOOR, y: FLOOR_HEIGHT, colour: TRIAL_FLOOR, lit: false }],
    ring: { inner: 0.24, outer: 0.29, y: FLOOR_HEIGHT + 0.002, colour: core },
    lights: [createLight('aura', AURA_WIDTH, AURA_HEIGHT)],
    pool: POOL_REACH,
    glow,
    core,
  };
}

/** An Alpha's clearing: trampled earth, a big boulder at the back, and its eyes over it while it is home */
function getClearingParts(
  beacon: RaidBeacon,
  ink: RaidInk,
  glow: string,
  core: string,
): Omit<RaidSiteParts, 'scale'> {
  const lit = ink.strength > 0;
  const stones: RaidStone[] = [
    {
      x: BOULDER_AT[0],
      z: BOULDER_AT[1],
      sides: 7,
      turn: 0.4,
      foot: 0.26,
      waist: 0.17,
      height: BOULDER_HEIGHT,
      apex: 0.07,
      colour: BOULDER,
    },
  ];

  // Rocks it knocked loose, along the front of the clearing
  for (let at = 0; at < 5; at++) {
    const angle = Math.PI * (0.1 + at * 0.2) + jitter(at + 21) * 0.2;
    const size = 0.045 + jitter(at + 23) * 0.035;

    stones.push({
      x: Math.cos(angle) * 0.36,
      z: Math.sin(angle) * 0.36,
      sides: 5,
      turn: jitter(at + 25) * Math.PI,
      foot: size,
      waist: size * 0.6,
      height: size * 1.3,
      apex: 0,
      colour: ROCK,
    });
  }
  return {
    beacon,
    stones,
    blocks: [],
    discs: [{ radius: 0.46, y: 0.003, colour: TRAMPLED, lit: false }],
    ring: null,
    lights: lit
      ? [
          createLight('eyes', EYES_WIDTH, EYES_HEIGHT, {
            x: BOULDER_AT[0],
            z: BOULDER_AT[1],
            y: BOULDER_HEIGHT + 0.08,
          }),
        ]
      : [],
    pool: lit ? POOL_REACH * 0.8 : 0,
    glow,
    core,
  };
}

/** A Noble's arena: a raised stone ring, a shrine gate behind it and two braziers before it */
function getArenaParts(
  beacon: RaidBeacon,
  ink: RaidInk,
  glow: string,
  core: string,
): Omit<RaidSiteParts, 'scale'> {
  const lit = ink.strength > 0;
  const stones: RaidStone[] = [];
  const lights: RaidLight[] = [];

  // A brazier at each front corner: a post, a bowl on it, and a flame in the bowl while the Noble is home
  for (const [index, side] of [-1, 1].entries()) {
    const x = side * BRAZIER_REACH[0];
    const z = BRAZIER_REACH[1];

    stones.push({
      x,
      z,
      base: ARENA_HEIGHT,
      sides: 4,
      turn: Math.PI / 4,
      foot: 0.04,
      waist: 0.035,
      height: BRAZIER_HEIGHT - 0.07,
      apex: 0,
      colour: BRAZIER,
    });
    stones.push({
      x,
      z,
      base: BRAZIER_HEIGHT - 0.07,
      sides: 6,
      turn: 0,
      foot: 0.045,
      waist: 0.085,
      height: BRAZIER_HEIGHT,
      apex: 0,
      colour: BRAZIER,
    });
    if (lit) {
      lights.push(
        createLight('flame', FLAME_WIDTH, FLAME_HEIGHT, {
          x,
          z,
          y: BRAZIER_HEIGHT - 0.02,
          phase: index * 0.37,
        }),
      );
    }
  }

  // The shrine gate across the back: two posts, a tie beam and the dark roof beam over it
  const back = GATE_BACK;
  const blocks: RaidBlock[] = [
    {
      x: -GATE_POSTS,
      z: back,
      width: 0.06,
      depth: 0.06,
      bottom: ARENA_HEIGHT,
      top: GATE_TOP,
      colour: GATE_RED,
    },
    {
      x: GATE_POSTS,
      z: back,
      width: 0.06,
      depth: 0.06,
      bottom: ARENA_HEIGHT,
      top: GATE_TOP,
      colour: GATE_RED,
    },
    {
      x: 0,
      z: back,
      width: GATE_POSTS * 2 + 0.1,
      depth: 0.05,
      bottom: GATE_TOP - 0.15,
      top: GATE_TOP - 0.1,
      colour: GATE_RED,
    },
    {
      x: 0,
      z: back,
      width: GATE_POSTS * 2 + 0.24,
      depth: 0.09,
      bottom: GATE_TOP,
      top: GATE_TOP + 0.07,
      colour: GATE_ROOF,
    },
  ];

  return {
    beacon,
    stones,
    blocks,
    discs: [{ radius: ARENA, y: ARENA_HEIGHT, colour: ARENA_FLOOR, lit: false }],
    ring: { inner: 0.27, outer: 0.31, y: ARENA_HEIGHT + 0.002, colour: ARENA_RING },
    lights,
    pool: lit ? POOL_REACH : 0,
    glow,
    core,
  };
}

/** A Tera raid: a cluster of crystal grown out of a bed of rock, glinting while somebody is sealed in it */
function getCrystalParts(
  beacon: RaidBeacon,
  ink: RaidInk,
  glow: string,
  core: string,
): Omit<RaidSiteParts, 'scale'> {
  const lit = ink.strength > 0;
  const facets = lit ? CRYSTAL_LIT : CRYSTAL_DARK;
  const stones: RaidStone[] = [];

  addRockRing(stones, 8, 0.34, 0.06, 31);

  // The tall shard in the middle, and smaller ones leaning out of its foot
  stones.push({
    x: 0,
    z: 0,
    sides: 6,
    turn: 0.3,
    foot: 0.14,
    waist: 0.12,
    height: CRYSTAL_HEIGHT,
    apex: 0.22,
    colour: facets[0],
    facets,
  });
  for (let at = 0; at < 5; at++) {
    const angle = (at / 5) * Math.PI * 2 + 0.5;
    const tall = 0.24 + jitter(at + 41) * 0.16;

    stones.push({
      x: Math.cos(angle) * 0.14,
      z: Math.sin(angle) * 0.14,
      lean: [Math.cos(angle) * 0.4, Math.sin(angle) * 0.4],
      sides: 5,
      turn: angle,
      foot: 0.07,
      waist: 0.06,
      height: tall,
      apex: 0.1,
      colour: facets[(at + 1) % facets.length],
      facets: [facets[(at + 1) % facets.length], facets[(at + 2) % facets.length]],
    });
  }
  return {
    beacon,
    stones,
    blocks: [],
    discs: [{ radius: 0.42, y: 0.004, colour: ROCK_BED, lit: false }],
    ring: null,
    lights: lit ? [createLight('glint', GLINT_WIDTH, GLINT_HEIGHT)] : [],
    pool: lit ? POOL_REACH * 0.85 : 0,
    glow,
    core,
  };
}

/**
 * How much larger than its tile each kind is drawn. A landmark is a place
 * to travel to, so it is drawn bigger than the tile it is pressed on,
 * the way a tree is
 */
const SITE_SCALES: Record<RaidBeacon, number> = {
  [RaidBeacon.Max]: 1.6,
  [RaidBeacon.Gigantamax]: 1.6,
  [RaidBeacon.Spent]: 1.6,
  [RaidBeacon.Totem]: 2,
  [RaidBeacon.Alpha]: 2,
  [RaidBeacon.AlphaQuiet]: 2,
  [RaidBeacon.Noble]: 2,
  [RaidBeacon.NobleQuiet]: 2,
  [RaidBeacon.Tera]: 1.8,
  [RaidBeacon.TeraQuiet]: 1.8,
};

/** A kind's parts for one tile, grown to its scale: the lights and the pool here, the solid parts in the scene */
function growSite(parts: Omit<RaidSiteParts, 'scale'>): RaidSiteParts {
  const scale = SITE_SCALES[parts.beacon];
  const lights: RaidLight[] = [];

  // The pillar and the aura keep their height: the pillar runs off the top
  // of the screen either way, and a taller aura would hide the site
  for (const light of parts.lights) {
    lights.push({
      ...light,
      x: light.x * scale,
      y: light.y * scale,
      z: light.z * scale,
      width: light.width * scale,
      height:
        light.shape === 'pillar' || light.shape === 'aura' ? light.height : light.height * scale,
    });
  }
  return { ...parts, scale, lights, pool: parts.pool * scale };
}

/** What a kind is made of, the same every time it is asked */
export function getRaidSiteParts(beacon: RaidBeacon): RaidSiteParts {
  return growSite(getTileParts(beacon));
}

/** What a kind is made of on one tile */
function getTileParts(beacon: RaidBeacon): Omit<RaidSiteParts, 'scale'> {
  const ink = INKS[beacon];
  const glow = toHex(ink.glow);
  const core = toHex(ink.core);

  switch (beacon) {
    case RaidBeacon.Totem:
      return getTrialParts(beacon, glow, core);
    case RaidBeacon.Alpha:
    case RaidBeacon.AlphaQuiet:
      return getClearingParts(beacon, ink, glow, core);
    case RaidBeacon.Noble:
    case RaidBeacon.NobleQuiet:
      return getArenaParts(beacon, ink, glow, core);
    case RaidBeacon.Tera:
    case RaidBeacon.TeraQuiet:
      return getCrystalParts(beacon, ink, glow, core);
    default:
      return getDenParts(beacon, ink, glow, core);
  }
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
  const period = beacon === RaidBeacon.Totem || beacon === RaidBeacon.Noble ? FLICKER : SHIMMER;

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

/** Tongues of flame along the foot, each wavering on its own clock, with a heart low in the middle */
function paintFlames(
  into: RaidPixels,
  ink: RaidInk,
  time: number,
  tongues: number,
  motes: number,
): void {
  const { width, height } = into;

  for (let tongue = 0; tongue < tongues; tongue++) {
    const centre = ((tongue + 0.5) / tongues) * width;
    const side = tongues > 1 ? Math.abs(tongue / (tongues - 1) - 0.5) * 2 : 0;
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

  // A bright heart low in the middle, where the fire is hottest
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
  for (let mote = 0; mote < motes; mote++) {
    const phase = (time / (MOTE_RISE * 0.8) + mote / motes) % 1;
    const x = Math.floor(width / 2 + (jitter(mote + 11) - 0.5) * width * 0.9);
    const y = Math.floor(height - 1 - phase * height);

    put(into, x, y, ink.core, Math.sin(phase * Math.PI) * 0.85);
  }
}

/** An Alpha's eyes in the dark over its boulder: two slanted red glints that blink now and then */
function paintEyes(into: RaidPixels, ink: RaidInk, time: number): void {
  const { width, height } = into;

  // Shut for a moment every few seconds
  if (time % BLINK < BLINK_SHUT) {
    return;
  }
  const glare = 0.8 + 0.2 * Math.sin((time / SHIMMER) * Math.PI * 2);
  const middle = height / 2;
  const eye = Math.max(2, Math.round(width * 0.22));
  const gap = Math.max(1, Math.round(width * 0.12));

  // Each eye a short bar slanting down toward the middle, with a glow round it
  for (const side of [-1, 1]) {
    const inner = width / 2 + side * (gap / 2);

    for (let step = 0; step < eye; step++) {
      const x = Math.floor(inner + side * step);
      const y = Math.floor(middle - (step / eye) * Math.max(1, height * 0.25));

      put(into, x, y, ink.core, glare);
      put(into, x, y - 1, ink.glow, glare * 0.6);
      put(into, x, y + 1, ink.glow, glare * 0.45);
    }
  }
}

/** A Tera crystal's glints: four-pointed sparkles flaring and fading round it, in many colours, and motes rising */
function paintGlints(into: RaidPixels, ink: RaidInk, time: number): void {
  const { width, height } = into;
  const sparks = 7;

  for (let spark = 0; spark < sparks; spark++) {
    const phase = (time / TWINKLE + jitter(spark + 51)) % 1;
    const flare = Math.sin(phase * Math.PI);

    if (flare < 0.2) {
      continue;
    }
    // Each glint flares at a new place every time round
    const round = Math.floor(time / TWINKLE + jitter(spark + 51));
    const x = Math.floor((0.15 + jitter(spark * 7 + round) * 0.7) * width);
    const y = Math.floor(height * (0.35 + jitter(spark * 3 + round + 9) * 0.6));
    const reach = Math.round(flare * 2.4);
    const colour = TERA_GLINTS[(spark + round) % TERA_GLINTS.length];

    put(into, x, y, colour, flare);
    for (let arm = 1; arm <= reach; arm++) {
      const fade = flare * (1 - arm / (reach + 1));

      put(into, x - arm, y, colour, fade);
      put(into, x + arm, y, colour, fade);
      put(into, x, y - arm, colour, fade);
      put(into, x, y + arm, colour, fade);
    }
  }

  // Motes drifting up off the crystal
  for (let mote = 0; mote < MOTES; mote++) {
    const phase = (time / MOTE_RISE + mote / MOTES) % 1;
    const x = Math.floor(width / 2 + (jitter(mote + 61) - 0.5) * width * 0.5);
    const y = Math.floor(height - 1 - (0.3 + phase * 0.7) * height);

    put(into, x, y, mote % 2 === 0 ? ink.core : ink.glow, Math.sin(phase * Math.PI) * 0.85);
  }
}

/**
 * Paint one of a kind's standing lights into pixels at this moment of the
 * board's clock: hard edges, alphas cut to their steps, one pixel per texel
 */
export function paintRaidLight(
  into: RaidPixels,
  beacon: RaidBeacon,
  light: RaidLight,
  clock: number,
): void {
  const ink = INKS[beacon];
  // A light's own phase is a share of its slowest clock, so two flames do not move as one,
  // held to whole steps so every light still turns over on the same beat
  const offset = Math.round((light.phase * MOTE_RISE) / EFFECT_STEP) * EFFECT_STEP;
  const time = getRaidTime(clock + offset);

  into.data.fill(0);
  if (ink.strength <= 0) {
    return;
  }
  switch (light.shape) {
    case 'pillar':
      paintPillar(into, ink, time, beacon);
      break;
    case 'aura':
      paintFlames(into, ink, time, 5, MOTES);
      break;
    case 'flame':
      paintFlames(into, ink, time, 2, 3);
      break;
    case 'eyes':
      paintEyes(into, ink, time);
      break;
    case 'glint':
      paintGlints(into, ink, time);
      break;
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
