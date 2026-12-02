import { SPRITE_TICK } from '../sprites/sheet';
import { type GateCap, GateState, type GateStyle, getGateStyle } from './registry';

/**
 * The dungeon gate's shape, in cells, shared by every renderer.
 *
 * The WebGL scene builds it as geometry and the canvas fallback draws it at
 * its fixed angles, and both read the numbers here, so the two cannot drift
 * apart. The origin is the middle of the gate's cell on the ground: `x`
 * runs east, `z` runs south (toward the camera at yaw 0) and `y` up.
 *
 * Proportions follow the approved mockup, read as 36 units to a cell across
 * and 18 up. The board lays its ground back further than the mockup did, so
 * a height there takes twice the room here to look the same on screen.
 */

/** A box in cells, axis-aligned */
export interface GateBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** A band of trim, drawn as its sides only plus a rim this wide round its top edge */
export interface GateBand {
  box: GateBox;
  rim: number;
}

/**
 * The stairwell: a hole cut down through the dais tops, with steps going
 * down from the south edge to the north
 */
export interface GateWell {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** The dais top the hole opens in, and the floor it goes down to */
  top: number;
  bottom: number;
  /** South first, each lower than the one before */
  steps: readonly GateBox[];
}

/** A cap standing on a pillar: where its base sits, its shape and the colour it is drawn in */
export interface GatePlacedCap {
  x: number;
  y: number;
  z: number;
  cap: GateCap;
  colour: string;
}

/**
 * The emblem, a square that always faces the camera. The renderer draws a
 * hologram in it: the art alone, in light, with no plate behind it. Its
 * lines are `ink`, the haze round them is `haze`, and the whole is drawn
 * at `strength`, so the sky and the frame show through it
 */
export interface GateEmblemPart {
  /** Its middle */
  x: number;
  y: number;
  z: number;
  /** How wide the square is, in cells as seen on screen */
  size: number;
  /** The style's own art, or the padlock of a locked gate */
  art: 'style' | 'padlock';
  /** Drawn in greys, for a gate cleared this window */
  grey: boolean;
  ink: string;
  haze: string;
  /** How solid the hologram is drawn, 0 to 1 */
  strength: number;
  /** The light a lit emblem gives off, or null while it is dark */
  glow: string | null;
}

/** The beam from the emblem down into the stairwell, and the pool it lights there */
export interface GateBeam {
  top: number;
  bottom: number;
  topWidth: number;
  bottomWidth: number;
  /** The pool of light on the stairwell's mouth */
  pool: number;
  colour: string;
}

export interface GateParts {
  trim: string;
  /** The lower step, then the upper */
  dais: readonly GateBox[];
  /** The trim on the upper step and on each lintel */
  bands: readonly GateBand[];
  stairwell: GateWell;
  /** Four, at the corners */
  pillars: readonly GateBox[];
  /** The four lintels joining the pillar tops */
  lintel: readonly GateBox[];
  /** One per pillar, in the same order */
  caps: readonly GatePlacedCap[];
  emblem: GateEmblemPart;
  beam: GateBeam | null;
  /** The shadow under the dais, a patch this far across from the middle */
  shadow: number;
}

/** One unit of the mockup across and up, in cells */
const ACROSS = 1 / 36;
const UP = 1 / 18;

/** The two dais steps: half widths and heights */
const LOWER_HALF = 17 * ACROSS;
const LOWER_TOP = 4 * UP;
const UPPER_HALF = 14 * ACROSS;
const UPPER_TOP = 9 * UP;

/** How far a band of trim stands proud of the stone under it, so the two never share a plane */
const PROUD = 0.005;

/** The stairwell's half width, its floor, and how many steps go down */
const WELL_HALF = 6 * ACROSS;
const WELL_FLOOR = 3 * UP;
const WELL_STEPS = 4;
const STEP_HALF = 5.5 * ACROSS;

/** Where the pillars stand, how thick they are, and where the lintel frame is */
const PILLAR_AT = 11 * ACROSS;
const PILLAR_HALF = 2 * ACROSS;
const LINTEL_BOTTOM = 33 * UP;
const LINTEL_TOP = 37 * UP;
const LINTEL_HALF = 1.5 * ACROSS;
/** The pillars stand a hair above the lintels, so their tops never share a plane */
const PILLAR_TOP = LINTEL_TOP + 0.02;

/**
 * The emblem's middle and width, and where the beam starts under it. Wider
 * than the frame, so its symbol reads at the board's own zoom, and raised
 * to clear the lintels by the same margin
 */
const EMBLEM_Y = 60 * UP;
const EMBLEM_SIZE = 1.3;
const BEAM_TOP = 46 * UP;

/**
 * How high a gate reaches as drawn laid back, as a height in cells: the
 * emblem's middle, plus its whole width, since the board draws a height at
 * half the size it draws the same length across and the emblem faces the
 * camera at full size. What a box round the drawn gate measures to
 */
export const GATE_REACH = EMBLEM_Y + EMBLEM_SIZE;

/** How wide a gate is drawn at its widest, in cells as seen on screen: its emblem */
export const GATE_SPAN = EMBLEM_SIZE;

/** The greys a cleared gate's caps and emblem go */
const GREY = '#9a9a9a';
const GREY_BACK = '#7d7d7d';
const GREY_INK = '#d6d6d6';

/** Two `#rrggbb` colours mixed, `share` of the way from the first to the second */
export function mixColour(from: string, to: string, share: number): string {
  const a = Number.parseInt(from.slice(1), 16);
  const b = Number.parseInt(to.slice(1), 16);
  let mixed = 0;

  // A channel at a time, high byte first
  for (const shift of [16, 8, 0]) {
    const one = (a >> shift) & 0xff;
    const two = (b >> shift) & 0xff;

    mixed |= Math.round(one + (two - one) * share) << shift;
  }
  return `#${mixed.toString(16).padStart(6, '0')}`;
}

function createBox(half: number, y0: number, y1: number): GateBox {
  return { x0: -half, x1: half, y0, y1, z0: -half, z1: half };
}

function createStairwell(): GateWell {
  const steps: GateBox[] = [];
  const span = (2 * WELL_HALF) / WELL_STEPS;
  const drop = (UPPER_TOP - WELL_FLOOR) / (WELL_STEPS + 1);

  // From the south edge down to the north, each a step lower
  for (let step = 0; step < WELL_STEPS; step += 1) {
    steps.push({
      x0: -STEP_HALF,
      x1: STEP_HALF,
      y0: WELL_FLOOR,
      y1: UPPER_TOP - (step + 1) * drop,
      z0: WELL_HALF - (step + 1) * span,
      z1: WELL_HALF - step * span,
    });
  }
  return {
    x0: -WELL_HALF,
    x1: WELL_HALF,
    z0: -WELL_HALF,
    z1: WELL_HALF,
    top: UPPER_TOP,
    bottom: WELL_FLOOR,
    steps,
  };
}

/** The four corners the pillars stand on, north west first and round clockwise */
const CORNERS: readonly (readonly [number, number])[] = [
  [-PILLAR_AT, -PILLAR_AT],
  [PILLAR_AT, -PILLAR_AT],
  [PILLAR_AT, PILLAR_AT],
  [-PILLAR_AT, PILLAR_AT],
];

function createLintel(): GateBox[] {
  // Ends tucked inside the pillars' outer faces, so no face is shared
  const reach = PILLAR_AT + PILLAR_HALF - PROUD;

  return [
    {
      x0: -reach,
      x1: reach,
      y0: LINTEL_BOTTOM,
      y1: LINTEL_TOP,
      z0: -PILLAR_AT - LINTEL_HALF,
      z1: -PILLAR_AT + LINTEL_HALF,
    },
    {
      x0: -reach,
      x1: reach,
      y0: LINTEL_BOTTOM,
      y1: LINTEL_TOP,
      z0: PILLAR_AT - LINTEL_HALF,
      z1: PILLAR_AT + LINTEL_HALF,
    },
    {
      x0: -PILLAR_AT - LINTEL_HALF,
      x1: -PILLAR_AT + LINTEL_HALF,
      y0: LINTEL_BOTTOM,
      y1: LINTEL_TOP,
      z0: -reach,
      z1: reach,
    },
    {
      x0: PILLAR_AT - LINTEL_HALF,
      x1: PILLAR_AT + LINTEL_HALF,
      y0: LINTEL_BOTTOM,
      y1: LINTEL_TOP,
      z0: -reach,
      z1: reach,
    },
  ];
}

/** A box grown by `by` on every side but its bottom */
function growBox(box: GateBox, by: number): GateBox {
  return {
    x0: box.x0 - by,
    x1: box.x1 + by,
    y0: box.y0,
    y1: box.y1 + by,
    z0: box.z0 - by,
    z1: box.z1 + by,
  };
}

/**
 * The gate of a registered style, in one state. Pure: the same style and
 * state always answer the same parts
 */
export function gateParts(style: GateStyle, state: GateState): GateParts {
  const look = getGateStyle(style);
  const cleared = state === GateState.Cleared;
  const open = state === GateState.Open;

  // The dais, with the trim band on the upper step's top two fifths and a rim round its top
  const lower = createBox(LOWER_HALF, 0, LOWER_TOP);
  const upper = createBox(UPPER_HALF, LOWER_TOP, UPPER_TOP);
  const bandFloor = UPPER_TOP - (UPPER_TOP - LOWER_TOP) * 0.4;
  const bands: GateBand[] = [
    { box: growBox({ ...upper, y0: bandFloor, y1: UPPER_TOP }, PROUD), rim: 1.2 * ACROSS },
  ];

  // The pillars and the lintel frame, the lintels banded in trim on their top half
  const pillars: GateBox[] = [];
  const caps: GatePlacedCap[] = [];

  for (const [x, z] of CORNERS) {
    pillars.push({
      x0: x - PILLAR_HALF,
      x1: x + PILLAR_HALF,
      y0: UPPER_TOP,
      y1: PILLAR_TOP,
      z0: z - PILLAR_HALF,
      z1: z + PILLAR_HALF,
    });
    caps.push({ x, y: PILLAR_TOP, z, cap: look.caps, colour: cleared ? GREY : look.caps.colour });
  }

  const lintel = createLintel();
  const lintelMiddle = (LINTEL_BOTTOM + LINTEL_TOP) / 2;

  for (const beam of lintel) {
    bands.push({
      box: growBox({ ...beam, y0: lintelMiddle, y1: LINTEL_TOP - PROUD }, PROUD),
      rim: 0,
    });
  }

  // The emblem: the style's art, the padlock while locked, all of it grey once cleared
  const glow = mixColour(look.trim, '#ffffff', 0.5);
  const emblem: GateEmblemPart = {
    x: 0,
    y: EMBLEM_Y,
    z: 0,
    size: EMBLEM_SIZE,
    art: state === GateState.Locked ? 'padlock' : 'style',
    grey: cleared,
    ink: cleared ? GREY_INK : mixColour(look.trim, '#ffffff', open ? 0.6 : 0.35),
    haze: cleared ? GREY_BACK : look.trim,
    strength: getHologramStrength(open, cleared),
    glow: open ? glow : null,
  };

  return {
    trim: look.trim,
    dais: [lower, upper],
    bands,
    stairwell: createStairwell(),
    pillars,
    lintel,
    caps,
    emblem,
    beam: open
      ? {
          top: BEAM_TOP,
          bottom: UPPER_TOP,
          topWidth: 6.7 * ACROSS,
          bottomWidth: 12 * ACROSS,
          pool: 7 * ACROSS,
          colour: mixColour(look.trim, '#ffffff', 0.25),
        }
      : null,
    shadow: 0.6,
  };
}

/**
 * Where the light comes from, against the camera: from the viewer's left
 * shoulder, so of the two sides a gate turns to the camera the left one is
 * lit and the right one is not, whichever way the board is turned. It is
 * the screen's light, as the board's sun is, rather than the world's
 */
const LIGHT_LEFT = 0.6;
const LIGHT_FRONT = 0.8;

/** How bright a face is drawn: a top, a side toward the light, one across it, and one away */
export const GATE_SHADE_TOP = 1;
const SHADE_LIT = 1;
const SHADE_SIDE = 0.76;
const SHADE_AWAY = 0.6;

/** How squarely a side has to face the light, or away from it, to be drawn lit or in shade */
const SHADE_FACING = 0.3;

/** How much of a top's brightness a slope gains per unit it tips up */
const SLOPE_LIFT = 0.25;

/** The warm cast the root sheet's grey stone is drawn in, as the mockup's stone is */
export const GATE_STONE = '#ece4d4';

/** The stairwell's dark, how much darker its floor is, and how much darker each step down is drawn */
export const GATE_WELL_DARK = '#4a4438';
export const GATE_WELL_FLOOR_DARKEN = 0.8;
export const GATE_STEP_SHADES: readonly number[] = [0.96, 0.84, 0.72, 0.6];

/**
 * Which way the light comes from across the ground, `[x, z]`, for a camera
 * turned `yaw` radians. Every renderer shades the gate by it
 */
export function getGateLight(yaw: number): [x: number, z: number] {
  return [
    -Math.cos(yaw) * LIGHT_LEFT + Math.sin(yaw) * LIGHT_FRONT,
    Math.sin(yaw) * LIGHT_LEFT + Math.cos(yaw) * LIGHT_FRONT,
  ];
}

/** How bright a face with this normal is drawn, with the light coming from `toward` */
export function getGateShade(
  normal: readonly [x: number, y: number, z: number],
  towardX: number,
  towardZ: number,
): number {
  const [nx, ny, nz] = normal;

  if (ny > 0.7) {
    return GATE_SHADE_TOP;
  }

  // Sides by how squarely they face the light, slopes lifted toward a top
  const length = Math.hypot(nx, nz) || 1;
  const toward = (nx * towardX + nz * towardZ) / length;
  let shade = SHADE_SIDE;

  if (toward > SHADE_FACING) {
    shade = SHADE_LIT;
  } else if (toward < -SHADE_FACING) {
    shade = SHADE_AWAY;
  }
  return Math.min(GATE_SHADE_TOP, shade + Math.max(0, ny) * SLOPE_LIFT);
}

/** How solid an open, a locked and a cleared gate's hologram is drawn */
function getHologramStrength(open: boolean, cleared: boolean): number {
  if (open) {
    return 0.9;
  }
  return cleared ? 0.45 : 0.65;
}

/** How many sprite ticks one step of the beam's pulse holds: every second tick, 12 steps a second */
const PULSE_TICKS = 2;

/** How many steps one breath of the beam takes */
const PULSE_STEPS = 24;

/**
 * How bright the beam is at this moment of the board's clock, from 0.7 to 1.
 * It steps on the sprite clock rather than every display frame
 */
export function getBeamPulse(clock: number): number {
  const step = Math.floor(clock / (SPRITE_TICK * PULSE_TICKS)) % PULSE_STEPS;

  return 0.85 + 0.15 * Math.sin((step / PULSE_STEPS) * Math.PI * 2);
}

/** How far a lit hologram rises and falls over its rest, in cells */
const BOB_REACH = 0.06;

/**
 * How far a lit emblem floats above its rest at this moment of the board's
 * clock, in cells. It steps with the beam's pulse, so a board that redraws
 * on the pulse draws every step of it
 */
export function getEmblemBob(clock: number): number {
  const step = Math.floor(clock / (SPRITE_TICK * PULSE_TICKS)) % PULSE_STEPS;

  return BOB_REACH * Math.sin((step / PULSE_STEPS) * Math.PI * 2);
}
