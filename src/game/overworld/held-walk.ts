/** A held arrow, as the keys name it */
export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * The walking layer the overworld board and a dungeon floor share: the
 * held arrow keys and the paced run of a pressed cell. It knows nothing
 * of Solid or of the ground. What it steps on is handed in as `stepBy`
 * and `untilNextStep`, so the pacing rule is one rule: the next step is
 * scheduled for the time left on the slide in progress, and a step
 * never starts before that slide lands
 */

/** The cells one step in each direction goes */
export const STEPS: Record<Direction, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/** What a walk steps on */
export interface WalkSteps {
  /** A keyboard step: the first way that can be walked, or a turn toward the first */
  stepBy: (ways: [number, number][]) => void;
  /** How long until the next step may be taken */
  untilNextStep: () => number;
}

export interface HeldKeysDeps extends WalkSteps {
  /** Whether a new key is taken now; a press is let go when it is not. Always, by default */
  accepts?: () => boolean;
  /** Called when a key goes down, before the step, so a pressed walk can be dropped */
  onPress?: () => void;
}

export interface HeldKeys {
  /** A direction went down: step now, then every pace while it is held */
  press: (direction: Direction) => void;
  /** A direction came up: the next held one takes over, or the walk stops */
  release: (direction: Direction) => void;
  /** Stop every held key: a blur, a dialog or a closed board */
  stop: () => void;
}

/**
 * Walking with the keyboard, for as long as a key is held.
 *
 * The directions held down are kept in the order they were pressed
 * so that rolling from one onto another without letting go turns the
 * corner, rather than stopping dead or carrying on the old way
 */
export function createHeldKeys(deps: HeldKeysDeps): HeldKeys {
  let held: Direction[] = [];
  let pacing: ReturnType<typeof setTimeout> | null = null;

  function stop(): void {
    held = [];
    if (pacing != null) {
      clearTimeout(pacing);
      pacing = null;
    }
  }

  /**
   * The ways the held keys walk, best first: the newest key on each
   * axis together, then each of those alone, the newer first. Two
   * keys on one axis are the newer one, so rolling from left onto
   * right turns round rather than stopping dead
   */
  function ways(): [number, number][] {
    let across: Direction | null = null;
    let along: Direction | null = null;

    for (const one of held) {
      if (STEPS[one][0] === 0) {
        along = one;
      } else {
        across = one;
      }
    }
    if (across == null || along == null) {
      const only = across ?? along;

      return only == null ? [] : [STEPS[only]];
    }

    const newer = held.lastIndexOf(across) > held.lastIndexOf(along) ? across : along;
    const older = newer === across ? along : across;

    return [[STEPS[across][0], STEPS[along][1]], STEPS[newer], STEPS[older]];
  }

  /** The next step once this one is done, which a diagonal makes longer */
  function keepPace(): void {
    pacing ??= setTimeout(onward, deps.untilNextStep());
  }

  function onward(): void {
    pacing = null;
    if (held.length === 0) {
      stop();
      return;
    }
    deps.stepBy(ways());
    keepPace();
  }

  function press(direction: Direction): void {
    if (deps.accepts != null && !deps.accepts()) {
      return;
    }

    const pressed: Direction[] = [];

    for (const one of held) {
      if (one !== direction) {
        pressed.push(one);
      }
    }
    pressed.push(direction);
    held = pressed;
    deps.onPress?.();
    deps.stepBy(ways());
    keepPace();
  }

  function release(direction: Direction): void {
    const still: Direction[] = [];

    for (const one of held) {
      if (one !== direction) {
        still.push(one);
      }
    }
    held = still;
    if (held.length === 0) {
      stop();
    }
  }

  return { press, release, stop };
}

export interface PacedRun {
  /**
   * Take a stride after `wait` ms (now by default), then another each
   * time the last one is done, for as long as `stride` returns true
   */
  run: (stride: () => boolean, wait?: number) => void;
  /** Drop the run */
  stop: () => void;
}

/**
 * A pressed walk: a stride, then the next once that one is done,
 * re-planned by the stride itself every time. Only a new run restarts
 * the clock, so pressing again cannot walk faster than the pace
 */
export function createPacedRun(untilNextStep: () => number): PacedRun {
  let pacing: ReturnType<typeof setTimeout> | null = null;

  function stop(): void {
    if (pacing != null) {
      clearTimeout(pacing);
      pacing = null;
    }
  }

  function take(stride: () => boolean): void {
    pacing = null;
    if (stride()) {
      pacing = setTimeout(take, untilNextStep(), stride);
    }
  }

  function run(stride: () => boolean, wait = 0): void {
    stop();
    if (wait > 0) {
      pacing = setTimeout(take, wait, stride);
    } else {
      take(stride);
    }
  }

  return { run, stop };
}
