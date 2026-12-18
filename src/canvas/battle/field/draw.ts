import type SpeciesSpriteAnimation from '../../../canvas/sprites/species-sprite-animation';
import type { Slot } from './field';
import { type CastLabels, drawCastLabel } from './cast-label';
import drawFormMark, { wearsFormMark } from './form-mark';
import { drawTeraBehind, drawTeraJewel, drawTeraOver, teraLookOf } from './terastal';
import { type GiantBody, drawGiantBehind, drawGiantOver, giantLookOf } from './dynamax';
import { stepEffectTime } from '../../effect-clock';
import { COLORS, DYNAMAX_DRAW_SCALE, HIT_REACH, NAMED_RADIUS, TOTEM_DRAW_SCALE } from './metrics';
import speciesSize from '../../../canvas/sprites/species-size';
import { type Striking, animationFor } from './motion';
import type { ProgressData } from '../../../battle/events';
import type Unit from '../../../battle/unit';
import { paintAura, paintPurifiedAura, paintShadowAura } from '../../../canvas/effects/auras';
import type Bakery from '../../../canvas/bakery';
import type { Painter, QuadPoint } from '../../../canvas/gl/quad-batch';
import projectField, {
  type FieldView,
  depthAtScale,
  unprojectField,
} from '../../../canvas/battle/projection';
import type EffectBatch from '../../../canvas/three/effect-batch';
import type { Spot } from '../../../canvas/three/effect-batch';
import { litPurifiedAura, litShadowAura, litSparkle } from '../../../canvas/battle/decor';
import { cornersOf, shadowCorners } from '../../../canvas/sprites/placement';
import { SHADOW_STAMP, bakeShadowDisc, paintSparkle } from '../../../canvas/overworld/scenery';
import drawSparkle, { SPARKLE_LIFE } from '../../../canvas/effects/sparkle';
import type { Point } from '../../../canvas/sprites/sheet';
import { Stats } from '../../../data/constants/stats';
import Abilities from '../../../data/ids/abilities';
import { SpriteAnim } from '../../../data/ids/sprite-anims';
import { Species } from '../../../data/ids/species';

/**
 * Painting one slot: the pokemon, the bars over it and the words under
 * it. Nothing here decides anything about the fight.
 */

/**
 * What a slot's radius is worth in sprite scale. A frame is a few
 * dozen pixels tall, so a boss at fifty-odd pixels of radius comes
 * out about twice the size of a party member — which is what the
 * radius was saying when it was a circle
 */
const SPRITE_SCALE_DIVISOR = 16;

const BAR_WIDTH = 72;

/**
 * How thick a bar is drawn.
 *
 * Thin on purpose. A bar is a reading rather than a thing on the
 * field, and a thick one competes with the pokemon it belongs to —
 * which matters more now the field has depth, since a bar does not
 * recede and a heavy one would sit on the sprite behind it
 */
const BAR_HEIGHT = 4;

/**
 * The lower half of the same bar, where a cast fills up. Thinner than
 * the health above it: what a pokemon has left is the reading being
 * watched, and what it is winding up is the one underneath it
 */
const CAST_HEIGHT = 3;

/**
 * Where a slot is written instead of painted: the batch, and the sheet
 * the drawn art is baked onto. The batch is already carrying the
 * transform that centres the field, so everything here is in the
 * drawing's own coordinates the way the painted pass is
 */
export interface SlotBatch {
  batch: Painter;
  bakery: Bakery;
  /** Whether what follows hides the scene's effects behind it, where there is a scene */
  solid?: (on: boolean) => void;
  /** Whether what follows is written on the glass, over the scene's auras and sparkles */
  glass?: () => void;
  /** Whether auras and sparkles are built in the scene rather than stamped here */
  lit?: boolean;
  /** Screen pixels per drawing unit, for art that has to stay sharp */
  density?: number;
  /** Drawing units per texel of the effects' pixel grid, for art cut to it */
  pixel?: number;
}

/** The four corners of a rectangle, for the batch */
function corners(x: number, y: number, across: number, down: number): QuadPoint[] {
  return [
    { x, y },
    { x: x + across, y },
    { x: x + across, y: y + down },
    { x, y: y + down },
  ];
}

/** How far a Dynamax's soft glow reaches on the 2D context */
const DYNAMAX_BLUR = 18;

/**
 * The round patch under a pokemon, stamped from the one baked disc.
 * Answers whether it went, so a caller with no batch draws it the way
 * it always did
 */
function shade(
  patch: ReturnType<SpeciesSpriteAnimation['shadowOf']>,
  onto: SlotBatch | undefined,
  alpha: number,
): boolean {
  const disc = onto == null || patch == null ? null : bakeShadowDisc(onto.bakery);

  if (onto == null || patch == null || disc == null) {
    return false;
  }
  onto.batch.quad(
    onto.bakery.sheet,
    disc,
    shadowCorners({
      ...patch,
      radiusX: patch.radiusX * SHADOW_STAMP,
      radiusY: patch.radiusY * SHADOW_STAMP,
    }),
    patch.alpha * alpha,
    patch.colour,
    'smooth',
  );
  return true;
}

function healthColor(share: number): string {
  if (share > 0.5) {
    return COLORS.health;
  }
  return share > 0.2 ? COLORS.hurt : COLORS.low;
}

function drawBar(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  share: number,
  color: string,
  width = BAR_WIDTH,
  height = BAR_HEIGHT,
  onto?: SlotBatch,
  alpha = 1,
): void {
  const filled = width * Math.max(0, Math.min(1, share));

  if (onto == null) {
    context.fillStyle = COLORS.track;
    context.fillRect(x - width / 2, y, width, height);
    context.fillStyle = color;
    context.fillRect(x - width / 2, y, filled, height);
    return;
  }
  onto.batch.solid(COLORS.track, corners(x - width / 2, y, width, height), alpha);
  onto.batch.solid(color, corners(x - width / 2, y, filled, height), alpha);
}

/**
 * How far along a timed thing is, as a fraction of itself. Nothing
 * timed at all is finished by definition
 */
function fractionOf(progress: ProgressData): number {
  return progress.duration <= 0
    ? 1
    : Math.min(1, Math.max(0, progress.progress / progress.duration));
}

/**
 * How much bigger than the sheet a pokemon in this slot is drawn
 */
/**
 * How many marks run from a caster to what it is aiming at, how long
 * one takes to travel the whole way, and how long each one is as a
 * share of the gap
 */
const AIM_MARKS = 6;
const AIM_PACE = 1100;
const AIM_MARK = 0.09;
const AIM_WIDTH = 2;

/**
 * What a pokemon is aiming at, drawn as marks running from it to what
 * it has picked.
 *
 * A field of four winding up says who is busy and nothing about who is
 * about to be hit, and that is the one thing worth reading in the gap
 * before a move lands. The marks run toward the target and fade out as
 * they arrive, so which end is the caster is never in doubt
 */
export function drawAim(
  context: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  colour: string,
  clock: number,
  onto?: SlotBatch,
): void {
  const across = to[0] - from[0];
  const down = to[1] - from[1];

  // Aimed at itself, or at somebody standing on the same spot
  if (Math.hypot(across, down) < 1) {
    return;
  }

  const rolling = (clock % AIM_PACE) / AIM_PACE;

  context.lineCap = 'round';
  context.lineWidth = AIM_WIDTH;
  for (let mark = 0; mark < AIM_MARKS; mark += 1) {
    const held = (rolling + mark / AIM_MARKS) % 1;
    const tail = Math.max(0, held - AIM_MARK);
    // Faint at both ends: a mark leaves the caster rather than being
    // stuck to it, and arrives rather than piling up on the target
    const alpha = Math.sin(Math.PI * held) * 0.7;
    const head: QuadPoint = { x: from[0] + across * held, y: from[1] + down * held };
    const back: QuadPoint = { x: from[0] + across * tail, y: from[1] + down * tail };

    if (onto == null) {
      context.strokeStyle = colour;
      context.globalAlpha = alpha;
      context.beginPath();
      context.moveTo(back.x, back.y);
      context.lineTo(head.x, head.y);
      context.stroke();
    } else {
      onto.batch.line(colour, back, head, AIM_WIDTH, alpha);
    }
  }
  context.globalAlpha = 1;
  context.lineCap = 'butt';
}

/** The slot's scale before the pokemon's own size, which the substitute doll is drawn at */
function baseScaleOf(slot: Slot): number {
  return slot.radius / SPRITE_SCALE_DIVISOR;
}

/**
 * Drawing units per sheet pixel of a size-1 species at the front slot:
 * the largest base scale on the field, since the slot nearest the
 * camera is drawn largest. Zero with nobody on the field
 */
export function getFrontPixel(slots: readonly Slot[]): number {
  let front = 0;

  for (const slot of slots) {
    front = Math.max(front, baseScaleOf(slot));
  }
  return front;
}

export function scaleOf(slot: Slot): number {
  const sprite = slot.sprite;

  // The doll has no species data to size it by, so it keeps the base scale
  if (sprite == null || slot.unit.appearance === Species.Substitute) {
    return baseScaleOf(slot);
  }
  // A Totem, an Alpha or a Noble towers over the rest of its kind
  const towering =
    slot.unit.hasAbility(Abilities.Totem) ||
    slot.unit.hasAbility(Abilities.Alpha) ||
    slot.unit.hasAbility(Abilities.Noble)
      ? TOTEM_DRAW_SCALE
      : 1;
  // And a Dynamax grows into its size rather than jumping to it
  const giant = 1 + (DYNAMAX_DRAW_SCALE - 1) * (slot.giant ?? 0);

  return baseScaleOf(slot) * speciesSize(slot.unit.appearance, sprite) * towering * giant;
}

/**
 * Where the pokemon in a slot actually **is** — the middle of its
 * body, as the sheet marks it on the frame it is holding.
 *
 * It is what a move in the air flies at. The slot's own point is the
 * middle of a circle somebody laid out, and a pokemon drawn on it is
 * not centred in its own frame: aiming at the circle put a projectile
 * through the empty half of a tall frame while the pokemon it was
 * thrown at stood to one side of it. A slot with nothing drawn on it
 * yet is still a place, and answers with its own middle
 */
export function bodyOf(slot: Slot): Point {
  const sprite = slot.sprite;
  const [x, y] = [slot.x + slot.offset[0], slot.y + slot.offset[1]];
  const placed =
    sprite?.ready === true
      ? sprite.locate('center', x, y, { scale: scaleOf(slot), anchor: 'shadow' })
      : null;

  return placed ?? [x, y];
}

/**
 * The same body in field units, for the battle scene: the ground under
 * its feet lifted to its middle, and how many field units one painted
 * pixel is worth there. Null past the horizon
 */
export function fieldBodyOf(slot: Slot, view: FieldView): { spot: Spot; size: number } | null {
  const footY = slot.y + slot.offset[1];
  const foot = unprojectField(slot.x + slot.offset[0], footY, view);

  if (foot == null) {
    return null;
  }
  const worth = view.unit * projectField(foot, view).scale;

  if (worth <= 0) {
    return null;
  }
  const [, middle] = bodyOf(slot);

  return {
    spot: [foot.x, Math.max(0, (footY - middle) / worth), foot.z],
    size: scaleOf(slot) / worth,
  };
}

/**
 * The box a slot's pokemon was drawn in, or nothing while its sheet is
 * still coming
 */
export function boxOf(
  slot: Slot,
): { left: number; top: number; width: number; height: number } | null {
  const sprite = slot.sprite;

  return sprite?.ready === true
    ? sprite.bounds(slot.x, slot.y, { scale: scaleOf(slot), anchor: 'shadow' })
    : null;
}

/**
 * Whether a point is on the pokemon.
 *
 * The **sprite's own box**, which is the picture a player is pointing
 * at: a trimmed frame is tight to what was drawn, so a tall pokemon
 * answers for its head and a small one does not answer for the ground
 * beside it. A slot whose sheet has not landed is still a circle,
 * since a circle is what is drawn there
 */
export function withinSlot(slot: Slot, x: number, y: number): boolean {
  const box = boxOf(slot);

  if (box == null) {
    return Math.hypot(x - slot.x, y - slot.y) <= slot.radius * HIT_REACH;
  }
  return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
}

/**
 * One unit: the circle, what it is, what it has left, and what it is
 * in the middle of doing
 */
/**
 * When each shiny was first drawn, so its glint is thrown once as it
 * comes in rather than every frame it is standing there. Weak, since
 * a unit that has left the fight has nothing more to announce
 */
const shone = new WeakMap<Unit, number>();

/**
 * A name for each shiny's own sparkle picture. Both sides of a fight
 * can be shiny at once, and one picture shared between them is one
 * texture drawn in two places
 */
const named = new WeakMap<Unit, string>();
let names = 0;

function nameOf(unit: Unit): string {
  const held = named.get(unit);

  if (held != null) {
    return held;
  }

  names += 1;

  const fresh = `unit:${names}`;

  named.set(unit, fresh);
  return fresh;
}

/**
 * How much an aura's ground shapes are squashed toward the camera so
 * they lie as flat as the pokemon's shadow. The shadow is an ellipse
 * of a fixed shape on the picture, and a circle on the ground seen
 * from this camera barely shortens, so the aura read as a round plate
 * under an oval shadow. Measured at the feet: how much one step away
 * shortens against one step across, against how much the shadow does
 */
function shadowSquash(
  kit: EffectBatch,
  view: FieldView,
  floor: Spot,
  radius: number,
  flatness: number,
): number {
  const [ax, az] = kit.across;
  const [wx, wz] = kit.away;
  const at = projectField({ x: floor[0], z: floor[2] }, view);
  const across = projectField({ x: floor[0] + ax * radius, z: floor[2] + az * radius }, view);
  const away = projectField({ x: floor[0] + wx * radius, z: floor[2] + wz * radius }, view);
  const wide = Math.hypot(across.x - at.x, across.y - at.y);
  const deep = Math.hypot(away.x - at.x, away.y - at.y);

  return wide <= 0 || deep <= 0 ? 1 : Math.min(1, (flatness * wide) / deep);
}

/**
 * A slot's aura and shiny sparkle, built in the battle scene where the
 * pokemon's own picture hides whatever is behind it
 */
export function drawLitDecor(
  kit: EffectBatch,
  slot: Slot,
  view: FieldView,
  clock: number,
  hidden: boolean,
): void {
  const sprite = slot.sprite;
  const body = hidden || sprite?.ready !== true ? null : fieldBodyOf(slot, view);

  if (sprite == null || body == null) {
    return;
  }
  const { unit } = slot;
  const scale = scaleOf(slot);
  // Drawing pixels per field unit where it stands
  const worth = scale / body.size;
  const floor: Spot = [body.spot[0], 0, body.spot[2]];
  // Judged at the depth the body's own picture is written at, which is
  // the slot's and not the spot read back off the screen. The two part
  // by up to a field unit (more mid-lunge), and a storm judged at the
  // nearer one was drawn over the body it hangs behind
  const [wx, wz] = kit.away;
  const shift = depthAtScale(slot.depth) - (floor[0] * wx + floor[2] * wz);
  const standing: Spot = [floor[0] + wx * shift, 0, floor[2] + wz * shift];
  const seed = Number(nameOf(unit).slice(5));

  kit.near(0);
  if (unit.hasAbility(Abilities.Shadow) || unit.hasAbility(Abilities.Purified)) {
    const paint = unit.hasAbility(Abilities.Shadow) ? litShadowAura : litPurifiedAura;

    // The ground shadow's, as the painted aura is measured
    const shadow = sprite.shadowRadius(scale);
    const radius = shadow.x / worth;

    paint(
      kit,
      floor,
      radius,
      clock,
      seed,
      unit.alive ? 1 : 0.35,
      shadowSquash(kit, view, floor, radius, shadow.y / shadow.x),
      standing,
    );
  }
  // Held until the fight's first tick: nothing moves before it, so a
  // sparkle started then sat still through the countdown
  if (!unit.shiny || clock <= 0) {
    return;
  }
  const arrived = shone.get(unit) ?? clock;

  shone.set(unit, arrived);

  const frame = sprite.sourceFrameSize;
  const width = (frame.width * scale) / worth;

  kit.near(width * 0.5);
  litSparkle(kit, floor, width, (frame.height * scale) / worth, clock - arrived, seed);
}

/**
 * The stars a shiny throws as it arrives, the same announcement one
 * standing on a cell makes. It is over in about a second: a coat worth
 * looking twice at is worth being told about once
 */
function sparkle(
  context: CanvasRenderingContext2D,
  slot: Slot,
  x: number,
  y: number,
  clock: number,
  onto?: SlotBatch,
): void {
  // Held until the fight's first tick, the same as the lit sparkle
  if (clock <= 0) {
    return;
  }
  const arrived = shone.get(slot.unit) ?? clock;

  shone.set(slot.unit, arrived);

  const age = clock - arrived;

  if (age > SPARKLE_LIFE) {
    return;
  }

  const seed = Math.round(slot.x + slot.y);
  const scale = scaleOf(slot);
  const glint = onto == null ? null : paintSparkle(nameOf(slot.unit), seed, age);

  if (onto == null || glint == null) {
    drawSparkle(context, seed, age, x, y, scale);
    return;
  }

  // Stamped in the sheet's own pixels around the point it stands on,
  // grown by the room the stars need
  const half = { x: (glint.width * scale) / 2, y: (glint.height * scale) / 2 };

  onto.batch.invalidate(glint);
  onto.batch.quad(
    glint,
    { x: 0, y: 0, width: glint.width, height: glint.height },
    corners(x - half.x, y - half.y, half.x * 2, half.y * 2),
    1,
    undefined,
    'smooth',
  );
}

/**
 * How much of a substituted pokemon is left showing behind its doll,
 * and how far back the doll comes in from as it goes up
 */
const BEHIND = 0.3;
const STAND_RISE = 0.35;

/**
 * Substitute coming in: how high it falls from in frame heights, the
 * share of the way in it lands at, and how high it bounces
 */
const STAND_DROP = 1.2;
const STAND_LANDS = 0.75;
const STAND_BOUNCE = 0.08;

/** How far above its spot the doll is, in frame heights, as it drops in and bounces once */
function dropOf(share: number): number {
  if (share < STAND_LANDS) {
    const fall = share / STAND_LANDS;

    return STAND_DROP * (1 - fall * fall);
  }
  return Math.sin(((share - STAND_LANDS) / (1 - STAND_LANDS)) * Math.PI) * STAND_BOUNCE;
}

/**
 * The doll a substituted pokemon is standing behind.
 *
 * Drawn after the pokemon and on the same spot, so the two crossfade
 * in place: the substitute is what is taking the hits, and what a
 * watcher is meant to be looking at while it is up. It arrives from
 * a little behind and settles, which is what reads as something
 * stepping in front rather than fading up out of the floor
 */
function drawStand(context: CanvasRenderingContext2D, slot: Slot, onto?: SlotBatch): void {
  const stand = slot.stand;
  const sprite = stand?.sprite;

  if (stand == null || sprite?.ready !== true || stand.share <= 0) {
    return;
  }

  const [x, y] = [slot.x + slot.offset[0], slot.y + slot.offset[1]];
  const scale = baseScaleOf(slot);
  const placement = { scale, anchor: 'shadow' } as const;
  // Dropped in from above as it arrives; back and up as it steps off
  const back =
    sprite.frameSize.height *
    scale *
    (stand.arriving === false ? (1 - stand.share) * STAND_RISE : dropOf(stand.share));
  const spot: [number, number] = [x, y - back];

  sprite.play(SpriteAnim.Idle, { direction: slot.facing, loop: true });
  context.globalAlpha = stand.share;

  const quad = onto == null ? null : sprite.quadOf(spot[0], spot[1], placement);

  if (onto == null || quad == null) {
    sprite.drawShadow(context, spot[0], spot[1], placement);
    sprite.draw(context, spot[0], spot[1], placement);
    return;
  }
  shade(sprite.shadowOf(spot[0], spot[1], placement), onto, stand.share);
  onto.batch.quad(quad.sheet, quad.source, cornersOf(quad), stand.share);
}

export function drawSlot(
  context: CanvasRenderingContext2D,
  slot: Slot,
  striking: Map<Unit, Striking>,
  clock: number,
  labels: CastLabels,
  hidden = false,
  onto?: SlotBatch,
): void {
  const { unit } = slot;
  const maxHealth = unit.checkStat(Stats.HP, 0);
  const share = maxHealth <= 0 ? 0 : unit.health / maxHealth;
  /**
   * How much of the pokemon itself is showing. A substituted one is
   * standing behind its doll rather than gone: it is dimmed to
   * `BEHIND` as the doll comes up, so a watcher can still see whose
   * substitute it is
   */
  const stood = slot.stand?.share ?? 0;
  // What a downed pokemon is left drawn at. The painted pass sets it
  // on the context; the batch takes it a quad at a time
  const faded = unit.alive ? 1 : 0.35;
  const alpha = faded * (1 - stood * (1 - BEHIND));

  context.globalAlpha = alpha;

  const sprite = slot.sprite;

  // Nothing at all while it is gone: a pokemon underground or above
  // the field is one the gap has already drawn the hole for, and a
  // body standing in that hole makes a nonsense of both. Its bar and
  // its cast stay, which is what a watcher has to go on
  if (!hidden) {
    if (sprite?.ready === true) {
      const strike = striking.get(unit);
      const wanted = animationFor(unit, sprite, strike);

      sprite.play(wanted.animation, {
        direction: slot.facing,
        loop: wanted.loop,
        duration: wanted.duration ?? undefined,
        // A one-shot that has run out while the unit is still working a
        // move has reached the end of *a* window, not the end of the
        // work: the next step of a multi-step move is another pass of
        // the same clip, so it is started again rather than held
        restart: sprite.finished && wanted.duration != null,
      });
      if (wanted.still) {
        sprite.stop();
      }
      // Its body over the middle of the slot, which is the point
      // everything else on the field is measured from: the bars, the
      // name, and whatever a move draws on it.
      //
      // Placed by its **shadow**, which on a ground plane is the only
      // honest answer: the slot is a spot on the floor, and what sits on
      // a spot on the floor is the pokemon's feet. Centring the body
      // there instead buries half of a tall pokemon under the ground and
      // leaves a short one hovering
      const placement = {
        scale: scaleOf(slot) * (1 + (slot.swell ?? 0)),
        anchor: 'shadow',
      } as const;
      const [x, y] = [slot.x + slot.offset[0], slot.y + slot.offset[1]];

      // A shadow pokemon stands in its haze and a purified one in its
      // light, and the aura **is** its shadow — the plain ellipse is
      // for everything else. The painters are the ones the dialogs
      // run, on the battle's own clock so a replay paints the same
      // wisps
      const haze = unit.hasAbility(Abilities.Shadow);
      const lit = unit.hasAbility(Abilities.Purified);

      if ((haze || lit) && onto?.lit === true) {
        // Built into the scene by `drawLitDecor`, and it stands in for the shadow
      } else if (haze || lit) {
        const radius = sprite.shadowRadius(scaleOf(slot));
        const kind = haze ? 'shadow' : 'purified';
        const aura =
          onto == null ? null : paintAura(kind, radius.x, radius.y, clock, slot.x + slot.y);

        if (onto == null || aura == null) {
          const paint = haze ? paintShadowAura : paintPurifiedAura;

          paint(context, x, y, radius.x, radius.y, clock, slot.x + slot.y);
        } else {
          const picture = aura.canvas;

          onto.batch.invalidate(picture);
          onto.batch.quad(
            picture,
            { x: 0, y: 0, width: picture.width, height: picture.height },
            corners(x - aura.originX, y - aura.originY, picture.width, picture.height),
            alpha,
            undefined,
            'smooth',
          );
        }
      } else if (!shade(sprite.shadowOf(x, y, placement), onto, alpha)) {
        sprite.drawShadow(context, x, y, placement);
      }
      // Asked for on both renderers: the Dynamax look is drawn off the frame
      const quad = sprite.quadOf(x, y, placement);
      // The glow's pulse and the clouds' turn step on the sprite clock where
      // they are cut to the grid; the painted fallback keeps the smooth clock
      const giantClock = onto == null ? clock : stepEffectTime(clock);
      const look = giantLookOf(slot.giant ?? 0, unit.gigantamax, giantClock);
      const tera = quad == null ? null : teraLookOf(unit, clock);
      const giant: GiantBody | null =
        look == null || quad == null
          ? null
          : {
              quad,
              foot: [x, y],
              middle: sprite.locate('center', x, y, placement),
              reach: sprite.shadowRadius(placement.scale).x,
            };

      if (onto == null || quad == null) {
        if (tera != null && quad != null) {
          drawTeraBehind(context, quad, tera, alpha);
        }
        if (giant != null && look != null) {
          drawGiantBehind(context, giant, look, clock, alpha);
          context.save();
          context.shadowColor = look.tint;
          context.shadowBlur = DYNAMAX_BLUR * look.share;
        }
        sprite.draw(context, x, y, placement);
        if (giant != null && look != null) {
          context.restore();
          drawGiantOver(context, giant, look, clock, alpha);
        }
        if (tera != null && quad != null) {
          drawTeraOver(context, quad, tera, clock, alpha);
        }
        // A transformation's flash, laid over the body it is lighting
        if ((slot.glow ?? 0) > 0) {
          context.save();
          context.globalCompositeOperation = 'lighter';
          context.globalAlpha = alpha * (slot.glow ?? 0);
          sprite.draw(context, x, y, placement);
          context.restore();
        }
      } else {
        const body = cornersOf(quad);

        // Behind the body and hiding nothing: the far clouds and the glow
        if (tera != null) {
          drawTeraBehind(context, quad, tera, alpha, onto);
        }
        if (giant != null && look != null) {
          drawGiantBehind(context, giant, look, giantClock, alpha, onto);
        }
        // The one picture that hides a move effect passing behind it
        onto.solid?.(true);
        onto.batch.quad(quad.sheet, quad.source, body, alpha);
        onto.solid?.(false);
        if (giant != null && look != null) {
          drawGiantOver(context, giant, look, giantClock, alpha, onto);
        }
        if (tera != null) {
          drawTeraOver(context, quad, tera, clock, alpha, onto);
        }
        // A transformation's flash: the body screened over itself, twice
        // at the peak, so it reads as a burst of light
        for (let pass = 0; pass < 2; pass += 1) {
          const glow = (slot.glow ?? 0) * 2 - pass;

          if (glow > 0) {
            onto.batch.quad(
              quad.sheet,
              quad.source,
              body,
              alpha * Math.min(1, glow),
              undefined,
              'pixels',
              'screen',
            );
          }
        }
      }
      if (unit.shiny && onto?.lit !== true) {
        sparkle(context, slot, x, y, clock, onto);
      }
    } else {
      const middle = { x: slot.x + slot.offset[0], y: slot.y + slot.offset[1] };
      const colour = unit.alive ? slot.color : COLORS.down;
      const disc = onto == null ? null : bakeShadowDisc(onto.bakery);

      if (onto == null || disc == null) {
        context.beginPath();
        context.arc(middle.x, middle.y, slot.radius, 0, Math.PI * 2);
        context.fillStyle = colour;
        context.fill();
      } else {
        const reach = slot.radius * SHADOW_STAMP;

        onto.batch.quad(
          onto.bakery.sheet,
          disc,
          corners(middle.x - reach, middle.y - reach, reach * 2, reach * 2),
          alpha,
          colour,
          'smooth',
        );
      }
    }
    // After the body and on the same spot, whether or not the body
    // itself had a sheet to draw
    drawStand(context, slot, onto);
    context.globalAlpha = alpha;
  }

  // A bar no wider than the pokemon has room for. A crowded field —
  // a lobby, or a row with more on it than fits — is one where every
  // bar at full width would be read as somebody else's
  const bar = Math.min(BAR_WIDTH, slot.radius * 3);
  // Whether there is room to write anything at all on this slot. A
  // crowded far side is one where forty-eight overlapping words say
  // less than none
  const roomy = slot.radius >= NAMED_RADIUS;

  // No name and no level. The field says who is still up and what is
  // landing on them; **which** pokemon each one is belongs to the card
  // that comes up over it, where there is room to say it once and say
  // it properly. Painted on the field it is forty-eight words
  // competing with the fight they are captioning — and the fight is
  // the thing worth watching
  //
  // Under the feet rather than under the box: the pokemon stands on
  // its slot, so what it is labelled with hangs off the ground it is
  // standing on
  //
  // One bar cut in two: what it has left on top, what it is winding up
  // underneath. The cast bar used to float above the head, which asked
  // a player watching a boss to read one pokemon in two places
  const busy = unit.casting ?? unit.channeling;
  const wound = busy == null || !unit.alive ? 0 : fractionOf(busy.time);

  // The bars, plate and marks are the interface: written on the glass so
  // the scene's auras, sparkles and weather, drawn before it, sit under them
  onto?.glass?.();
  // The bars and the plate are not dimmed with a body behind its doll:
  // what a substituted pokemon is casting is what a watcher reads it by
  context.globalAlpha = faded;
  drawBar(context, slot.x, slot.y + 10, share, healthColor(share), bar, BAR_HEIGHT, onto, faded);
  drawBar(
    context,
    slot.x,
    slot.y + 10 + BAR_HEIGHT,
    wound,
    unit.casting == null ? COLORS.channel : COLORS.cast,
    bar,
    CAST_HEIGHT,
    onto,
    faded,
  );

  // What it is in the middle of, named on a plate above its head. The
  // plate outlives the cast by its exit animation, so it is read from
  // the tracked labels rather than from the unit
  const label = labels.get(unit);

  if (label != null && roomy) {
    drawCastLabel(context, label, slot.x, slot.y - slot.radius * 2 - 14, clock, onto, faded);
  }
  // Above the plate, so a shape drawn as its old one still reads as changed
  drawFormMark(context, unit.species, slot.x, slot.y - slot.radius * 2 - 14, clock, faded, onto);
  // The jewel stays up while it is out of sight, the way its bar does
  const jewel = teraLookOf(unit, clock);

  if (jewel != null) {
    drawTeraJewel(
      context,
      jewel,
      slot.x,
      slot.y - slot.radius * 2 - 14,
      wearsFormMark(unit.species),
      clock,
      faded,
      onto,
    );
  }
  context.globalAlpha = 1;
}
