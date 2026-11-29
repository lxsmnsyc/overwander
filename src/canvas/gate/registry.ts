/**
 * The dungeon gate styles, one per dungeon kind.
 *
 * Every dungeon entrance is the same model on one tile (see
 * [parts.ts](./parts.ts)). A kind only says what makes its gate its own:
 * the trim colour on the dais and the lintels, the cap on each pillar and
 * the emblem in the frame. A kind registers its style from its own code,
 * so this file never lists them, and nothing is registered until a kind
 * asks: a board with no gates loads nothing for them.
 */

/**
 * Which dungeon a gate belongs to. Append-only: a new kind takes the next
 * number at the end, since a number may already be stored or sent
 */
export const enum GateStyle {
  LeagueGate = 0,
  // 1 was the Hall of Fame, retired with the Champion lot
  LegendaryLair = 2,
  Summit = 3,
  CompanionTrail = 4,
  EndlessStair = 5,
  BattleFrontier = 6,
}

/** What a gate shows about the player's standing with its dungeon */
export const enum GateState {
  /** The way in: emblem lit, beam on */
  Open = 0,
  /** Cleared this window: emblem and caps grey, beam out */
  Cleared = 1,
  /** Not open to this player yet: a padlock emblem, no beam */
  Locked = 2,
}

/** A gate as the board is handed it: which dungeon's, and in which state */
export interface BoardGate {
  style: GateStyle;
  state: GateState;
}

/**
 * The cap on top of each pillar, as a solid of revolution: rings from the
 * pillar top up, each a height above the top and a radius, joined by
 * `sides` flat faces. A ring of radius 0 is a point. Both renderers draw it
 * the same way, so a new cap is a new ring list rather than new drawing code
 */
export interface GateCap {
  /** How many flat faces go round, 4 for a point, 8 or more for something round */
  sides: number;
  /** How far the first corner is turned from the x axis, in radians */
  turn: number;
  /** From the bottom up: `[height, radius]` in cells */
  rings: readonly (readonly [height: number, radius: number])[];
  /** The cap's own colour, as `#rrggbb` */
  colour: string;
}

/**
 * Paints the emblem's art into a square of `size` pixels at the top left of
 * `target`. It draws at once: art from an image is loaded before the style
 * registers. `trim` is the style's trim colour, for art that wants it, and
 * `grey` asks for the art's grey form, for a gate cleared this window
 */
export type GateEmblem = (
  target: CanvasRenderingContext2D,
  size: number,
  trim: string,
  grey: boolean,
) => void;

/** What one dungeon kind registers */
export interface GateLook {
  /** The trim colour on the dais and the lintels, as `#rrggbb` */
  trim: string;
  caps: GateCap;
  emblem: GateEmblem;
}

const styles = new Map<GateStyle, GateLook>();

/** Register a kind's gate. A style registered twice throws, since two kinds would fight over it */
export function registerGateStyle(style: GateStyle, look: GateLook): void {
  if (styles.has(style)) {
    throw new Error(`gate style ${style} is already registered`);
  }
  styles.set(style, look);
}

/** A registered kind's gate. Throws for a style no kind has registered */
export function getGateStyle(style: GateStyle): GateLook {
  const look = styles.get(style);

  if (look == null) {
    throw new Error(`gate style ${style} is not registered`);
  }
  return look;
}

/** Whether a kind has registered this style yet, for code that must not register it twice */
export function hasGateStyle(style: GateStyle): boolean {
  return styles.has(style);
}

/** Every registered style, in the order they registered */
export function getGateStyles(): GateStyle[] {
  return [...styles.keys()];
}

/** A pyramid point on each pillar, the League gate's */
export function createPointCap(colour: string): GateCap {
  return {
    sides: 4,
    turn: Math.PI / 4,
    rings: [
      [0, 0.1],
      [0.36, 0],
    ],
    colour,
  };
}

/** A faceted orb on each pillar */
export function createOrbCap(colour: string): GateCap {
  const radius = 0.095;
  const rings: [number, number][] = [];

  // Five rings from the south pole to the north, so the orb is flat faced like the stone
  for (let ring = 0; ring <= 5; ring += 1) {
    const angle = (ring / 5) * Math.PI;

    rings.push([radius - Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  return { sides: 8, turn: 0, rings, colour };
}

/** A tall crystal on each pillar, the legendary lair's */
export function createCrystalCap(colour: string): GateCap {
  return {
    sides: 4,
    turn: 0,
    rings: [
      [0, 0],
      [0.16, 0.065],
      [0.44, 0],
    ],
    colour,
  };
}
