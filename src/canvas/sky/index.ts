import Weather from '../../data/overworld/weather';
import type { Painter, QuadPoint } from '../gl/quad-batch';
import {
  CURTAINS,
  CURTAIN_TALL,
  CURTAIN_WIDE,
  DROP_RADIUS,
  DROP_SIZE,
  curtainField,
  paintCurtain,
  roundDrop,
} from './curtain';
import { type SkyCamera, eachDrop, eachWorldDrop, paintFall, zoomFor } from './drops';
import { FALL_TABLE } from './fall';
import { FLASHES, flashAt } from './flash';
import { LAMPLIT, type Lamp, batchLamplit, paintLamplit } from './lamp';
import { SHEENS, batchSheen, paintSheen } from './sheen';
import { SHOWERS, meteorAt, paintShower, worldMeteorAt } from './shower';
import { BLENDS, MODES, WASHES } from './wash';
import { stepEffectTime } from '../effect-clock';
import {
  type SkyPixels,
  type SkyTexel,
  batchTexelLine,
  countTexels,
  getSkyField,
  getSkyTexel,
  getTexelFlake,
  getTexelSquare,
} from './texel';

/**
 * What a frame of sky is: the lights in it, the wash over it, and the
 * two ways it is drawn. The effects themselves are beside this file,
 * one module each
 */
/**
 * The aurora, the bows and the mirage, written into a batch. All of
 * them are lifted rather than laid on, the way they are painted
 */
function batchLights(
  batch: Painter,
  width: number,
  height: number,
  weather: Weather,
  clock: number,
  strength: number,
  camera?: SkyCamera,
  texel?: SkyTexel,
): void {
  const curtain = CURTAINS[weather];
  const sheen = SHEENS[weather];

  if (curtain != null) {
    // On the grid the field is one pixel per texel, laid on the texels; otherwise it is stretched smooth
    const laid = texel == null ? null : getSkyField(texel, width, height);
    const field = curtainField(
      curtain,
      clock,
      camera?.yaw ?? 0,
      laid?.wide ?? CURTAIN_WIDE,
      laid?.tall ?? CURTAIN_TALL,
      laid != null,
    );

    if (field != null) {
      const left = laid?.left ?? 0;
      const top = laid?.top ?? 0;
      const right = laid == null ? width : left + laid.wide * laid.size;
      const bottom = laid == null ? height : top + laid.tall * laid.size;

      batch.invalidate(field);
      batch.quad(
        field,
        { x: 0, y: 0, width: field.width, height: field.height },
        [
          { x: left, y: top },
          { x: right, y: top },
          { x: right, y: bottom },
          { x: left, y: bottom },
        ],
        strength,
        undefined,
        laid == null ? 'smooth' : 'pixels',
        'screen',
      );
    }
  }
  const shower = SHOWERS[weather];

  if (shower != null) {
    const seconds = clock / 1000;
    const zoom = zoomFor(width, height);

    for (let which = 0; which < shower.count; which++) {
      const flying =
        camera == null
          ? meteorAt(shower, which, width, height, seconds)
          : worldMeteorAt(shower, which, seconds, camera);

      if (flying == null) {
        continue;
      }
      for (let piece = 0; piece < shower.pieces; piece++) {
        const near = piece / shower.pieces;
        const far = (piece + 1) / shower.pieces;
        const along = (share: number): QuadPoint => ({
          x: flying.head.x + (flying.back.x - flying.head.x) * share,
          y: flying.head.y + (flying.back.y - flying.head.y) * share,
        });

        const wide = shower.thickness * zoom * (0.35 + 0.65 * (1 - near));
        const alpha = strength * flying.light * (1 - near) ** 1.6;

        if (texel == null) {
          batch.line(shower.colour, along(near), along(far), wide, alpha, 'screen');
        } else {
          batchTexelLine(
            batch,
            texel,
            shower.colour,
            along(near),
            along(far),
            wide,
            alpha,
            'screen',
          );
        }
      }
    }
  }
  if (sheen != null) {
    batchSheen(batch, width, height, sheen, clock, camera?.yaw ?? 0, strength, texel);
  }
}

/**
 * The wash a sky lays over the picture, written into a batch. Answers
 * whether it wrote one
 */
export function batchWash(
  batch: Painter,
  width: number,
  height: number,
  weather: Weather,
  clock: number,
  strength = 1,
  /** Nothing, for a board that lights what it draws rather than veiling it */
  lamps: Lamp[] | null = [],
  camera?: SkyCamera,
  /** The board's grid: the lights are worked out on it and move on the sprite clock */
  pixels?: SkyPixels,
): boolean {
  if (weather === Weather.Clear || strength <= 0 || !(width > 0) || !(height > 0)) {
    return false;
  }
  const texel = pixels == null ? undefined : getSkyTexel(pixels);
  const time = pixels == null ? clock : stepEffectTime(clock);

  const wash = WASHES[weather];
  const dark = LAMPLIT[weather];

  if (dark != null && lamps != null) {
    batchLamplit(batch, width, height, dark, lamps, strength);
  }
  if (wash != null) {
    batch.solid(
      wash.colour,
      [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
      ],
      wash.depth * strength,
      BLENDS[wash.mode],
    );
  }
  const flash = FLASHES[weather];
  const lit = flashAt(weather, time / 1000);

  if (flash != null && lit > 0) {
    batch.solid(
      flash.colour,
      [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
      ],
      flash.depth * lit * strength,
      'screen',
    );
  }
  batchLights(batch, width, height, weather, time, strength, camera, texel);
  return true;
}

/**
 * The fall, written into a batch instead of stroked.
 *
 * Every sky is drawn drop by drop here: a batch does not charge for a
 * stroke the way a tessellated path does, and every drop keeps the
 * pace of its own that two scrolling sheets could only pretend at.
 *
 * Answers whether it drew anything, so a caller knows not to stroke it
 */
export function batchSky(
  batch: Painter,
  width: number,
  height: number,
  weather: Weather,
  clock: number,
  strength = 1,
  camera?: SkyCamera,
  /** The board's grid: every drop is whole texels and the fall moves on the sprite clock */
  pixels?: SkyPixels,
): boolean {
  const fall = FALL_TABLE[weather];

  if (fall == null || strength <= 0 || !(width > 0) || !(height > 0)) {
    return false;
  }
  const texel = pixels == null ? undefined : getSkyTexel(pixels);
  const time = pixels == null ? clock : stepEffectTime(clock);
  const zoom = zoomFor(width, height);
  const dots = fall.length <= 0;
  const thickness = fall.thickness * zoom;
  const stamp = dots ? roundDrop() : null;

  if (dots && stamp == null) {
    return false;
  }
  // The stroked pass draws a round drop as a cap, whose width is the
  // whole diameter rather than the radius, so the square is that wide
  // too, grown by however much of the sheet the circle left over
  const spread = DROP_SIZE / 2 / DROP_RADIUS;
  const source = { x: 0, y: 0, width: DROP_SIZE, height: DROP_SIZE };

  /** One drop, at whatever size and strength its depth has left it */
  const put = (
    x: number,
    y: number,
    tipX: number,
    tipY: number,
    wide: number,
    alpha: number,
  ): void => {
    if (stamp == null) {
      if (texel == null) {
        batch.line(fall.colour, { x, y }, { x: tipX, y: tipY }, wide, alpha);
      } else {
        batchTexelLine(batch, texel, fall.colour, { x, y }, { x: tipX, y: tipY }, wide, alpha);
      }
      return;
    }

    const across = wide * spread;

    // On the grid a flake is a disc of whole texels, at least one, baked at a pixel per texel
    if (texel != null) {
      const count = countTexels(texel, across * 2);
      const flake = getTexelFlake(count);

      if (flake != null) {
        batch.quad(
          flake,
          { x: 0, y: 0, width: flake.width, height: flake.height },
          getTexelSquare(texel, x, y, across * 2),
          alpha,
          fall.colour,
          'pixels',
        );
      }
      return;
    }

    batch.quad(
      stamp,
      source,
      [
        { x: x - across, y: y - across },
        { x: x + across, y: y - across },
        { x: x + across, y: y + across },
        { x: x - across, y: y + across },
      ],
      alpha,
      fall.colour,
      'smooth',
    );
  };

  if (camera == null) {
    eachDrop(width, height, fall, time, zoom, (x, y, tipX, tipY) => {
      put(x, y, tipX, tipY, thickness, strength);
    });
    return true;
  }

  eachWorldDrop(width, height, camera, fall, time, zoom, (x, y, tipX, tipY, scale, weight) => {
    put(x, y, tipX, tipY, Math.max(0.4, thickness * scale), strength * weight);
  });
  return true;
}

/**
 * Lay the weather over the board.
 *
 * `strength` is how much of it to draw, so a sky can be faded in as a
 * chunk is walked into rather than switched on
 */
export default function paintSky(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  weather: Weather,
  clock: number,
  strength = 1,
  lamps: Lamp[] = [],
  camera?: SkyCamera,
): void {
  // A canvas with no size is a canvas mid-layout — a board hidden
  // behind a dialog measures zero until the dialog is gone — and
  // painting into one is at best nothing drawn
  if (weather === Weather.Clear || strength <= 0 || !(width > 0) || !(height > 0)) {
    return;
  }
  const wash = WASHES[weather];
  const fall = FALL_TABLE[weather];
  const dark = LAMPLIT[weather];

  context.save();
  if (wash != null) {
    context.globalCompositeOperation = MODES[wash.mode];
    context.globalAlpha = wash.depth * strength;
    context.fillStyle = wash.colour;
    context.fillRect(0, 0, width, height);
  }
  if (dark != null) {
    paintLamplit(context, width, height, dark, lamps, strength);
  }
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = strength;
  const curtain = CURTAINS[weather];
  const sheen = SHEENS[weather];
  const shower = SHOWERS[weather];
  const lit = flashAt(weather, clock / 1000);

  if (curtain != null) {
    paintCurtain(context, width, height, curtain, clock, camera?.yaw ?? 0);
  }
  if (sheen != null) {
    paintSheen(context, width, height, sheen, clock, camera?.yaw ?? 0, strength);
  }
  if (shower != null) {
    paintShower(context, width, height, shower, clock, camera);
  }
  // Lightning behind the rain rather than over it, which is where it
  // is: what a strike lights is the sky, and the fall is between the
  // player and that
  if (lit > 0) {
    const flash = FLASHES[weather];

    if (flash != null) {
      context.globalCompositeOperation = 'screen';
      context.globalAlpha = flash.depth * lit * strength;
      context.fillStyle = flash.colour;
      context.fillRect(0, 0, width, height);
      context.globalAlpha = strength;
    }
  }
  context.globalCompositeOperation = 'source-over';
  if (fall != null) {
    const zoom = zoomFor(width, height);

    paintFall(context, width, height, fall, clock, zoom, camera);
  }
  context.restore();
}

export type { Lamp } from './lamp';
export type { SkyPixels } from './texel';
export { CAVERN } from './lamp';
export { FALL_TABLE } from './fall';
export type { SkyCamera, WorldDrop } from './drops';
export { thinningAt, worldDropAt } from './drops';
