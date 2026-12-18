import { describe, expect, it } from 'vitest';
import { MAX_FRAME } from '../../../src/battle/mechanics/battle';
import {
  EFFECT_STEP,
  advanceEffectClock,
  createEffectClock,
  stepEffectTime,
} from '../../../src/canvas/battle/effect-clock';
import { SPRITE_TICK } from '../../../src/canvas/sprites/sheet';

/** One battle tick, as the engine runs them */
const TICK = 1000 / 60;

describe('the effect clock', () => {
  it('steps every second sprite tick, at least 12 steps a second', () => {
    expect(EFFECT_STEP).toBeCloseTo(SPRITE_TICK * 2);
    expect(1000 / EFFECT_STEP).toBeGreaterThanOrEqual(12);
  });

  it('moves effects only in whole steps through a second of 60 battle ticks', () => {
    const clock = createEffectClock();
    let total = 0;
    let steps = 0;

    for (let tick = 0; tick < 60; tick++) {
      const moved = advanceEffectClock(clock, TICK);

      if (moved > 0) {
        steps++;
        expect(moved / EFFECT_STEP).toBeCloseTo(Math.round(moved / EFFECT_STEP));
      }
      total += moved;
    }
    expect(steps).toBeGreaterThanOrEqual(12);
    expect(total).toBeCloseTo(1000, 6);
  });

  it('advances a capped stall by the capped time and no more', () => {
    const clock = createEffectClock();
    // The engine caps a stalled frame before the tick is sent
    const stall = Math.min(5000, MAX_FRAME);
    const moved = advanceEffectClock(clock, stall);

    expect(moved).toBeLessThanOrEqual(MAX_FRAME + 1e-9);
    expect(moved + clock.carry).toBeCloseTo(MAX_FRAME);
  });

  it('holds a running time to the step it is in', () => {
    expect(stepEffectTime(0)).toBe(0);
    expect(stepEffectTime(EFFECT_STEP * 0.99)).toBe(0);
    expect(stepEffectTime(EFFECT_STEP * 3)).toBeCloseTo(EFFECT_STEP * 3);
    expect(stepEffectTime(EFFECT_STEP * 3.5)).toBeCloseTo(EFFECT_STEP * 3);
  });
});
