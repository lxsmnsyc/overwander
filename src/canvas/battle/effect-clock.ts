import { SPRITE_TICK } from '../sprites/sheet';

/**
 * Lit move effects step on the sprite clock: every second sprite tick,
 * twelve steps a second, so they move on the same beats as the sprites
 * beside them. Time still comes from the battle's own tick, so a frame
 * the engine caps or drops never puts an effect out of step.
 */
export const EFFECT_STEP = SPRITE_TICK * 2;

/** How close to a whole step counts as one, against float error */
const ON_STEP = 1e-6;

/** Battle time carried toward the next step, for effects that are advanced by steps */
export interface EffectClock {
  carry: number;
}

export function createEffectClock(): EffectClock {
  return { carry: 0 };
}

/**
 * Take one battle tick's duration and answer how far effects move on
 * it: a whole number of steps, with the rest carried to the next tick
 */
export function advanceEffectClock(clock: EffectClock, duration: number): number {
  clock.carry += Math.max(0, duration);

  const steps = Math.floor(clock.carry / EFFECT_STEP + ON_STEP);
  const moved = steps * EFFECT_STEP;

  clock.carry = Math.max(0, clock.carry - moved);
  return moved;
}

/** A running time held to the step it is in, for a painter that reads a clock */
export function stepEffectTime(time: number): number {
  return Math.floor(time / EFFECT_STEP + ON_STEP) * EFFECT_STEP;
}
