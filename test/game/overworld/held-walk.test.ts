import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type HeldKeysDeps,
  createHeldKeys,
  createPacedRun,
} from '../../../src/game/overworld/held-walk';

/** A walk that records each step and slides for `pace` ms after a step that goes */
function setUp(pace = 250): {
  taken: { at: number; ways: [number, number][] }[];
  steps: HeldKeysDeps;
  refuse: () => void;
  accept: () => void;
} {
  const taken: { at: number; ways: [number, number][] }[] = [];
  let nextAt = 0;
  let accepting = true;
  const steps = {
    stepBy: (ways: [number, number][]): void => {
      if (Date.now() < nextAt) {
        return;
      }
      taken.push({ at: Date.now(), ways });
      nextAt = Date.now() + pace;
    },
    untilNextStep: (): number => {
      const owed = nextAt - Date.now();

      return owed > 0 ? owed : pace;
    },
    accepts: (): boolean => accepting,
  };

  return {
    taken,
    steps,
    refuse: (): void => {
      accepting = false;
    },
    accept: (): void => {
      accepting = true;
    },
  };
}

describe('the held keys', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('steps a pace apart, never before the slide in progress lands', () => {
    const walk = setUp();
    const keys = createHeldKeys(walk.steps);

    keys.press('right');
    // Mashed mid-slide: the press is held to the pace, not taken at once
    vi.advanceTimersByTime(100);
    keys.release('right');
    keys.press('right');
    vi.advanceTimersByTime(60);
    keys.release('right');
    keys.press('right');
    vi.advanceTimersByTime(1000);
    expect(walk.taken.map((one) => one.at - 1000)).toEqual(
      [0, 250, 500, 750, 1000].slice(0, walk.taken.length),
    );
    for (let at = 1; at < walk.taken.length; at++) {
      expect(walk.taken[at].at - walk.taken[at - 1].at).toBeGreaterThanOrEqual(250);
    }
    keys.stop();
  });

  it('orders the ways by the newest key on each axis, the diagonal first', () => {
    const walk = setUp();
    const keys = createHeldKeys(walk.steps);

    keys.press('up');
    vi.advanceTimersByTime(250);
    keys.press('left');
    vi.advanceTimersByTime(250);
    // Up, then left: the diagonal, then left (the newer), then up
    expect(walk.taken.at(-1)?.ways).toEqual([
      [-1, -1],
      [-1, 0],
      [0, -1],
    ]);
    keys.stop();
  });

  it('gives the newest key priority on one axis and hands back on release', () => {
    const walk = setUp();
    const keys = createHeldKeys(walk.steps);

    keys.press('left');
    vi.advanceTimersByTime(250);
    keys.press('right');
    vi.advanceTimersByTime(250);
    expect(walk.taken.at(-1)?.ways).toEqual([[1, 0]]);
    keys.release('right');
    vi.advanceTimersByTime(250);
    expect(walk.taken.at(-1)?.ways).toEqual([[-1, 0]]);
    keys.stop();
  });

  it('stops on release', () => {
    const walk = setUp();
    const keys = createHeldKeys(walk.steps);

    keys.press('down');
    keys.release('down');
    vi.advanceTimersByTime(2000);
    expect(walk.taken).toHaveLength(1);
  });

  it('stops every key on a blur', () => {
    const walk = setUp();
    const keys = createHeldKeys(walk.steps);

    keys.press('down');
    keys.press('left');
    keys.stop();
    vi.advanceTimersByTime(2000);
    expect(walk.taken).toHaveLength(1);
  });

  it('lets a press go while input is refused, and walks on a key held through it', () => {
    const walk = setUp();
    const keys = createHeldKeys(walk.steps);

    keys.press('down');
    walk.refuse();
    // A forced move: no new key is taken
    keys.press('left');
    vi.advanceTimersByTime(250);
    expect(walk.taken.at(-1)?.ways).toEqual([[0, 1]]);
    walk.accept();
    // The key held before it carries on
    vi.advanceTimersByTime(500);
    expect(walk.taken.length).toBeGreaterThanOrEqual(3);
    keys.stop();
  });

  it('waits out a forced move through untilNextStep, then steps', () => {
    const taken: number[] = [];
    let forcedUntil = 1000 + 700;
    const keys = createHeldKeys({
      stepBy: () => {
        if (Date.now() >= forcedUntil) {
          taken.push(Date.now() - 1000);
        }
      },
      untilNextStep: () => (Date.now() < forcedUntil ? 30 : 250),
    });

    keys.press('down');
    vi.advanceTimersByTime(1000);
    expect(taken[0]).toBeGreaterThanOrEqual(700);
    expect(taken[0]).toBeLessThan(740);
    forcedUntil = 0;
    keys.stop();
  });
});

describe('a paced run', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('strides now, then a pace apart for as long as the stride says so', () => {
    const run = createPacedRun(() => 250);
    let strides = 0;

    run.run(() => ++strides < 4);
    expect(strides).toBe(1);
    vi.advanceTimersByTime(250);
    expect(strides).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(strides).toBe(4);
  });

  it('waits the given time first and drops on stop', () => {
    const run = createPacedRun(() => 250);
    let strides = 0;

    run.run(() => ++strides < 10, 100);
    expect(strides).toBe(0);
    vi.advanceTimersByTime(100);
    expect(strides).toBe(1);
    run.stop();
    vi.advanceTimersByTime(2000);
    expect(strides).toBe(1);
  });
});
