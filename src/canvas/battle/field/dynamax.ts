import type { SpriteQuad } from '../../../canvas/sprites/placement';
import { cornersOf } from '../../../canvas/sprites/placement';
import type { QuadPoint } from '../../../canvas/gl/quad-batch';
import type { Point } from '../../../canvas/sprites/sheet';
import type { Baked } from '../../../canvas/bakery';
import type { SlotBatch } from './draw';
import { DYNAMAX_GLOW, GIGANTAMAX_GLOW } from './metrics';
import { quantizeImage } from '../../pixel-look';

/**
 * How a Dynamaxed pokemon looks beyond its size: a red glow round it,
 * its body washed red, and three storm clouds swirling over its head. Both
 * renderers draw it, the batch through `wash` quads and baked puffs and
 * the 2D context with a scratch canvas and gradients.
 */

/** One pulse of the glow and the wash, over 2 pi */
const PULSE = 260;

/** How far each ring of the glow reaches past the body, and how strong it is */
const HALO = [
  { spread: 1.12, strength: 0.3 },
  { spread: 1.06, strength: 0.55 },
] as const;

/** How much of the body the red covers, at the low and the high of the pulse */
const WASH_LOW = 0.5;
const WASH_HIGH = 0.66;

/** The clouds: three comets over the head, and how long a radian of turn takes */
export const CLOUDS = 3;
const TURN = 900;
/** How wide the orbit is against the body, and how flat it looks from the camera */
const RING_REACH = 1.1;
const RING_TILT = 0.34;
/** How far above the crown the orbit's middle sits, against its own depth */
const RING_LIFT = 0.9;
/** Each cloud's head against the orbit, and how far it swells and how fast */
const PUFF_SIZE = 0.34;
const PUFF_SWELL = 0.04;
const PUFF_BREATH = 650;
/** The tail: how many puffs trail each head, how far apart in radians, and how thin it ends */
const TAIL = 8;
const TAIL_STEP = 0.15;
const TAIL_END = 0.2;
/** Clouds are solid: the tail thins by size, never by fading */
const CLOUD_ALPHA = 1;
const GLOW_ALPHA = 0.5;
/** How fast the red light inside them flickers */
const FLICKER = 170;

/** The clouds' own dark red, lit from inside by the glow colour */
const CLOUD = '#4a0a1c';

/**
 * How many texels across a puff is baked at, at most and at least. A
 * puff is baked at the size it is drawn, one texel per pixel of the
 * effect grid, so its pixels are the grid's
 */
const PUFF_TEXELS_MOST = 64;
const PUFF_TEXELS_LEAST = 2;

/** The texels a puff spans before the grid is known: a stand-in for the 2D-only path */
const PUFF_TEXELS_FALLBACK = 24;

/** What the look needs of a slot: how far it has grown, and which red it takes */
export interface GiantLook {
  share: number;
  tint: string;
  /** From 0 to 1, the pulse at this instant */
  pulse: number;
}

/** Where its body is: the frame it is drawn from, its feet and middle, and how wide it is */
export interface GiantBody {
  quad: SpriteQuad;
  foot: Point;
  middle: Point | null;
  /** Half the width of the body, from its shadow */
  reach: number;
}

export function giantLookOf(giant: number, gigantamax: boolean, clock: number): GiantLook | null {
  if (giant <= 0) {
    return null;
  }
  return {
    share: giant,
    tint: gigantamax ? GIGANTAMAX_GLOW : DYNAMAX_GLOW,
    pulse: 0.5 + 0.5 * Math.sin(clock / PULSE),
  };
}

/** Four corners pushed out from their own middle by a factor */
export function spreadCorners(points: QuadPoint[], factor: number): QuadPoint[] {
  let cx = 0;
  let cy = 0;

  for (const point of points) {
    cx += point.x / points.length;
    cy += point.y / points.length;
  }

  const spread: QuadPoint[] = [];

  for (const point of points) {
    spread.push({ x: cx + (point.x - cx) * factor, y: cy + (point.y - cy) * factor });
  }
  return spread;
}

/** The three lobes of a puff, against its radius, so a puff reads as cloud rather than as a disc */
const LOBES = [
  { dx: 0, dy: 0, r: 1 },
  { dx: -0.42, dy: 0.18, r: 0.68 },
  { dx: 0.44, dy: 0.12, r: 0.72 },
] as const;

/** One lumpy puff around a point, in a colour fading out at its edge */
function paintPuff(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  colour: string,
): void {
  for (const lobe of LOBES) {
    const cx = x + lobe.dx * radius;
    const cy = y + lobe.dy * radius;
    const r = lobe.r * radius * 0.62;
    const fill = context.createRadialGradient(cx, cy, 0, cx, cy, r);

    fill.addColorStop(0, colour);
    fill.addColorStop(0.55, colour);
    fill.addColorStop(1, `${colour}00`);
    context.fillStyle = fill;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
  }
}

/**
 * A white puff `texels` wide into an RGBA buffer, its alpha the lobes'
 * soft edges, read at each texel's middle. `quantizeImage` then cuts it
 * to the look
 */
export function paintPuffPixels(data: Uint8ClampedArray, texels: number): void {
  const radius = texels / 2;

  for (let row = 0; row < texels; row++) {
    for (let column = 0; column < texels; column++) {
      const x = column + 0.5 - radius;
      const y = row + 0.5 - radius;
      let alpha = 0;

      // The densest lobe at this texel: solid to 55% of its reach, then fading
      for (const lobe of LOBES) {
        const reach = lobe.r * radius * 0.62;
        const distance = Math.hypot(x - lobe.dx * radius, y - lobe.dy * radius) / reach;
        const share = distance <= 0.55 ? 1 : Math.max(0, (1 - distance) / 0.45);

        alpha = Math.max(alpha, share);
      }

      const at = (row * texels + column) * 4;

      data[at] = 255;
      data[at + 1] = 255;
      data[at + 2] = 255;
      data[at + 3] = Math.round(alpha * 255);
    }
  }
}

/** How many texels a puff of this size spans on the grid */
export function getPuffTexels(size: number, pixel: number | undefined): number {
  const texels = pixel == null || pixel <= 0 ? PUFF_TEXELS_FALLBACK : Math.round(size / pixel);

  return Math.min(PUFF_TEXELS_MOST, Math.max(PUFF_TEXELS_LEAST, texels));
}

/** The puff at one size in texels, white so the batch can tint it, cut to the look */
function bakePuff(onto: SlotBatch, texels: number): Baked | null {
  return onto.bakery.take(`dynamax:puff:${texels}`, texels, (context) => {
    const image = context.createImageData(texels, texels);

    paintPuffPixels(image.data, texels);
    quantizeImage(image);
    // Written in the sheet's own pixels: the context is moved to the box's middle
    const { e, f } = context.getTransform();

    context.putImageData(image, Math.round(e - texels / 2), Math.round(f - texels / 2));
  });
}

export interface Puff {
  x: number;
  y: number;
  size: number;
  front: boolean;
  /** From 0 to 1, the flare of the red light, which lives in the heads only */
  flicker: number;
}

/**
 * The three cloud comets over the head at this instant: each a head
 * trailing a tapering tail along the orbit. Tails come first, so a head
 * is drawn over its own wisp.
 */
export function cloudsOf(body: GiantBody, clock: number): Puff[][] {
  const rx = body.reach * RING_REACH;
  const ry = rx * RING_TILT;
  // A packed picture is cut to its pixels, so its top is the crown
  const cx = body.middle?.[0] ?? body.foot[0];
  const cy = body.quad.top - ry * RING_LIFT;
  const clouds: Puff[][] = [];

  for (let at = 0; at < CLOUDS; at++) {
    const lead = (at / CLOUDS) * Math.PI * 2 + clock / TURN;
    const swell = PUFF_SIZE + PUFF_SWELL * Math.sin(clock / PUFF_BREATH + at * 2.3);
    const flare = Math.max(0, Math.sin(clock / FLICKER + at * 4.1)) ** 6;
    const cloud: Puff[] = [];

    for (let back = TAIL; back >= 0; back--) {
      // The angle grows with the clock, so the tail lies behind at smaller angles
      const angle = lead - back * TAIL_STEP;
      const taper = 1 - (1 - TAIL_END) * (back / TAIL);

      cloud.push({
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        size: rx * swell * 2 * taper,
        front: Math.sin(angle) > 0,
        flicker: back === 0 ? flare : 0,
      });
    }
    clouds.push(cloud);
  }
  return clouds;
}

/** A puff in a colour, on whichever renderer is drawing */
function stampPuff(
  context: CanvasRenderingContext2D,
  onto: SlotBatch | undefined,
  x: number,
  y: number,
  size: number,
  colour: string,
  alpha: number,
  screen: boolean,
): void {
  if (onto != null) {
    const texels = getPuffTexels(size, onto.pixel);
    const piece = bakePuff(onto, texels);

    if (piece == null) {
      return;
    }

    // Laid on the grid: its corner on a texel edge, one baked pixel a texel
    const pixel = onto.pixel != null && onto.pixel > 0 ? onto.pixel : size / texels;
    const span = texels * pixel;
    const left = Math.round((x - span / 2) / pixel) * pixel;
    const top = Math.round((y - span / 2) / pixel) * pixel;

    onto.batch.quad(
      onto.bakery.sheet,
      piece,
      [
        { x: left, y: top },
        { x: left + span, y: top },
        { x: left + span, y: top + span },
        { x: left, y: top + span },
      ],
      alpha,
      colour,
      'pixels',
      screen ? 'screen' : 'over',
    );
    return;
  }
  context.save();
  context.globalAlpha *= alpha;
  if (screen) {
    context.globalCompositeOperation = 'screen';
  }
  paintPuff(context, x, y, size / 2, colour);
  context.restore();
}

/** The pieces of the clouds behind the head, or the pieces in front of it */
function drawClouds(
  context: CanvasRenderingContext2D,
  body: GiantBody,
  look: GiantLook,
  clock: number,
  alpha: number,
  front: boolean,
  onto: SlotBatch | undefined,
): void {
  const shown = alpha * look.share;

  for (const cloud of cloudsOf(body, clock)) {
    for (const puff of cloud) {
      if (puff.front !== front) {
        continue;
      }
      stampPuff(context, onto, puff.x, puff.y, puff.size, CLOUD, shown * CLOUD_ALPHA, false);
      // The red light inside, flaring now and then
      stampPuff(
        context,
        onto,
        puff.x,
        puff.y + puff.size * 0.12,
        puff.size * 0.75,
        look.tint,
        shown * GLOW_ALPHA * (0.6 + 0.4 * puff.flicker),
        true,
      );
    }
  }
}

let scratch: HTMLCanvasElement | null = null;

/** The frame cut out in one flat colour, for the 2D context. Null where there is no document */
function washedFrame(quad: SpriteQuad, colour: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  scratch ??= document.createElement('canvas');

  const width = Math.max(1, Math.ceil(quad.source.width));
  const height = Math.max(1, Math.ceil(quad.source.height));

  if (scratch.width < width || scratch.height < height) {
    scratch.width = Math.max(scratch.width, width);
    scratch.height = Math.max(scratch.height, height);
  }

  const paint = scratch.getContext('2d');

  if (paint == null) {
    return null;
  }
  paint.globalCompositeOperation = 'source-over';
  paint.clearRect(0, 0, scratch.width, scratch.height);
  paint.drawImage(
    quad.sheet,
    quad.source.x,
    quad.source.y,
    quad.source.width,
    quad.source.height,
    0,
    0,
    quad.source.width,
    quad.source.height,
  );
  paint.globalCompositeOperation = 'source-in';
  paint.fillStyle = colour;
  paint.fillRect(0, 0, width, height);
  return scratch;
}

/** The body in one colour at a spread, on whichever renderer is drawing */
export function wash(
  context: CanvasRenderingContext2D,
  quad: SpriteQuad,
  spread: number,
  colour: string,
  alpha: number,
  onto: SlotBatch | undefined,
): void {
  if (onto != null) {
    onto.batch.quad(
      quad.sheet,
      quad.source,
      spreadCorners(cornersOf(quad), spread),
      alpha,
      colour,
      'pixels',
      'wash',
    );
    return;
  }

  const washed = washedFrame(quad, colour);

  if (washed == null) {
    return;
  }

  const width = quad.width * spread;
  const height = quad.height * spread;
  const left = quad.left + (quad.width - width) / 2;
  const top = quad.top + (quad.height - height) / 2;

  context.save();
  context.imageSmoothingEnabled = false;
  context.globalAlpha *= alpha;
  if (quad.flip === true) {
    context.translate(left + width, top);
    context.scale(-1, 1);
    context.drawImage(washed, 0, 0, quad.source.width, quad.source.height, 0, 0, width, height);
  } else {
    context.drawImage(
      washed,
      0,
      0,
      quad.source.width,
      quad.source.height,
      left,
      top,
      width,
      height,
    );
  }
  context.restore();
}

/** What goes behind the body: the far clouds and the glow round it */
export function drawGiantBehind(
  context: CanvasRenderingContext2D,
  body: GiantBody,
  look: GiantLook,
  clock: number,
  alpha: number,
  onto?: SlotBatch,
): void {
  drawClouds(context, body, look, clock, alpha, false, onto);

  const blaze = look.share * (0.75 + 0.25 * look.pulse);

  for (const ring of HALO) {
    wash(context, body.quad, ring.spread, look.tint, alpha * blaze * ring.strength, onto);
  }
}

/** What goes over the body: the red it is washed in and the near clouds */
export function drawGiantOver(
  context: CanvasRenderingContext2D,
  body: GiantBody,
  look: GiantLook,
  clock: number,
  alpha: number,
  onto?: SlotBatch,
): void {
  const strength = WASH_LOW + (WASH_HIGH - WASH_LOW) * look.pulse;

  wash(context, body.quad, 1, look.tint, alpha * look.share * strength, onto);
  drawClouds(context, body, look, clock, alpha, true, onto);
}
