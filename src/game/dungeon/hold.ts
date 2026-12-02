import type { Direction } from '../../data/overworld/dungeon-floors';
import { STEP_PACE } from '../overworld/board-metrics';
import type { DungeonStore } from './store';

/**
 * Walking a dungeon floor without a press for every step, at the pace
 * the overworld walks (`STEP_PACE`, which the board's slide matches, so
 * each step slides in and the next lands as it arrives).
 *
 * A held direction steps again every pace, newest key first. A pressed
 * cell is walked to along the route the store reads off the floor's own
 * rules, one step a pace, and given up when a step goes nowhere (a foe,
 * a door) or a key is pressed.
 *
 * A forced move (an ice slide, a belt, a push) plays out cell by cell
 * and takes no input until it stops: the walk waits it out before its
 * next step, and a press or a pressed cell that arrives meanwhile is let
 * go. A key still down when it stops goes on
 */

/** How long a walk waits before it asks again whether a forced move has stopped */
const WAIT_PACE = 30;

export interface HeldWalk {
  /** A direction went down: step now, then every pace while it is held */
  press: (direction: Direction) => void;
  /** A direction came up: the next held one takes over, or the walk stops */
  release: (direction: Direction) => void;
  /** Walk to a floor cell, a step now and the rest every pace */
  headFor: (cell: number) => void;
  /** Stop every walk: keys let go and any route dropped */
  stop: () => void;
}

export default function createHeldWalk(
  store: Pick<DungeonStore, 'walk' | 'step' | 'route' | 'moving'>,
  pace: number = STEP_PACE,
): HeldWalk {
  let held: Direction[] = [];
  let route: Direction[] = [];
  let pacing: ReturnType<typeof setTimeout> | null = null;

  function stop(): void {
    held = [];
    route = [];
    if (pacing != null) {
      clearTimeout(pacing);
      pacing = null;
    }
  }

  /** One step of whatever is walking, then the next pace */
  function onward(): void {
    pacing = null;

    const current = store.walk.get();

    if (current == null) {
      stop();
      return;
    }

    // The next step waits for the carry or the push to stop
    if (store.moving()) {
      pacing = setTimeout(onward, WAIT_PACE);
      return;
    }

    const newest = held.at(-1);

    if (newest != null) {
      store.step(newest);
    } else if (route.length > 0) {
      const way = route.shift();

      if (way == null || !store.step(way).moved) {
        // A step that went nowhere (a foe, a door) ends the walk
        route = [];
        return;
      }
      if (route.length === 0) {
        return;
      }
    } else {
      return;
    }
    pacing = setTimeout(onward, pace);
  }

  function begin(): void {
    if (pacing != null) {
      clearTimeout(pacing);
    }
    onward();
  }

  function press(direction: Direction): void {
    // No input is taken while the walker is carried
    if (store.moving()) {
      return;
    }

    const others: Direction[] = [];

    for (const one of held) {
      if (one !== direction) {
        others.push(one);
      }
    }
    held = [...others, direction];
    // A key is the player taking over, so a route is given up
    route = [];
    begin();
  }

  function release(direction: Direction): void {
    const still: Direction[] = [];

    for (const one of held) {
      if (one !== direction) {
        still.push(one);
      }
    }
    held = still;
    if (held.length === 0 && pacing != null && route.length === 0) {
      clearTimeout(pacing);
      pacing = null;
    }
  }

  function headFor(cell: number): void {
    if (store.moving()) {
      return;
    }
    held = [];
    route = store.route(cell);
    begin();
  }

  return { press, release, headFor, stop };
}
